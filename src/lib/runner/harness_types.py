# Argument/return adapters and answer validators for harness.py - loaded into
# the same Pyodide globals just before it (see pythonWorker.ts).
#
# Test data is plain JSON in LeetCode's own notation (a linked list is
# [1,2,3], a tree is level order [1,null,2], a graph is an adjacency list).
# A suite's `argTypes` / `returnType` name the adapter that converts between
# that JSON and real node objects, so test files stay readable and
# language-neutral while user code receives (and returns) actual nodes.
import enum
import random
import sys
import types
from collections import deque


# Raised for a malformed value crossing the adapter boundary - a wrong-shaped
# return value from user code, or a test data mistake.
class ShapeError(Exception):
    pass


NOT_A_COPY = "<returned the original nodes, not a copy>"
MAX_SERIALIZED_NODES = 100_000


# --- Compact large inputs --------------------------------------------------
# {"$range": [start, stop]} / {"$range": [start, stop, step]} and
# {"$repeat": [value, count]} keep performance tests small on disk.
# {"$bst": [lo, hi]} is the LeetCode level order of a height-balanced BST over
# range(lo, hi) - LeetCode-sized trees that stay ~log2(n) deep, so recursive
# solutions never get near the default recursion limit. An extra
# "swap": [a, b] key exchanges the values a and b afterwards (same shape,
# BST property broken) for large invalid-BST cases.
# {"$text": [pattern, length]} is `pattern` repeated and cut to exactly
# `length` characters; {"$randtext": [alphabet, length, seed]} is `length`
# characters drawn from `alphabet` by random.Random(seed) - long strings
# without megabyte-sized suite files, reproducible for a given seed.
def _balanced_bst_level_order(lo: int, hi: int) -> list:
    values, queue = [], deque([(lo, hi)])
    while queue:
        start, stop = queue.popleft()
        if start >= stop:
            values.append(None)
            continue
        mid = (start + stop) // 2
        values.append(mid)
        queue.extend(((start, mid), (mid + 1, stop)))
    while values and values[-1] is None:
        values.pop()
    return values


def _swap_values(level_order: list, a, b) -> list:
    if a == b or a not in level_order or b not in level_order:
        raise ValueError(f"$bst swap needs two distinct values in the tree, got {a!r} and {b!r}")
    i, j = level_order.index(a), level_order.index(b)
    swapped = list(level_order)
    swapped[i], swapped[j] = b, a
    return swapped


