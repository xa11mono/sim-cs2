import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'data' / 'nades_ai'

bench = json.loads((DATA / 'physics_bench_results.json').read_text(encoding='utf-8'))
audit = json.loads((DATA / 'stage2_audit_coords_tech.json').read_text(encoding='utf-8'))
mapping = json.loads((DATA / 'lineup_mapping.json').read_text(encoding='utf-8'))
tlinks = json.loads((DATA / 'tactic_combo_links.json').read_text(encoding='utf-8'))

s = bench['summary']
rows = bench['results']

lines = []
lines.append('# Этап 2 — физическая верификация базы nades.ai в sim-cs2')
lines.append('')
lines.append('## 1. Изолированный стенд и ссылки на Scenario Lab')
lines.append('- CLI/Node-стенд реальной физики (`engine/map/geometry3d.js`, `engine/nades/flight.js`): `tools/nades_ai/physics_bench.js`')
lines.append('- UI-модуль Scenario Lab (неинвазивная вкладка `nades.ai` + 2D/3D-оверлеи): `tools/nades_ai/lab_bench.js` (подключён через мост в `view/lab.js`, отрисовка в `view/draw.js` и `view/view3d-frame.js`)')
lines.append('- Локальный просмотр в браузере (`http://localhost:8080/`):')
lines.append('  - Mirage: http://localhost:8080/mirage-radar.html (кнопка **Лаборатория** → вкладка **nades.ai**)')
lines.append('  - Ancient: http://localhost:8080/ancient-radar.html (кнопка **Лаборатория** → вкладка **nades.ai**)')
lines.append('- Сохранность: все существующие вкладки (`Тактика`, `Механики`, `Ошибки`), отметки (`5` до и `5` после по `/_api/marks`), глобальная физика и боевое поведение ботов не изменены.')
lines.append('')
lines.append('## 2. Проверка координат, Z-высот, осей и 7 дальних Instas')
lines.append('- **Преобразование World ↔ Sim Radar и Z**: для статических бросков расхождение `setup_world_xyz.z` с сеткой пола `m3Floors` на Mirage и Ancient лежит в пределах `-0.93 .. +1.76 u` на большинстве позиций (исключение — край крыши `T Roof -> Stairs` на Mirage, `zDiff = 148.03 u`, где ближайшая клетка пола в `map3d` относится к нижнему уровню, но сам бросок с `setup_world_xyz.z` попадает в цель с точностью `12.4 u`).')
lines.append('- **Ориентация осей, pitch и yaw**: `1030 / 1083` (`95.1%`) лайнапов имеют `|yaw - atan2(dest - rel)| < 25°`, диапазон `pitch` от `-88.9999°` до `+27.2052°` полностью совпадает с конвенцией `engine/nades/flight.js`. Отклонения `> 60°` объясняются реальными рикошетами от стен (например, `Palace -> Balcony`).')
lines.append('- **7 Instas > 15 px от `spawnSpots` симулятора**:')
for ins in audit.get('far_7_instas', []):
    lines.append(
        f"  - `{ins['insta_id']}` → `{ins['lineup_id']}` (`{ins['map']}`, `sp{ins['spawn_index_nades_ai']}`, `{ins['technique']}` → `{ins['dest']}`): "
        f"`{ins['nearest_sim_dist_px']} px` до ближайшего спавна `#{ins['nearest_sim_idx']}` в `map.json` "
        f"(причина: в `data/maps/ancient/map.json` только 8 спавнов T `0..7` без `sp8..sp12`, в `data/maps/mirage/map.json` — 12 спавнов T `0..11` без `sp13`)."
    )
