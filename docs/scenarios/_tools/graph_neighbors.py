# Graphify-запрос: связи механики в графе кода (graphify-out/graph.json).
# Зачем: карточка сценария перечисляет связанные механики — связь берётся из графа, а не из головы.
# Использование:
#   python docs/scenarios/_tools/graph_neighbors.py lookArbiter setPost
#   python docs/scenarios/_tools/graph_neighbors.py --file src/game/470_fight_cycle.js --depth 2
# Вывод: по каждому имени — узел (файл:строка) и связи 1–2 шага с типом отношения, только код игры.
import io, json, os, sys, collections

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
G = json.load(io.open(os.path.join(ROOT, "graphify-out", "graph.json"), encoding="utf-8"))
nodes = {n["id"]: n for n in G["nodes"]}
adj = collections.defaultdict(list)
for l in G["links"]:
    s, t = l.get("source"), l.get("target")
    rel = l.get("relation", "")
    ctx = l.get("context") or ""
    if s in nodes and t in nodes:
        adj[s].append((t, rel, ctx))
        adj[t].append((s, rel + "(in)", ctx))

def is_game(n):
    f = n.get("source_file") or ""
    return f.startswith("src/game/") or f.startswith("data/maps/")

def name(n):
    return n.get("label") or n.get("norm_label") or n["id"]

def where(n):
    return "%s:%s" % (n.get("source_file", "?"), (n.get("source_location") or "").lstrip("L"))

args = sys.argv[1:]
depth = 1
want_file = None
if args[:1] == ["--depth"]:
    depth = int(args[1]); args = args[2:]
if args[:1] == ["--file"]:
    want_file = args[1]; args = args[2:]

targets = []
if want_file:
    targets = [n for n in G["nodes"] if (n.get("source_file") or "") == want_file]
else:
    low = {a.lower().rstrip("()") for a in args}
    targets = [n for n in G["nodes"]
               if (n.get("norm_label") or "").lower().rstrip("()") in low and is_game(n)]

if not targets:
    print("узлы не найдены (проверьте имя: узел графа — функция/класс, а не файл)")
    sys.exit(2)

seen_out, lines = set(), []
for t in targets:
    lines.append("## %s — %s" % (name(t), where(t)))
    frontier = [(t["id"], 0)]
    while frontier:
        nid, d = frontier.pop(0)
        if d >= depth:
            continue
        for (to, rel, ctx) in adj[nid]:
            if to in seen_out:
                continue
            seen_out.add(to)
            n = nodes[to]
            if is_game(n):
                lines.append("  %s%s  [%s] %s" % ("  " * d + "-> ", name(n), rel, where(n)))
            frontier.append((to, d + 1))
    lines.append("")
print("\n".join(lines))
