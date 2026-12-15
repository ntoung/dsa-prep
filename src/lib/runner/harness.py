# Test harness executed inside the Pyodide worker. Loaded once per worker;
# each run calls run_tests() with the user's code and a JSON test payload, and
# gets a JSON string back. Every run uses a fresh namespace so state from a
# previous run (globals, class attributes) can never leak into the next one.
import builtins
import copy
import functools
import gc
import io
import json
import sys
import time
import traceback
from collections import OrderedDict, namedtuple

USER_FILENAME = "solution.py"

# --- Pure-Python functools.cache / lru_cache -------------------------------
# CPython's lru_cache wrapper is written in C. Under WebAssembly every
# recursive call that passes through C code consumes a large slice of the
# browser's JavaScript stack, and a Web Worker's stack is small: a memoized
# DFS (@cache) overflowed it at only ~400 levels deep, which kills Pyodide
# outright ("Maximum call stack size exceeded" / "memory access out of
# bounds"). Python-to-Python calls don't have that problem (Python 3.14 runs
# them on the heap - plain recursion works 100k+ deep), so the C wrapper is
# swapped for this pure-Python one, patched onto the functools module itself
# so `from functools import cache` in user code gets it too.
_CacheInfo = namedtuple("CacheInfo", ["hits", "misses", "maxsize", "currsize"])
_KWARGS_MARK = object()


def _make_cache_key(args: tuple, kwargs: dict, typed: bool):
    key = args
    if kwargs:
        key += (_KWARGS_MARK,) + tuple(sorted(kwargs.items()))
    if typed:
        key += tuple(type(value) for value in args) + tuple(type(value) for value in kwargs.values())
    return key


def _pure_lru_cache_wrapper(user_function, maxsize, typed: bool):
    entries: OrderedDict = OrderedDict()
    stats = {"hits": 0, "misses": 0}

    def wrapper(*args, **kwargs):
        key = _make_cache_key(args, kwargs, typed)
        if key in entries:
            stats["hits"] += 1
            if maxsize is not None:
                entries.move_to_end(key)
            return entries[key]
        stats["misses"] += 1
        result = user_function(*args, **kwargs)
        if maxsize is None or maxsize > 0:
            entries[key] = result
            if maxsize is not None and len(entries) > maxsize:
                entries.popitem(last=False)
        return result

    def cache_info():
        return _CacheInfo(stats["hits"], stats["misses"], maxsize, len(entries))

    def cache_clear():
        entries.clear()
        stats["hits"] = stats["misses"] = 0

    wrapper.cache_info = cache_info
    wrapper.cache_clear = cache_clear
    wrapper.cache_parameters = lambda: {"maxsize": maxsize, "typed": typed}
    return functools.update_wrapper(wrapper, user_function)


def _pure_lru_cache(maxsize=128, typed=False):
    # Same call shapes as functools.lru_cache: @lru_cache, @lru_cache(),
    # @lru_cache(None), @lru_cache(maxsize=...).
    if callable(maxsize) and not isinstance(maxsize, bool):
        return _pure_lru_cache_wrapper(maxsize, 128, typed)
    if maxsize is not None and maxsize < 0:
        maxsize = 0
    return lambda user_function: _pure_lru_cache_wrapper(user_function, maxsize, typed)


def _pure_cache(user_function):
    return _pure_lru_cache_wrapper(user_function, None, False)


functools.lru_cache = _pure_lru_cache
functools.cache = _pure_cache

# The pure-Python wrapper above adds one Python frame per memoized call,
# which the C version doesn't - so a @cache recursion would hit the
# recursion limit at half the depth CPython (and LeetCode) allows. Every
# limit is applied doubled to compensate, and reported back as set:
# getrecursionlimit() still reads 1000 by default, and a solution that calls
# sys.setrecursionlimit(10**4) gets the effective memoized depth it expects.
_RECURSION_FRAME_FACTOR = 2
_DEFAULT_RECURSION_LIMIT = 1000
_original_setrecursionlimit = sys.setrecursionlimit
_original_getrecursionlimit = sys.getrecursionlimit


def _setrecursionlimit(limit: int) -> None:
    _original_setrecursionlimit(limit * _RECURSION_FRAME_FACTOR)


def _getrecursionlimit() -> int:
    return _original_getrecursionlimit() // _RECURSION_FRAME_FACTOR


sys.setrecursionlimit = _setrecursionlimit
sys.getrecursionlimit = _getrecursionlimit