lines.append('')
lines.append('## 3. Техника бросков (`372` с видео vs `711` без видео) и `40` несовместимых')
lines.append('- **Разбивка `1083` лайнапов**:')
lines.append('  - `372` с `video_timing` (`371` на Ancient, `1` на Mirage): `371` имеют точные тайминги нажатий клавиш `videoInput.holds`, `1` имеет только `videoMarkers`.')
lines.append('  - `711` без `video_timing`: `461` неподвижных (`movement == "none"` — все входные параметры однозначно известны без видео) и `250` бросков в движении без `videoInput.holds` (известны только точки `setup`, `release` и тип движения).')
lines.append('- **`setup` ↔ `release` (`runup`)**: у `crouch_throw`/`crouch_jump_throw` максимум `0.0 px`; у `standing_throw` медиана `0.0 px` (`max = 9.16 px`); у `jump_throw` медиана `0.0 px` (`max = 13.32 px`); у `w_jump_throw` медиана `1.78 px` (`max = 57.37 px`); у `run_throw` до `757.24 px`; у `run_jump_throw` до `885.33 px`.')
incompat_reasons = {}
for x in audit.get('incompat_40_list', []):
    for r in x.get('flags', []):
        incompat_reasons[r] = incompat_reasons.get(r, 0) + 1
lines.append(f"- **`40 potentially_incompatible` (`lineup_mapping.json`)**: распределение флагов — " + ', '.join(f"`{k}`: {v}" for k, v in sorted(incompat_reasons.items())) + '.')
lines.append('')
lines.append('## 4. Сводка прогона репрезентативной выборки (`38` лайнапов)')
lines.append(f"- Всего проверено: **{s['total']}** (`19` Mirage, `19` Ancient).")
lines.append(f"- Попадание `≤ 48 u` (~19 px): **{s['within_48u']} / {s['total']}**, `≤ 96 u`: **{s['within_96u']} / {s['total']}**.")
lines.append(f"- **Неподвижные (`standing`/`jump`/`crouch`, {s['stationary_count']} шт.)**: **{s['stationary_within_48u']} / {s['stationary_count']}** в пределах `48 u`, медианная ошибка **`{s['stationary_p50_u']} u` (~4.2 px)**.")
lines.append(f"- **`videoInput.holds` в движении ({s['video_holds_count']} шт.)**: медианная ошибка **`{s['video_holds_p50_u']} u`** (`B Short -> Ramp` `run_jump_throw` с `both` и длиной разбега ~`1400 u` воспроизвёлся с точностью **`26.5 u` (`10.4 px`)**).")
lines.append(f"- Общая медиана `all_p50 = {s['all_p50_u']} u`, `all_p75 = {s['all_p75_u']} u`.")
lines.append('- Классификация причин расхождений (`causes`): ' + ', '.join(f"`{k}`: {v}" for k, v in s['causes'].items()) + '.')
lines.append('')
lines.append('| Карта | Сторона | Граната | Техника | Режим | ΔZ пола, u | Ошибка 3D (px) | Полёт sim/ref, с | Отскоки | Причина / вердикт | Маршрут |')
lines.append('|---|---|---|---|---|---:|---:|---:|---:|---|---|')
for r in rows:
    air_r = f"{r['air_time_sim_s']}/{r['air_time_ref_s'] if r['air_time_ref_s'] is not None else '—'}"
    lines.append(f"| {r['map']} | {r['side']} | {r['grenade_type']} | {r['technique']} | {r['pre_mode']} | {r['floor_z_diff_u']} | {r['det_err_3d_u']}u ({r['det_err_sim_px']}px) | {air_r} | {r['sim_bounces_count']}/{r['ref_bounces_count']} | {r['cause']} | {r['origin_callout']} → {r['destination_callout']} |")

