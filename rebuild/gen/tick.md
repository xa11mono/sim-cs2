# Порядок тика (генерируется: `tools/rebuild/gen_maps.js`)

Что вызывает `stepTick` по порядку исходника (функции игры; отступ — внутри условия / обхода ботов).
Это порядок вызовов в коде, а не замер: что срабатывает в тике — по условиям. Слои фазы 2 (знания → намерения → согласование → исполнители → физика) — в «Устройстве».

- `zoneDangerSync` (vision)
- `clockTick` (tick)
- `simTimeSet` (round)
    - `resetRound` (round) — если simTime - roundEndTime >= ROUND_RESTART_DELAY_SEC
    - `matchBegin` (round) — если simTime - roundEndTime >= 7
  - `freezeLookTick` (turn) — если roundState === "freeze"
  - `nadePrecalcTick` (throw) — если roundState === "freeze"
  - `spotExposureWarmTick` (sites-spots) — если roundState === "freeze"
  - `planWarmTick` (tactics) — если roundState === "freeze"
    - `roundSetState` (round) — если simTime >= roundStartTime
    - `freezeFxReset` (round) — если simTime >= roundStartTime
    - `logEvent` (journal) — если simTime >= roundStartTime
  - `sbTick` (modes) — если SANDBOX.on
  - `dvTick` (modes) — если DEMOV.on
  - `weaponPickupTick` (items) — если postRun
  - `itemPickupTick` (items) — если postRun
  - `nadesTick` (damage) — если !postRun
  - `bombBeepTick` (journal) — если !postRun
  - `engSee` (engagements) — если !postRun
  - `ecoKnowSeeTick` (economy) — если !postRun
  - `teamInfoTick` (intel) — если !postRun
  - `posTick` (position) — если !postRun
  - `knowTick` (events) — если !postRun
  - `teamTick` (voice) — если !postRun
  - `beliefTick` (belief) — если !postRun
  - `lkpTick` (intel) — если !postRun
  - `teamBrains` (contact) — если !postRun
    - `dlogAfterTeamBrains` (trace) — если typeof dlogAfterTeamBrains === "function"
  - `nadeBrains` (decide) — если !postRun
  - `updateNadeTasks` (throw-checks) — если !postRun
    - `tClearCalls` (lurker) — если roundState === "live" && tick % 16 === 0
  - `stepBot` (tick-step) — в обходе (forEach и т.п.)
  - `moveSoundEmit` (tick) — цикл
- `resolveEngagements` (engagements)
- `smokeSpamTick` (smoke-react)
- `wallbangTick` (smoke-react)
- `infoFallbackTick` (roles)
- `smokeHeTick` (smoke-react)
- `checkRoundEnd` (round)
- `probTick` (problem-watch)