def _repeat_text(pattern: str, length: int) -> str:
    if length < 0 or (length > 0 and not pattern):
        raise ValueError(f"$text needs a non-empty pattern and a length >= 0, got {pattern!r}, {length!r}")
    if length == 0:
        return ""
    return (pattern * (length // len(pattern) + 1))[:length]


def _random_text(alphabet: str, length: int, seed: int) -> str:
    if length < 0 or (length > 0 and not alphabet):
        raise ValueError(f"$randtext needs a non-empty alphabet and a length >= 0, got {alphabet!r}, {length!r}")
    return "".join(random.Random(seed).choices(alphabet, k=length))


def expand_args(value):
    if isinstance(value, dict):
        if set(value) == {"$range"}:
            return list(range(*value["$range"]))
        if set(value) in ({"$bst"}, {"$bst", "swap"}):
            lo, hi = value["$bst"]
            level_order = _balanced_bst_level_order(lo, hi)
            if "swap" in value:
                return _swap_values(level_order, *value["swap"])
            return level_order
        if set(value) == {"$text"}:
            return _repeat_text(*value["$text"])
        if set(value) == {"$randtext"}:
            return _random_text(*value["$randtext"])
        if set(value) == {"$repeat"}:
            item, count = value["$repeat"]
            return [expand_args(item) for _ in range(count)]
        return {key: expand_args(item) for key, item in value.items()}
    if isinstance(value, list):
        return [expand_args(item) for item in value]
    return value


# --- Node construction -----------------------------------------------------
# Nodes are created with object.__new__ + attribute assignment rather than
# the class's own constructor, because constructor signatures differ between
# problems (ListNode(val, next) vs ListNode(x)) while the attribute names
# LeetCode's checkers rely on don't. The user's own class is used when their
# code defines one, so isinstance checks and their methods keep working.
class _ListNode:
    def __repr__(self):
        return f"ListNode({self.val})"


class _TreeNode:
    def __repr__(self):
        return f"TreeNode({self.val})"


class _Node:
    def __repr__(self):
        return f"Node({self.val})"


def _new_node(namespace: dict, class_name: str, fallback: type, **fields):
    cls = namespace.get(class_name)
    node = object.__new__(cls if isinstance(cls, type) else fallback)
    for name, value in fields.items():
        setattr(node, name, value)
    return node


def _build_list(namespace: dict, values: list):
    head = None
    for value in reversed(values):
        head = _new_node(namespace, "ListNode", _ListNode, val=value, next=head)
    return head


def _build_cycle_list(namespace: dict, spec: dict):
    values, pos = spec["values"], spec["pos"]
    nodes = [_new_node(namespace, "ListNode", _ListNode, val=value, next=None) for value in values]
    for current, following in zip(nodes, nodes[1:]):
        current.next = following
    if nodes and pos is not None and pos >= 0:
        nodes[-1].next = nodes[pos]
    return nodes[0] if nodes else None


def _build_tree(namespace: dict, values: list):
    if not values or values[0] is None:
        return None

    def make(value):
        return _new_node(namespace, "TreeNode", _TreeNode, val=value, left=None, right=None)

    root = make(values[0])
    queue = deque([root])
    i = 1
    while queue and i < len(values):
        node = queue.popleft()
        for side in ("left", "right"):
            if i < len(values) and values[i] is not None:
                child = make(values[i])
                setattr(node, side, child)
                queue.append(child)
            i += 1
    return root


def _find_tree_node(root, value):
    stack = [root]
    while stack:
        node = stack.pop()
        if node is None:
            continue
        if node.val == value:
            return node
        stack.extend((node.left, node.right))
    raise ShapeError(f"test data error: no node with value {value!r} in the tree")


def _build_random_list(namespace: dict, pairs: list):
    nodes = [_new_node(namespace, "Node", _Node, val=val, next=None, random=None) for val, _ in pairs]
    for current, following in zip(nodes, nodes[1:]):
        current.next = following
    for node, (_, random_index) in zip(nodes, pairs):
        node.random = nodes[random_index] if random_index is not None else None
    return nodes[0] if nodes else None


def _build_graph(namespace: dict, adjacency: list):
    # LeetCode's clone-graph notation: node i+1's neighbors are adjacency[i].
    nodes = [_new_node(namespace, "Node", _Node, val=i + 1, neighbors=[]) for i in range(len(adjacency))]
    for node, neighbor_vals in zip(nodes, adjacency):
        node.neighbors = [nodes[v - 1] for v in neighbor_vals]
    return nodes[0] if nodes else None


def _reachable_ids(start, arg_type: str) -> set:
    # Every node object reachable from an input, for the "must be a copy" check.
    seen, stack = set(), [start]
    while stack:
        node = stack.pop()
        if node is None or id(node) in seen:
            continue
        seen.add(id(node))
        if arg_type == "RandomListNode":
            stack.extend((node.next, node.random))
        elif arg_type == "GraphNode":
            stack.extend(node.neighbors)
    return seen


def build_args(namespace: dict, arg_types: list, args: list) -> tuple[list, set]:
    """JSON args -> Python objects. Also returns the ids of input nodes that
    must not appear in the result, for copy-required problems."""
    built, forbidden_ids = [], set()
    first_tree = None
    for index, value in enumerate(args):
        arg_type = arg_types[index] if index < len(arg_types) else None
        if arg_type is None:
            built.append(value)
        elif arg_type == "ListNode":
            built.append(_build_list(namespace, value))
        elif arg_type == "ListNode[]":
            built.append([_build_list(namespace, values) for values in value])
        elif arg_type == "CycleListNode":
            built.append(_build_cycle_list(namespace, value))
        elif arg_type == "TreeNode":
            tree = _build_tree(namespace, value)
            first_tree = tree if first_tree is None else first_tree
            built.append(tree)
        elif arg_type == "TreeNodeRef":
            if first_tree is None:
                raise ShapeError("test data error: TreeNodeRef needs a TreeNode argument before it")
            built.append(_find_tree_node(first_tree, value))
        elif arg_type == "RandomListNode":
            head = _build_random_list(namespace, value)
            forbidden_ids |= _reachable_ids(head, arg_type)
            built.append(head)
        elif arg_type == "GraphNode":
            start = _build_graph(namespace, value)
            forbidden_ids |= _reachable_ids(start, arg_type)
            built.append(start)
        else:
            raise ShapeError(f"test data error: unknown argument type {arg_type!r}")
    return built, forbidden_ids


# --- Serialization back to JSON --------------------------------------------
def _require(value, attrs: tuple, type_name: str) -> None:
    if value is not None and not all(hasattr(value, attr) for attr in attrs):
        raise ShapeError(f"expected a {type_name} (or None), got {type(value).__name__}")


def _serialize_list(head):
    values, node = [], head
    while node is not None:
        _require(node, ("val", "next"), "ListNode")
        values.append(node.val)
        if len(values) > MAX_SERIALIZED_NODES:
            return "<linked list has a cycle or is too long>"
        node = node.next
    return values


def _serialize_tree(root):
    _require(root, ("val", "left", "right"), "TreeNode")
    values, queue = [], deque([root])
    while queue:
        node = queue.popleft()
        if node is None:
            values.append(None)
            continue
        _require(node, ("val", "left", "right"), "TreeNode")
        values.append(node.val)
        if len(values) > MAX_SERIALIZED_NODES:
            return "<tree is too large or has a cycle>"
        queue.extend((node.left, node.right))
    while values and values[-1] is None:
        values.pop()
    return values


def _serialize_random_list(head, forbidden_ids: set):
    nodes, node = [], head
    while node is not None:
        _require(node, ("val", "next", "random"), "Node")
        if id(node) in forbidden_ids:
            return NOT_A_COPY
        nodes.append(node)
        if len(nodes) > MAX_SERIALIZED_NODES:
            return "<linked list has a cycle or is too long>"
        node = node.next
    index_of = {id(n): i for i, n in enumerate(nodes)}
    result = []
    for n in nodes:
        if n.random is None:
            result.append([n.val, None])
            continue
        if id(n.random) in forbidden_ids:
            return NOT_A_COPY
        if id(n.random) not in index_of:
            # Serializing it as null would wrongly pass wherever null is expected.
            raise ShapeError(f"node {len(result)}'s random pointer points to a node that is not in the returned list")
        result.append([n.val, index_of[id(n.random)]])
    return result


def _serialize_graph(start, forbidden_ids: set):
    if start is None:
        return []
    by_val, queue = {}, deque([start])
    while queue:
        node = queue.popleft()
        _require(node, ("val", "neighbors"), "Node")
        if id(node) in forbidden_ids:
            return NOT_A_COPY
        if node.val in by_val:
            continue
        by_val[node.val] = node
        queue.extend(node.neighbors)
    return [[neighbor.val for neighbor in by_val[val].neighbors] for val in sorted(by_val)]


def serialize_value(value, value_type, forbidden_ids: set = frozenset()):
    """Python result -> JSON-able value, per the suite's returnType."""
    if value_type is None:
        return value
    if value_type in ("ListNode", "CycleListNode"):
        return _serialize_list(value)
    if value_type == "ListNode[]":
        return [_serialize_list(head) for head in value]
    if value_type == "TreeNode":
        return _serialize_tree(value)
    if value_type == "TreeNodeVal":
        _require(value, ("val",), "TreeNode")
        return None if value is None else value.val
    if value_type == "RandomListNode":
        return _serialize_random_list(value, forbidden_ids)
    if value_type == "GraphNode":
        return _serialize_graph(value, forbidden_ids)
    raise ShapeError(f"test data error: unknown return type {value_type!r}")


# --- Safe teardown -----------------------------------------------------------
# When the last reference to a long chain of nodes goes away, CPython frees it
# recursively (node 1's dealloc drops node 2, whose dealloc drops node 3...),
# and in WebAssembly that recursion runs on the Web Worker's small JS stack: a
# plain 5,000-node linked list - well within LeetCode's limits - killed
# Pyodide outright. Clearing every link first, iteratively, lets each node be
# freed on its own. The same applies to any deep structure built from the
# user's own classes (a Trie holding a 2,000-char word) or containers, so this
# walks every instance of a class defined in user code (or a harness node
# class) plus every list/dict/set/deque reachable from them.
#
# Called on node-typed inputs/results and design instances after each test
# case (_execute_case) and on the user's module globals after each run. Not
# covered: a long chain the user's code builds and drops *mid-call* - the
# harness has no hook there; that still crashes, and PythonRunner restarts
# the worker.
NODE_TYPES = {"ListNode", "ListNode[]", "CycleListNode", "TreeNode", "RandomListNode", "GraphNode"}
# User code runs in a namespace named "solution" (run_suite) or "__main__"
# (run_script); the harness's own fallback node classes are also "__main__".
_USER_MODULES = frozenset({"solution", "__main__"})
_CLEARABLE = (list, dict, set, deque)


def _is_user_instance(item) -> bool:
    # Enum members are singletons owned by their class, never per-case data.
    if isinstance(item, (type, enum.Enum)):
        return False
    return type(item).__module__ in _USER_MODULES


def _slot_names(item) -> list:
    names = []
    for cls in type(item).__mro__:
        slots = cls.__dict__.get("__slots__", ())
        names.extend([slots] if isinstance(slots, str) else slots)
    return [name for name in names if name not in ("__dict__", "__weakref__")]


def _children(item) -> list:
    if isinstance(item, dict):
        children = [*item.keys(), *item.values()]
    elif isinstance(item, (list, tuple, set, frozenset, deque)):
        children = list(item)
    else:
        children = []
    # A user class may also subclass a container (class Trie(dict)).
    if _is_user_instance(item):
        if hasattr(item, "__dict__"):
            children.extend(vars(item).values())
        children.extend(getattr(item, name, None) for name in _slot_names(item))
    return children


def _is_module_globals(item) -> bool:
    # Never clear a module's namespace (or sys.modules) even if user code
    # stashed a reference to one in an attribute.
    return isinstance(item, dict) and ("__builtins__" in item or item is sys.modules)


def _unlink(item) -> None:
    if isinstance(item, _CLEARABLE):
        item.clear()
    if not _is_user_instance(item):
        return
    if hasattr(item, "__dict__"):
        vars(item).clear()
    for name in _slot_names(item):
        try:
            object.__delattr__(item, name)
        except AttributeError:
            pass  # slot never assigned - nothing to unlink


def _definition_children(item) -> list:
    # What a user-defined class or function keeps alive between cases: class
    # attributes (incl. enum members), default arguments, closure cells.
    if isinstance(item, (staticmethod, classmethod)):
        return [item.__func__]
    if isinstance(item, type):
        return list(vars(item).values())
    if isinstance(item, types.FunctionType):
        cells = [cell.cell_contents for cell in item.__closure__ or () if cell.cell_contents is not None]
        return [*(item.__defaults__ or ()), *(item.__kwdefaults__ or {}).values(), *cells]
    return []


def _is_user_definition(item) -> bool:
    is_definition = isinstance(item, (type, types.FunctionType, staticmethod, classmethod))
    return is_definition and getattr(item, "__module__", None) in _USER_MODULES


def _shared_ids(namespace: dict | None) -> set:
    """ids of objects that outlive one test case and so must never be
    unlinked: anything a loaded module exposes (sys.path, ...) and, when
    `namespace` is given, everything reachable from the user's globals,
    classes and functions (module constants, class attributes, enum members,
    mutable defaults). Without this, case 1's teardown would empty e.g. a
    module-level DIRS list and case 2 would fail."""
    shared = set()
    for module in list(sys.modules.values()):
        module_vars = getattr(module, "__dict__", None)
        if isinstance(module_vars, dict):
            shared.update(id(value) for value in module_vars.values())
    if namespace is None:
        return shared
    seen, stack = set(), [value for name, value in namespace.items() if not name.startswith("__")]
    while stack:
        item = stack.pop()
        if item is None or id(item) in seen:
            continue
        seen.add(id(item))
        if _is_user_definition(item):
            stack.extend(_definition_children(item))
            continue
        if isinstance(item, (*_CLEARABLE, tuple, frozenset)) or _is_user_instance(item):
            shared.add(id(item))
            stack.extend(_children(item))
    return shared


def dismantle(roots: list, namespace: dict | None = None) -> None:
    """Unlinks the per-case objects reachable from `roots`. Pass the user's
    `namespace` to protect state shared across cases (see _shared_ids); omit
    it only when the whole run is over. Never raises: a teardown failure just
    means falling back to CPython's normal freeing, and must not replace a
    graded result."""
    try:
        _dismantle(roots, _shared_ids(namespace))
    except Exception:  # noqa: BLE001 - deliberate, see docstring
        pass


def _dismantle(roots: list, shared: set) -> None:
    seen, owned, stack = set(), [], list(roots)
    while stack:
        item = stack.pop()
        if item is None or id(item) in seen or id(item) in shared:
            continue
        is_container = isinstance(item, (*_CLEARABLE, tuple, frozenset))
        if not (is_container or _is_user_instance(item)) or _is_module_globals(item):
            continue
        seen.add(id(item))
        owned.append(item)
        stack.extend(_children(item))
    # `owned` keeps every object alive while links are cut, so nothing is
    # freed until the end - and then each one is freed on its own.
    for item in owned:
        if not isinstance(item, (tuple, frozenset)):
            _unlink(item)


def dismantle_namespace(namespace: dict) -> None:
    # The run is over, so the user's own globals are fair game - only
    # module-owned objects stay protected.
    dismantle([value for name, value in namespace.items() if not name.startswith("__")])


# --- Validators for problems with more than one correct answer ------------
# Each gets the test's JSON args, the user's (serialized) answer, and the
# reference solution's answer, and decides whether the user's is acceptable.
def _valid_topological_order(args: list, got, expected) -> bool:
    num_courses, prerequisites = args
    if expected == []:
        return got == []
    if not isinstance(got, list) or sorted(got) != list(range(num_courses)):
        return False
    position = {course: i for i, course in enumerate(got)}
    return all(position[before] < position[after] for after, before in prerequisites)


def _valid_alien_order(args: list, got, expected) -> bool:
    (words,) = args
    if expected == "":
        return got == ""
    letters = {c for word in words for c in word}
    if not isinstance(got, str) or len(got) != len(letters) or set(got) != letters:
        return False
    rank = {c: i for i, c in enumerate(got)}
    for first, second in zip(words, words[1:]):
        for a, b in zip(first, second):
            if a != b:
                if rank[a] > rank[b]:
                    return False
                break
    return True


def _valid_longest_palindrome(args: list, got, expected) -> bool:
    (s,) = args
    return isinstance(got, str) and len(got) == len(expected) and got == got[::-1] and got in s


VALIDATORS = {
    "topological-order": _valid_topological_order,
    "alien-order": _valid_alien_order,
    "longest-palindrome": _valid_longest_palindrome,
}
