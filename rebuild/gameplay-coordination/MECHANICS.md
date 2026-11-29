# MECHANICS — карта владельцев и каналов (по коду; пополняется)

Цепочка (Mirage A exec): chooseTactic (engine/team/tactics.js) → teamNadePlan (engine/nades/plan.js:
роли/moment'ы закупки npOwner/nadeReserve) → закуп (economy) → tBrain (engine/bot/brain-t.js) →
фазы tPhaseSet (engine/bot/brain-t-phases.js): setup → execute; execTick/preExecWalk/preExecNow/_forcedExec →
маршруты startRoute/routeTick (группы тактики) → lineupTick (engine/nades/lineups.js: исполнитель,
nadeTask/notBefore/очереди luL/luId) → exuScan/exuRegisterTask (engine/nades/exec-sync.js: EXU
planned/assigned/flying/forming/ready/failed, exuCritical/exuSmokeCovered/exuGate) →
runupTick (engine/nades/throw-checks.js: nadeExecWait, разбег) → throw.js (физика, nadeSolve, z) →
боевые каналы (fight.js / fight-state.js / assist.js / contact: TASK_LEVEL, setPost, lookArbiter) →
знание (intel.js / KNOW / voiceFeed / teamKnow; engine/team/*) → показ (view/, engine/debug/lab-rec.js).

## Хозяева (проверено кодом/реестрами)
- фаза плана T: tPhaseSet (teamTac.T.phase; полный список писателей собирает subagent E)
- позиция/задача: setPost + TASK_LEVEL + taskProp (TASK_PROP, engine/bot/*); nadeTask — очередь decide/throw-checks
- EXU: exec-sync.js; лайнапы: lineups.js; план закупки гранат: plan.js (teamNadePlan)
- 107 полей бота — owners.json, один писатель (проверка gen_maps --check)

## Наблюдённая фактическая последовательность (seed 355236, после патча)
0.0 EXU#1/#2 planned (хозяева T1/T2, crit=true) → 1с маршруты к T Ramp → 4–8с стеj группы →
9.5 assigned (lineup задачи с notBefore=execTick−4с, плановый execTick=37с!) → 10с T0 (entry)
видит CT1 и вступает в дуэль В ОДИНОЧКУ (10.7с урон) → 11.9 #1 flying (T1 бросил E Stairs) →
12.8–14.4 T2 видит CT (E Stairs/Cross), удерживает contact:swing, свой смок Cross не брошен →
16.5 #1 forming→ready, #2 ready БЕЗ flying; execute (_forcedExec=1, execTick перенесён ~13.5с) →
16.8–17.4 FF: T1 4× попадает T2 (общая линия огня) → 18.3–18.4 CT4 убивает T2 и T1 →
18.5 IGL recall-войс («отходим, перегруппируемся») → фаза ОБРАТНО setup при strict=true →
19.8 T0 убивает CT4 → 22.2 CT1 убивает T0; к ~23с T вчетвером минус...

## execTick=37с при setupEnd тактики 62
Замечено: тактический execTick=37с при выходе A — очень поздно (демки: смоки выхода A на
Mirage ложатся к 20–30с). Источник числа — проверить (tactics.json setupEnd/execTiming).