# Pre-imported into every run, like LeetCode's environment - starter code
# drops the reference solution's own imports (see starterCode.ts), so these
# have to be available without the user importing them.
PRELUDE = """
import bisect
import collections
import functools
import heapq
import itertools
import math
import string
from collections import Counter, OrderedDict, defaultdict, deque
from functools import cache, lru_cache
from heapq import heapify, heappop, heappush, heappushpop, heapreplace
from math import inf
from typing import *
"""


def _fresh_namespace(name: str) -> dict:
    # The recursion limit is interpreter-wide, so a previous run's
    # sys.setrecursionlimit would otherwise leak into this one.
    _setrecursionlimit(_DEFAULT_RECURSION_LIMIT)
    namespace = {"__name__": name}
    exec(PRELUDE, namespace)
    return namespace


def _user_frames_traceback(exc: BaseException) -> tuple[str, int | None]:
    # Keep only frames from the user's file - harness frames are noise.
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == USER_FILENAME]
    lines = traceback.format_list(frames) + traceback.format_exception_only(type(exc), exc)
    line = frames[-1].lineno if frames else getattr(exc, "lineno", None)
    return "".join(lines).rstrip(), line


def _normalize(value):
    # Tuples -> lists, etc., so results compare the same way JSON test data does.
    # allow_nan=False: json.dumps would otherwise emit bare NaN/Infinity, which
    # is not valid JSON and makes the browser's JSON.parse throw. Such values
    # (e.g. returning math.inf) fall back to their repr, shown as text.
    try:
        return json.loads(json.dumps(value, allow_nan=False))
    except (TypeError, ValueError, RecursionError):
        try:
            return repr(value)
        except RecursionError:
            return "<value too deeply nested to display>"


def _sort_key(value) -> str:
    return json.dumps(value, sort_keys=True)


FLOAT_TOLERANCE = 1e-5


def _equal(got, expected, numbers_equal) -> bool:
    # Structural ==, except that a bool never equals a number at any depth:
    # Python's True == 1 would otherwise let [True, False] pass for [1, 0]
    # (and vice versa). int vs float (3 vs 3.0) is left to numbers_equal.
    # Plain loops rather than all(...) so deep values don't recurse through C.
    if isinstance(got, bool) or isinstance(expected, bool):
        return type(got) is type(expected) and got == expected
    if isinstance(got, (int, float)) and isinstance(expected, (int, float)):
        return numbers_equal(got, expected)
    if isinstance(got, list) and isinstance(expected, list):
        if len(got) != len(expected):
            return False
        for g, e in zip(got, expected):
            if not _equal(g, e, numbers_equal):
                return False
        return True
    if isinstance(got, dict) and isinstance(expected, dict):
        if got.keys() != expected.keys():
            return False
        for key, value in got.items():
            if not _equal(value, expected[key], numbers_equal):
                return False
        return True
    return got == expected


def _exact_numbers(got, expected) -> bool:
    return got == expected


def _close_numbers(got, expected) -> bool:
    return abs(got - expected) <= FLOAT_TOLERANCE * max(1.0, abs(expected))


def _strict_equal(got, expected) -> bool:
    return _equal(got, expected, _exact_numbers)


def _approx_equal(got, expected) -> bool:
    return _equal(got, expected, _close_numbers)


def _matches(got, expected, spec: dict, args: list) -> bool:
    mode = spec.get("compare", "exact")
    if mode == "unordered" and isinstance(got, list) and isinstance(expected, list):
        return _strict_equal(sorted(got, key=_sort_key), sorted(expected, key=_sort_key))
    if mode == "unordered-deep" and isinstance(got, list) and isinstance(expected, list):
        def canon(groups):
            inner = [sorted(g, key=_sort_key) if isinstance(g, list) else g for g in groups]
            return sorted(inner, key=_sort_key)
        return _strict_equal(canon(got), canon(expected))
    if mode == "float":
        return _approx_equal(got, expected)
    if mode == "validator":
        return bool(VALIDATORS[spec["validator"]](args, got, expected))
    return _strict_equal(got, expected)


def _snake_to_camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(part.title() for part in rest)


def _camel_to_snake(name: str) -> str:
    return "".join(f"_{c.lower()}" if c.isupper() else c for c in name).lstrip("_")


def _resolve_entry(namespace: dict, entry: str, solution=None):
    # Accepts the app's snake_case name, LeetCode's camelCase name, or either
    # as a method on a LeetCode-style `class Solution`, so code pasted from
    # LeetCode runs unchanged. `solution` reuses an existing instance.
    candidates = (entry, _snake_to_camel(entry), _camel_to_snake(entry))
    for name in candidates:
        fn = namespace.get(name)
        if callable(fn):
            return fn
    solution_cls = namespace.get("Solution")
    if solution_cls is not None:
        instance = solution if solution is not None else solution_cls()
        for name in candidates:
            method = getattr(instance, name, None)
            if callable(method):
                return method
    return None


