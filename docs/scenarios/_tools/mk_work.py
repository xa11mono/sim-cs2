# Готовит входные файлы для разбора категорий: каталог (JSON) по группе + текст спецификации по группе.
# Запуск: python docs/scenarios/_tools/mk_work.py
import io, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = os.path.join(ROOT, ".tmp", "scen_work")
os.makedirs(OUT, exist_ok=True)

cat = json.load(io.open(os.path.join(ROOT, "rebuild", "scenario-lab", "SCENARIO_LAB_CATALOG.json"), encoding="utf-8"))
spec = io.open(os.path.join(ROOT, "rebuild", "scenario-lab", "SCENARIO_LAB_SPEC.md"), encoding="utf-8").read().splitlines()

# границы разделов спецификации: "### NN. Название ..." до следующего "### "
bounds = {}
for i, ln in enumerate(spec):
    m = re.match(r"^### (\d\d)\. ", ln)
    if m:
        gid = m.group(1)
        j = i + 1
        while j < len(spec) and not re.match(r"^### \d\d\. ", spec[j]) and not re.match(r"^## \d", spec[j]):
            j += 1
        bounds[gid] = (i, j)

for g in cat["groups"]:
    gid = g["id"]
    items = [s for s in cat["scenarios"] if s["group"] == gid]
    a, b = bounds.get(gid, (0, 0))
    chunk = "\n".join(spec[a:b])
    md = ["# Категория %s — %s" % (gid, g["title"]), "",
          "Механики группы (ID): " + ", ".join(g["mechanics"]), "",
          "Ориентиры источников: " + g.get("reference_sections", ""), "",
          "Семейств в каталоге: %d" % len(items), "",
          "## Записи каталога (JSON, дословно)", "", "```json",
          json.dumps(items, ensure_ascii=False, indent=1), "```", "",
          "## Текст спецификации по этой категории (дословно)", "", chunk, ""]
    io.open(os.path.join(OUT, "%s_input.md" % gid), "w", encoding="utf-8", newline="\n").write("\n".join(md))
    print(gid, len(items), "семейств, вход:", "%.0f КБ" % (len("\n".join(md)) / 1024))
