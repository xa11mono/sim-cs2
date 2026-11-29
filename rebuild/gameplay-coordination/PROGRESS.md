# PROGRESS

## 29.11 сессия Qwen-1
- [x] Фиксация состояния дерева (git status, ветка, база). Проверено: 35 M + 20 ?? файлов.
- [x] Резервная копия: .tmp/backup-20261129/tree + working.diff + status.txt.
- [x] Патч sim-cs2-exec-fix.zip найден (C:\Users\Mono\Downloads), распакован,
      хеши сверены с manifest: НЕ интегрирован (см. PLAN.md).
- [x] Прочитаны: AGENTS.md, JOURNAL §2, scenario-lab-rework/HANDOFF.md,
      README_RU + CHATGPT_EXEC_PATCH + unit-test-results патча.
- [ ] Интеграция патча (идёт).

## 29.11 сессия Qwen-1 (продолжение)
- [x] Патч exec-fix интегрирован: 9 файлов копированием (совпадали с base), lineups.js и
      throw-checks.js слиты вручную — все hunk патча + сохранена z-логика дерева
      (carry from.z в task/очередь, buildWaypointPath с высотой, runEnd с z).
      exec_coordination_unit_test.js и CHATGPT_EXEC_PATCH.md добавлены.
- [x] Реестры согласованы: field_ownership_collisions.json (exuScan→exuRegisterTask ×2,
      +teamNadePlan z ×2), state_classes.json (b:exuThrown удалён, b:from=не поле бота),
      truth_known.json (+3 «свои»: exuBackup×2, nadeBrains:nadeTask).
- [x] gen_maps --check: зелёный (полей 107, в обход 0; истина: новых 0; карточки 0 расхожд.).
- [x] Тесты после слияния: exec_coordination 31/31; buy 18/18; retake 11/11; save 6/6;
      reload 12/12; triggers 19/19; rewind 7/7; pause 3/3; lineup_z 8/8 (B переосмыслен:
      после патча seed 355236 укладывается и без z — требовано «нет фантомного прицела»);
      lab_chapters переписан под новую семантику (контакт = заметка, не закрытие;
      раскидка = purpose=exec; нейтральные участки) — 10/10.
- Итог регрессии: **все целевые тесты зелёные** на слитом дереве.
- [ ] Сборка mirage-radar.html + проверка сервера 8077.
- [ ] Диагностика живого розыгрыша seed 355236; карта механик/конфликтов; правки первопричин.