def _call_method(obj, op: str, op_args: list):
    for name in (op, _snake_to_camel(op), _camel_to_snake(op)):
        method = getattr(obj, name, None)
        if callable(method):
            return method(*op_args)
    raise AttributeError(f"{type(obj).__name__} has no method {op!r}")


class _MissingEntry(Exception):
    pass


def _resolve_or_raise(namespace: dict, entry: str, solution=None):
    fn = _resolve_entry(namespace, entry, solution)
    if fn is None:
        raise _MissingEntry(f"Define a function named `{entry}` (or a `Solution` class with that method).")
    return fn


def _check_entry_points(namespace: dict, spec: dict) -> None:
    # Fails fast (as a setup error) before any test runs if the code doesn't
    # define what the suite will call.
    kind = spec.get("kind", "function")
    if kind == "design":
        if not isinstance(namespace.get(spec["entryPoint"]), type):
            raise _MissingEntry(f"Define a class named `{spec['entryPoint']}`.")
    elif kind == "compose":
        for entry in spec["entryPoint"]:
            _resolve_or_raise(namespace, entry)
    else:
        _resolve_or_raise(namespace, spec["entryPoint"])


def _execute_case(namespace: dict, spec: dict, args: list):
    """Runs one test case against the code in `namespace` and returns its
    JSON-able result - the single code path shared by grading user code and
    by compute_expected (generating expected values from the reference)."""
    kind = spec.get("kind", "function")
    if kind == "design":
        # LeetCode's operations format: args = [["Cls", "op", ...], [[ctor args], [op args], ...]]
        ops, op_args = args
        instance = namespace[spec["entryPoint"]](*op_args[0])
        try:
            return [None] + [_normalize(_call_method(instance, op, a)) for op, a in zip(ops[1:], op_args[1:])]
        finally:
            # e.g. a Trie holding a 2,000-char word - see dismantle().
            dismantle([instance], namespace)

    arg_types = spec.get("argTypes", [])
    return_type = spec.get("returnType")
    built, forbidden_ids = build_args(namespace, arg_types, args)
    value = None
    try:
        if kind == "compose":
            # e.g. ["encode", "decode"]: the result is decode(encode(*args)).
            # One shared Solution instance, as LeetCode does, so state kept
            # by encode is still there for decode.
            solution_cls = namespace.get("Solution")
            solution = solution_cls() if isinstance(solution_cls, type) else None
            value = _resolve_or_raise(namespace, spec["entryPoint"][0], solution)(*built)
            for entry in spec["entryPoint"][1:]:
                value = _resolve_or_raise(namespace, entry, solution)(value)
        else:
            value = _resolve_or_raise(namespace, spec["entryPoint"])(*built)

        in_place = spec.get("inPlaceArg")
        if in_place is not None:
            # In-place problems return None; the answer is the mutated argument.
            in_place_type = arg_types[in_place] if in_place < len(arg_types) else None
            return _normalize(serialize_value(built[in_place], in_place_type))
        return _normalize(serialize_value(value, return_type, forbidden_ids))
    finally:
        # Unlink node chains iteratively before they're freed - see dismantle().
        node_roots = [arg for arg, arg_type in zip(built, arg_types) if arg_type in NODE_TYPES]
        if return_type in NODE_TYPES:
            node_roots.append(value)
        dismantle(node_roots, namespace)


def run_script(code: str) -> str:
    # For problems without a test suite yet: execute the file top to bottom
    # and hand back whatever it printed, like a plain `python solution.py`.
    stdout = io.StringIO()
    previous_stdout = sys.stdout
    sys.stdout = stdout
    started = time.perf_counter()
    error, error_line = None, None
    namespace = _fresh_namespace("__main__")
    try:
        exec(compile(code, USER_FILENAME, "exec"), namespace)
    except BaseException as exc:
        error, error_line = _user_frames_traceback(exc)
    finally:
        sys.stdout = previous_stdout
        _restore_interpreter()
        dismantle_namespace(namespace)
    # Serialized only after the restore, so a run that broke `json` (or
    # anything json relies on) still gets a valid payload back.
    return json.dumps({
        "script": {
            "stdout": stdout.getvalue(),
            "error": error,
            "errorLine": error_line,
            "ms": round((time.perf_counter() - started) * 1000, 2),
        }
    })