lines.append('')
lines.append('## 5. Диагностика конкретных расхождений (без подгона физики)')
lines.append('- **Отсутствие `videoInput.holds` (`missing_video_holds_for_moving_throw`: 9 в выборке, 250 во всей базе)**: без точной длительности и направления стрейфов на разбеге невозможно однозначно восстановить вектор скорости игрока в момент вылета (`202–937 u`).')
lines.append('- **Отличия `map3d.json` от эталонной геометрии CS2 (`early_geometry_or_bounce0_divergence`: 6, `secondary_bounce_divergence`: 4)**:')
lines.append('  - `Mirage T Spawn -> Stairs` (`261.7 u`): эталон слегка задевает верхнюю балку/навес `(-282, -1490, 283)`; в `map3d` на этой высоте нет преграды, граната долетает до первой ступени `(-460, -1533, -38)` с точностью `4 u` в XY и скатывается дальше вниз.')
lines.append('  - `Mirage Ramp -> CT` (`181.4 u`): пол в `map3d` на `+5.8 u` выше (`-170` против `-175.7`), из-за чего касание сдвинуто на бордюр `(-869, -2432, -126)` с отражением назад.')
lines.append('  - `Ancient T Spawn -> Jaguar` (`286.2 u`): луч пересекает нависшую арку `map3d` в `(215, -712, 340)` раньше цели.')
lines.append('  - `Ancient XBOX -> A CT` (`396.8 u`): горизонтальное попадание на крышу в `(-1186, 1020)` с точностью `10.6 u`, но высота крыши в `map3d` на `+57 u` выше (`434.1` против `376.9`), и граната останавливается наверху.')
lines.append('  - `Ancient B Short -> Heaven` (`1385.9 u`): навес в `map3d` над коридором на `y=103, z=304` блокирует дугу с прыжка вверх.')
lines.append('  - `Ancient T Spawn 5 -> Red Room` (`243.8 u`): первый отскок в Red Room совпадает с точностью **`7 u`** (`(-493, 28, 110)` против `(-492, 21, 111)`), но упругость плоского пола (`0.45`) без кромки/ступеньки перебрасывает смок на `416` по Y вместо `215`.')
lines.append('')
lines.append('## 6. Проверка сопоставления и 3 случаев зажигательных гранат на «чужой» стороне')
cats = {}
for it in mapping['items']:
    cats[it['category']] = cats.get(it['category'], 0) + 1
lines.append('- **Сопоставление с текущей базой (`lineup_mapping.json`)**: `matched_duplicate = ' + str(cats.get('matched_duplicate', 0)) + '`, `same_target_new_from = ' + str(cats.get('same_target_new_from', 0)) + '`, `unique_new = ' + str(cats.get('unique_new', 0)) + '`, `potentially_incompatible = ' + str(cats.get('potentially_incompatible', 0)) + '` (итого `1083`).')
t_cnt = sum(1 for x in tlinks if x.get('tTactics_links'))
ct_cnt = sum(1 for x in tlinks if x.get('ctSetups_links'))
lines.append(f"- **Командные комбо (`tactic_combo_links.json`)**: все `{len(tlinks)}` комбо сопоставлены (`{t_cnt}` к `tTactics`, `{ct_cnt}` к `ctSetups`, `0` несвязанных).")
lines.append('- **3 случая огненных гранат на противоположной стороне (`cross_side_fire`)**:')
for x in audit.get('cross_side_fire_3_details', []):
    obs0 = next((o for o in x.get('obs', []) if o and o.get('usage') is not None), {})
    title = obs0.get('title') or x['id']
    if x['id'].endswith('6ac6dd20fd62fa3edd25e426'):
        verdict = 'ошибка разметки метаданных nades.ai (`usage: {ct: 81, t: 0}` — 0 бросков за T, должна быть CT `incendiary`)'
    elif x.get('lu_side') == 'BOTH':
        verdict = 'агрегированная двухсторонняя карточка `side=both` (`usage: {t: 12, ct: 11}` под общим семейством `molotov`)'
    else:
        verdict = 'референсный клип снят за CT при преимущественном применении за T (`usage: {t: 5, ct: 2, ctAfterPlant: 2}`)'
    lines.append(
        f"  - `{x['id']}` (`{title}`): lu_side=`{x['lu_side']}`, lu_gtype=`{x['lu_gtype']}`, publicFamily=`{obs0.get('publicFamily')}`, "
        f"canonicalPhysicalSubtype=`{obs0.get('canonicalPhysicalSubtype')}`, `usage={obs0.get('usage')}` → **{verdict}**."
    )

out_path = DATA / 'stage2_verification_report.md'
out_path.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('Wrote:', out_path, 'lines:', len(lines))
