# Реестр дефектов производительности `sim-cs2` (Приоритет: P0)

Зафиксировано на чистой базе `DONE-009` (`72a63ff`) / Контрольная точка 0 (`576724d`).
Все перечисленные проблемы имеют приоритет **P0** и подлежат обязательной проверке после каждого блока и полному закрытию в **Блоке 7** (включая 10–15-минутные браузерные прогоны и проверку аппаратного 3D GPU).

| ID | Дефект | Ключевые метрики ДО (`DONE-009`) | Статус | Целевой блок |
|---|---|---|---|---|
| `PERF-P0-01` | Дорогие снимки `mkSnapshot()` и пиковый размер кадров Worker | Node Mirage `96.23 мс`, Ancient `120.09 мс`, доп. прогон `249.69 мс`; Worker `maxBytes` = `4.18 MB` (Mirage), `2.91 MB` (Ancient) | `OPEN` | Блок 7 |
| `PERF-P0-02` | Пиковые задержки `tBrain`/`ctBrain` и избыточные вызовы path/LOS | Mirage `max=161.456 мс`, `P99=17.245 мс`, `P99.9=31.783 мс` (`302` `buildWaypointPath` на `t=10942`); Ancient `max=137.584 мс`, `P99=26.732 мс`, `P99.9=69.342 мс` (`4.94M` `hasLOS`, `112.6k` `buildWaypointPath`) | `OPEN` | Блок 7 |
| `PERF-P0-03` | Залипания кодирования Worker и пропуски обновлений состояния | Worker `maxEncMs = 128.8 мс` (Mirage) / `191.3 мс` (Ancient); до `7` (Mirage) / `11` (Ancient) кадров без нового тика | `OPEN` | Блок 7 |
| `PERF-P0-04` | Провалы FPS в `main-2d` (без Worker) | Mirage `1% Low = 31.0 FPS` (`0.1% = 10`, `max = 100 мс`); Ancient `1% Low = 10.5 FPS` (`0.1% = 3`, `P99 = 50 мс`, `max = 333.3 мс`, `14` кадров `>50 мс`) | `OPEN` | Блок 7 |
| `PERF-P0-05` | Рост JS Heap в Node и `worker-diag` | Node Mirage `heapGrowth = +206.19 MB` (пик `583.25 MB`); Browser `worker-diag` `+36.93..+39.55 MB` за 20 с | `OPEN` | Блок 7 |

Связанные отчёты baseline:
- [PERF_BASELINE_DONE009.json](PERF_BASELINE_DONE009.json)
- [PERF_BROWSER_BASELINE_DONE009.json](PERF_BROWSER_BASELINE_DONE009.json)
- [PERF_CHECK_DECTRACE.json](PERF_CHECK_DECTRACE.json)