class _Capture:
    """Redirects sys.stdout into `buffer` for the duration of a with-block."""

    def __init__(self, buffer: io.StringIO):
        self.buffer = buffer

    def __enter__(self):
        self.previous = sys.stdout
        sys.stdout = self.buffer
        return self.buffer

    def __exit__(self, *exc_info):
        sys.stdout = self.previous
        return False


def _load_code(code: str, stdout: io.StringIO) -> dict:
    """Executes the user's file and returns its namespace. Whatever it prints
    at module level (top-level prints, debug output in class bodies) goes to
    `stdout`, which the caller owns - so the prints survive a load that raises
    and can be shown alongside the setup error."""
    namespace = _fresh_namespace("solution")
    try:
        with _Capture(stdout):
            exec(compile(code, USER_FILENAME, "exec"), namespace)
    except BaseException:
        # Restored before teardown: dismantle() relies on the stdlib too.
        _restore_interpreter()
        dismantle_namespace(namespace)
        raise
    return namespace


def _setup_error(exc: BaseException, stdout: str = "") -> dict:
    if isinstance(exc, _MissingEntry):
        message, line = str(exc), None
    else:
        message, line = _user_frames_traceback(exc)
    return {"setupError": message, "errorLine": line, "stdout": stdout}


def _error_message(exc: BaseException) -> tuple[str, int | None]:
    # A wrong-shaped return value is the user's mistake but is detected in
    # adapter code, so it has no user frames - show just the explanation.
    if isinstance(exc, ShapeError):
        return f"Wrong return type: {exc}", None
    return _user_frames_traceback(exc)


def run_suite(code: str, spec_json: str, tests_json: str) -> str:
    spec = json.loads(spec_json)
    tests = json.loads(tests_json)
    # Serialized only once the interpreter is restored - see run_script.
    return json.dumps(_suite_payload(code, spec, tests))


def _suite_payload(code: str, spec: dict, tests: list) -> dict:
    # Module-level prints (and any from a LeetCode-style Solution.__init__
    # run by the entry-point check) are collected here, so they're shown
    # whether loading succeeds or fails with a setup error.
    load_stdout = io.StringIO()
    try:
        namespace = _load_code(code, load_stdout)
    except BaseException as exc:
        return _setup_error(exc, load_stdout.getvalue())
    try:
        # Entry-point checks may instantiate a `Solution` class, whose
        # __init__ is user code that can raise.
        try:
            with _Capture(load_stdout):
                _check_entry_points(namespace, spec)
        except BaseException as exc:
            return _setup_error(exc, load_stdout.getvalue())
        results = _run_tests(namespace, spec, tests)
        if results:
            # Module-level prints ran before any test: show them on the first.
            results[0]["stdout"] = load_stdout.getvalue() + results[0]["stdout"]
        return {"results": results}
    finally:
        _restore_interpreter()
        # Deep structures left in user globals - see dismantle().
        dismantle_namespace(namespace)


def _run_tests(namespace: dict, spec: dict, tests: list) -> list:
    results = []
    for test in tests:
        stdout = io.StringIO()
        previous_stdout = sys.stdout
        sys.stdout = stdout
        started = time.perf_counter()
        error, error_line, got = None, None, None
        try:
            # Inside the try: malformed test data (a bad $range, a missing
            # key) becomes this test's error row, not a worker "crash".
            args = expand_args(copy.deepcopy(test["args"]))
            got = _execute_case(namespace, spec, copy.deepcopy(args))
            status = "pass" if _matches(got, test["expected"], spec, args) else "fail"
        except BaseException as exc:
            status = "error"
            error, error_line = _error_message(exc)
        finally:
            sys.stdout = previous_stdout
        results.append({
            "status": status,
            "got": got,
            "stdout": stdout.getvalue(),
            "error": error,
            "errorLine": error_line,
            "ms": round((time.perf_counter() - started) * 1000, 2),
        })
    return results


def compute_expected(code: str, spec_json: str, cases_json: str) -> str:
    """Used by scripts/build-test-suites.mjs (never in the browser): runs the
    reference solution on each case's args and returns its answers, so
    expected values in src/data/tests are derived, not hand-written."""
    spec = json.loads(spec_json)
    cases = json.loads(cases_json)
    # Module-level prints are dropped: only the answers matter here.
    # (_load_code restores the interpreter itself if loading raises.)
    namespace = _load_code(code, io.StringIO())
    try:
        _check_entry_points(namespace, spec)
        expected = []
        for index, case in enumerate(cases):
            args = expand_args(copy.deepcopy(case["args"]))
            try:
                expected.append(_execute_case(namespace, spec, args))
            except BaseException as exc:
                raise RuntimeError(f"reference solution failed on case {index} {case['args']!r}: {exc!r}") from exc
    finally:
        _restore_interpreter()
        dismantle_namespace(namespace)
    return json.dumps(expected)


