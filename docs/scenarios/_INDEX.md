# Оглавление библиотеки сценариев

Каталог владельца: **117 семейств в 15 категориях** (`rebuild/scenario-lab/SCENARIO_LAB_CATALOG.json`, база
`cd7d56f`). Разобраны все 117: у каждого семейства есть карточка с 16 обязательными полями по `_SCHEMA.md`.

## Категории

| № | категория | файл | семейств | описано | статус |
|---|---|---|---|---|---|
| 01 | Размен и поддержка | [01_razmen_i_podderzhka.md](01_razmen_i_podderzhka.md) | 6 | 6 | готово |
| 02 | Навигация и движение | [02_navigatsiya_i_dvizhenie.md](02_navigatsiya_i_dvizhenie.md) | 9 | 9 | готово |
| 03 | Взгляд и реакция | [03_vzglyad_i_reaktsiya.md](03_vzglyad_i_reaktsiya.md) | 7 | 7 | готово |
| 04 | Перестрелки и выживание | [04_perestrelki_i_vyzhivanie.md](04_perestrelki_i_vyzhivanie.md) | 9 | 9 | готово |
| 05 | Физика гранат | [05_fizika_granat.md](05_fizika_granat.md) | 7 | 7 | готово |
| 06 | Тактическое применение гранат | [06_takticheskoe_primenenie_granat.md](06_takticheskoe_primenenie_granat.md) | 9 | 9 | готово |
| 07 | Восприятие и знания | [07_vospriyatie_i_znaniya.md](07_vospriyatie_i_znaniya.md) | 9 | 9 | готово |
| 08 | Командная тактика T | [08_komandnaya_taktika_t.md](08_komandnaya_taktika_t.md) | 9 | 9 | готово |
| 09 | Командная тактика CT | [09_komandnaya_taktika_ct.md](09_komandnaya_taktika_ct.md) | 8 | 8 | готово |
| 10 | Постплант | [10_postplant.md](10_postplant.md) | 6 | 6 | готово |
| 11 | Ретейк | [11_reteyk.md](11_reteyk.md) | 7 | 7 | готово |
| 12 | Сейв и охота | [12_seyv_i_ohota.md](12_seyv_i_ohota.md) | 6 | 6 | готово |
| 13 | Бомба | [13_bomba.md](13_bomba.md) | 7 | 7 | готово |
| 14 | Экономика и оружие | [14_ekonomika_i_oruzhie.md](14_ekonomika_i_oruzhie.md) | 8 | 8 | готово |
| 15 | Клатчи, нестандарт и регрессии | [15_klatchi_i_regressii.md](15_klatchi_i_regressii.md) | 10 | 10 | готово |
| | **итого** | | **117** | **117** | |

## Как читать

- `README.md` — контракт библиотеки, жёсткие правила, порядок работы по категории.
- `_SCHEMA.md` — шаблон карточки и правила заполнения полей.
- `_MECHANICS.md` — 106 механик M00–M146: файл, функции, хозяин, статус, старые проверки.
- `_MECHANICS_DEPS.md` — кто от кого зависит и кто кого перебивает.
- `_RESEARCH.md` — 48 исследований (R-NN), без которых нельзя поставить число.
- `_SOURCES.md` — где взято каждое число в карточках.

## Переиспользуемые сценарии и отметки

| id | карта | отметка | о чём | где |
|---|---|---|---|---|
| `mir_jump360` | mirage | `m1794418376570` (11.11, матч 3, раунд 12, CT0) | «крутился 360 во время прыжка» | `rebuild/scenarios.json`, снимок `tools/marks/snaps/mir_m1794418376570_v559_m3.5s.json.gz` |
| `mir_stuck_window` | mirage | `m1794418230042` (11.11, матч 3, раунд 11, CT1/CT3) | «застряли у Window, не могут прыгнуть по очереди» | `rebuild/scenarios.json`, снимок `tools/marks/snaps/mir_m1794418230042_pre.json.gz` |

Старые проверки, которые карточки переиспользуют как есть (не переписывать):

| проверка | где | статус | в каких карточках |
|---|---|---|---|
| `fov_second_enemy_behind` | `tools/measure/audit/scenarios.js` | ok | SL-07-02, SL-03-04 |
| `reaction_first_contact` | там же | FAIL (не разбиралось) | SL-04-01, SL-07-01 |
| `save_over_lineup` | там же | FAIL | SL-11-01, SL-11-07, SL-12-01 |
| `scenarios2 *_target` | `tools/tests/` | FAIL | SL-04-06, SL-12-03, SL-15-01 |
| `nade_physics_test.js`, `runup_test.js` | `tools/tests/` | проходят | SL-05-01…07 |
| `fingerprint.sh` | `tools/measure/` | инструмент | SL-15-07, SL-15-08 |

Отметки владельца в этой копии: `tools/marks/inbox*/marks.json` пусты (2 байта), снимков — 2 (таблица выше).
Остальные лежат в браузере владельца и тянутся `tools/marks/mark_pull.py`, `tools/marks/replay_owner.js` — для
библиотеки это источник ситуаций, а не файлы.

## Состав каталога по статусу

| статус | смысл | сколько |
|---|---|---|
| `E1` | поведение видно в коде, числа из кода/демок | 117 |
| `нужен снимок` | автоматическая проверка без снимка/отметки невозможна | ~40 карточек (в поле «Авто») |
| `только визуально` | проверка глазами на видео/раскадровке | ~30 карточек |

Все карточки — `DESIGN_ONLY`: сценарии **не реализованы** в игровом ядре (по требованию каталога), боты не
менялись.
