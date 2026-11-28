# Извлекает индекс механик Mxx из MECHANICS_INVENTORY.md в одну таблицу.
# Зачем: карточки сценариев ссылаются на механики (M05, M47 …) и должны знать файл:функцию и владельца,
# а не пересказывать инвентарь. Запуск: python docs/scenarios/_tools/mk_index.py
import io, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
SRC = os.path.join(ROOT, "rebuild", "scenario-lab", "_MECHANICS_INVENTORY_raw.md")
OUT = os.path.join(ROOT, "docs", "scenarios", "_MECHANICS.md")

text = io.open(SRC, encoding="utf-8").read()
blocks = re.split(r"\n### (M\d+)\. ", text)
rows = []
for i in range(1, len(blocks), 2):
    mid, body = blocks[i], blocks[i + 1]

    def field(name):
        m = re.search(r"\n- \*\*" + name + r":\*\* (.+)", body)
        return m.group(1).strip() if m else ""

    name = body.split("\n")[0].strip()
    where = field("Где")
    owner = field("Владелец состояния")
    tests = field("Тесты")
    status = field("Статус")
    dep = field("Зависят от её результата \\(по данным\\)")
    inn = field("Влияют на неё \\(по данным\\)")
    rows.append(dict(id=mid, name=name, where=where, owner=owner, tests=tests, status=status, dep=dep, inn=inn))

rows.sort(key=lambda r: r["id"])
lines = ["# Индекс механик Mxx (из `MECHANICS_INVENTORY.md`, коммит аудита 334860d, база каталога cd7d56f)", "",
         "Сжатая выжимка инвентаря: ID → название → где в коде → владелец → статус → тесты. Нужна карточкам",
         "сценариев, чтобы ставить `связанные механики` и `источники чисел` без пересказа инвентаря.",
         "**Проверять перед реализацией:** инвентарь снят 24.11 (v586), каталог — с базы `cd7d56f` (v638a); в текущей",
         "ветке номера строк и часть имён могли сдвинуться. Сверка — `grep -n` по имени функции в `src/game/`.",
         "", "| ID | механика | где (файл: функции) | владелец | статус | тесты |", "|---|---|---|---|---|---|"]
for r in rows:
    esc = lambda s: s.replace("|", "/").replace("\n", " ")
    lines.append("| {id} | {name} | {where} | {owner} | {status} | {tests} |".format(**{k: esc(v) for k, v in r.items()}))
lines += ["", "## Зависимости (кто от кого зависит по данным инвентаря)", "",
          "Полные списки — в `_MECHANICS_DEPS.md`; здесь только счёт, чтобы видеть хабы.", "",
          "| ID | зависит от её результата | влияет на неё |", "|---|---|---|"]
for r in rows:
    lines.append("| {0} | {1} | {2} |".format(r["id"], len([x for x in r["dep"].split(",") if x.strip()]), len([x for x in r["inn"].split(",") if x.strip()])))

io.open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")

deps = ["# Зависимости механик (сырые строки инвентаря)", "",
        "Для поиска связанных механик: `M05` → кого затрагивает и кто её затрагивает. Значения — ID из инвентаря.", "", "| ID | зависит от её результата (по данным) | влияет на неё (по данным) |", "|---|---|---|"]
for r in rows:
    deps.append("| {0} | {1} | {2} |".format(r["id"], r["dep"].replace("|", "/"), r["inn"].replace("|", "/")))
io.open(os.path.join(ROOT, "docs", "scenarios", "_MECHANICS_DEPS.md"), "w", encoding="utf-8", newline="\n").write("\n".join(deps) + "\n")
json.dump(rows, io.open(os.path.join(ROOT, "docs", "scenarios", "_mechanics.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("M-механик:", len(rows), "| файлы: _MECHANICS.md, _MECHANICS_DEPS.md, _mechanics.json")