# --- Interpreter isolation -------------------------------------------------
# User code shares one interpreter with the harness and with every later run
# in the same worker, so `builtins.len = ...`, `json.dumps = ...`,
# `sys.stderr = ...`, `gc.disable()` or a `sys.settrace` hook would otherwise
# leak into every later run until the worker restarts. The state below is
# snapshotted at the very end of loading (after functools/sys are patched
# above) and put back after every run: before teardown, since dismantle()
# relies on the stdlib too, and before the payload is serialized.
#
# This protects against honest mistakes and casual monkeypatching, not
# against hostile code: in-place mutation of a module's objects (appending to
# a module-level list), modules outside this list, and the harness's own
# globals (reachable via `import __main__`) are not covered.
PROTECTED_MODULES = (
    # Used by the harness and harness_types.py.
    "builtins", "sys", "gc", "copy", "functools", "io", "json", "json.decoder",
    "json.encoder", "json.scanner", "time", "traceback", "linecache", "enum", "types",
    # Pre-imported into user code (PRELUDE).
    "bisect", "collections", "heapq", "itertools", "math", "string", "typing",
)
exec(PRELUDE, {})  # every PRELUDE module must be imported before the snapshot

_IMMUTABLE_TYPE_FLAG = 1 << 8  # Py_TPFLAGS_IMMUTABLETYPE


def _defined_classes(module) -> list:
    # Pure-Python classes a module defines (collections.Counter, ...) can be
    # monkeypatched too (Counter.most_common = ...), so their own attributes
    # are snapshotted as well. C types can't be patched and are skipped.
    return [
        value for value in vars(module).values()
        if isinstance(value, type)
        and value.__module__ == module.__name__
        and not value.__flags__ & _IMMUTABLE_TYPE_FLAG
    ]


_MODULE_SNAPSHOTS = [(sys.modules[name], dict(vars(sys.modules[name]))) for name in PROTECTED_MODULES]
_CLASS_SNAPSHOTS = [(cls, dict(vars(cls))) for module, _ in _MODULE_SNAPSHOTS for cls in _defined_classes(module)]
_GC_WAS_ENABLED = gc.isenabled()
_GC_THRESHOLD = gc.get_threshold()
_INT_MAX_STR_DIGITS = sys.get_int_max_str_digits()
# Bound now, so user code replacing them on the module can't affect a restore.
_settrace, _setprofile, _set_int_max_str_digits = sys.settrace, sys.setprofile, sys.set_int_max_str_digits
_gc_enable, _gc_disable, _gc_set_threshold = gc.enable, gc.disable, gc.set_threshold
_MISSING = object()


def _restore_dict(current: dict, snapshot: dict) -> None:
    for name in [name for name in current if name not in snapshot]:
        del current[name]
    for name, value in snapshot.items():
        if current.get(name, _MISSING) is not value:
            current[name] = value


def _restore_class(cls: type, snapshot: dict) -> None:
    # A class __dict__ is a read-only mappingproxy: go through setattr.
    current = vars(cls)
    for name in [name for name in current if name not in snapshot]:
        delattr(cls, name)
    for name, value in snapshot.items():
        if current.get(name, _MISSING) is not value:
            setattr(cls, name, value)


def _restore_interpreter() -> None:
    # Hooks first: a trace function would otherwise run on every line of
    # the restore itself.
    _settrace(None)
    _setprofile(None)
    for module, snapshot in _MODULE_SNAPSHOTS:
        # sys's dict covers sys.stdout/stderr/stdin and replaced sys functions.
        _restore_dict(vars(module), snapshot)
        sys.modules[module.__name__] = module
    for cls, snapshot in _CLASS_SNAPSHOTS:
        _restore_class(cls, snapshot)
    _original_setrecursionlimit(_DEFAULT_RECURSION_LIMIT * _RECURSION_FRAME_FACTOR)
    if _GC_WAS_ENABLED:
        _gc_enable()
    else:
        _gc_disable()
    _gc_set_threshold(*_GC_THRESHOLD)
    _set_int_max_str_digits(_INT_MAX_STR_DIGITS)
