# CHANGES

## 29.11 — интеграция патча sim-cs2-exec-fix.zip (ChatGPT) поверх дерева Qwen/Codex
Бэкап всего дерева: .tmp/backup-20261129/tree; diff до: .tmp/backup-20261129/working.diff.

Скопированы из патча (хэш = base): engine/nades/{decide,exec-sync,plan,throw}.js,
engine/debug/{lab-rec,lab-chapters}.js, engine/bot/brain-t.js, view/lab.js, view/lab-events.js;
добавлены tools/lab/exec_coordination_unit_test.js, rebuild/scenario-lab-rework/CHATGPT_EXEC_PATCH.md.

Слиты вручную (hunk'и патча + z-правка дерева сохранена):
- engine/nades/lineups.js: lineupCloseExecGroup; exuSmokeCovered для T-exec; боевой фильтр
  кандидатов (engage/retreat/_sawEnemy) в cand/candO/qb/solo; solo/qb через spotOf + luL/luId/
  notBefore в очереди; блок отложения небоевой now-гранаты ради критичного смока;
  nadePrependQueued при перезаписи задачи. z: LS/SS/QS from.z сохранены в задачах и очередях.
- engine/nades/throw-checks.js: bkey в nadeTask (только T.exec.*); nadeQueueNext хранит
  notBefore и пересчёт срока; nadeExecWait (единое условие колла по ТЕКУЩЕМУ execTick);
  боевой guard exec-задач в updateNadeTask1; exuIsExec/exuSmokeCovered в «дым уже стоит»;
  «бросок отсюда» только у своей точки для exec. z: runEnd/разбег с высотой сохранён.

## 29.11 — реестры (согласование с проверками сборки, не отключение проверок)
- rebuild/field_ownership_collisions.json: 2 записи exuScan→exuRegisterTask; +2 teamNadePlan z
  (mid[mi].z, it.z — локальные объекты want).
- rebuild/state_classes.json: b:exuThrown удалён (поля нет в коде), b:from размечен «не поле бота».
- rebuild/truth_known.json: +3 «свои» (exec-sync:exuBackup ×2, decide:nadeBrains:nadeTask).

## 29.11 — тесты под подтверждённую новую семантику патча
- tools/node/lab_chapters_test.js переписан: контакт = заметка «контакт во время подготовки»,
  не закрытие главы; раскидка = только подтверждённый бросок purpose=exec до execute;
  защитный бросок не открывает util; проверка непрерывности таймлайна (B5). 10/10.
- tools/node/lineup_z_test.js B: контраст «без z не долетит» после патча не воспроизводится
  (seed 355236 ложится, исполнитель на этаже про) → проверка «нет фантомного прицела». 8/8.

## Сборки
- mirage-radar.html пересобран (mkpub) 29.11 23:43, 17.8 МБ; dist/sim.html собран для браузерной
  приёмки. Никаких коммитов (post-commit L1 запрещён).
