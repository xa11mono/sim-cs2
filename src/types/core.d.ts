// (Р1.3, 25.11) Что модули .ts берут у остальной игры — только описание (сборке не нужно: esbuild связывает имена сам, mod_build.js).
// Каждое имя здесь обязано быть объявлено в игре на верхнем уровне (проверяет tools/rebuild/typecheck.js: имя есть в склейке src/game).
// Тип — по коду объявления (файл:строка рядом). Поля бота — только те, что читают / пишут файлы .ts; растёт по мере перевода модулей.

/** игрок (makeTeam, 070) — поля, которые трогает turn.ts */
interface Bot {
  id: BotId;
  alive: boolean;
  x: Px;
  y: Px;
  z?: GameUnits;
  curSpeed?: number;
  crouching?: boolean;
  walking?: boolean;
  path?: number[][];
  pathIdx?: number;
  weapon?: { key?: string };
  _boost?: { top?: boolean; lift?: number };
  _climb?: { jump?: boolean; to?: { x: Px; y: Px; z?: number } };
  /** взгляд, рад; undefined — после lookReset (530) до первого поворота. Не приведён к [−π, π] (У-6) — поэтому number, а не Angle:
   *  повороты прибавляются (`facing += d`), метка Angle потребовала бы приведения типа в каждой записи — это Р3 вместе с каналом */
  facing: number | undefined;
  /** взгляд на начало тика — для сглаживания рисования (620) */
  pfacing?: number;
  _faceWhy?: string;
  /** враг виден в этом тике (510:13, 41–42) и ближайший из видимых */
  _sawEnemy?: boolean;
  _nearestEnemyBot?: Bot | null;
  lookReason?: string | null;
  _lookLvl?: number;
  lookTarget?: LookPoint | null;
  /** вертикальный угол прицела, град (CS2: − вверх, + вниз) */
  _aimPitch?: number | null;
  _prevAimPitch?: number | null;
  _pitchVel?: number;
  _killHowT?: number | null;
  /** до какого тика стоит на броске гранаты (380:312) */
  throwUntil?: number;
  /** цель взгляда прошлого тика (275) */
  _lkW?: { x: Px; y: Px; w: number; t: number };
  /** рывок руки (275 handTurn) */
  _hand?: Hand | null;
  _aimFix?: boolean;
  _aimTrk?: boolean;
  /** взгляд во фризе (275 freezeLookTick) */
  _fz?: { round: number; until: number; target: number };
  /** разбор взгляда (LOOKDBG, 270 / 610) */
  _ld?: LookDebug;
  _ldArb?: unknown[] | null;
  _land?: unknown;
  _flashDodge?: { pt: LookPoint; angle: number; until: number } | null;
  heading?: number;
  _moveLookHint?: { a: number; t: number; step: number } | null;
  _throwFace?: { a: number; t: number; why: string } | null;
  _sl?: { pt?: LookPoint | null; reason?: string | null; lvl?: number | null } | null;
  _lastReplanT?: number;
}
interface HandSeg { t0: number; T: number; A: number; s?: number }
interface Hand { t0: number; T: number; segs: HandSeg[]; end: number; gap: number; f?: boolean }
interface LookDebug { tick: number; reason: string | null; raw: { x: number; y: number } | null; steps: unknown[]; final?: { x: number; y: number } | null; reasonFinal?: string | null; heldOld?: boolean }

/** квартили [q25, q50, q75] по корзине угла (MAP.turnmodel, tools/measure/motion/pro_turn_model.py) */
type Quartiles = readonly number[];
interface TurnModelBin { pk?: Quartiles; T?: Quartiles; ratio?: Quartiles; gap?: Quartiles; corr?: number }
interface TurnModelSub { pb?: number; bdeg?: Quartiles; bgap?: Quartiles; p?: number; at?: Quartiles; share?: Quartiles }
interface TurnModel {
  bins: number[];
  model: { [ctxBin: string]: TurnModelBin | undefined };
  sub?: { [ctxBin: string]: TurnModelSub | undefined };
  pitchMotion?: { moving?: readonly number[]; still?: readonly number[] };
  pitchTurns?: { moving?: readonly (readonly number[])[]; still?: readonly (readonly number[])[] };
}
/** набор карты (010:5, data/maps/<карта>/) — поля, которые читают файлы .ts */
interface MapPack {
  turnmodel?: TurnModel;
  navmesh: { areas: NavArea[]; ladders?: {id: number; below: number[]; above: number[]}[] };
}

/** Unbranded XY at the existing map/navigation calculation boundary. Units are radar px. */
type NavXY = {[Axis in keyof P2]: number};
type NavPoint = NavXY & {z?: number};
interface NavArea { id: number; z: number; points: NavPoint[]; conn: number[] }
type NavSegment = [NavXY, NavXY];
type WallSegment = [number, number, number, number];
interface NavPortal { mid: NavXY; seg: NavSegment; dz?: number }
interface NavEdge {
  to: NavArea["id"];
  mid: NavXY;
  z: number;
  left: NavXY;
  right: NavXY;
  drop?: number;
  gap?: unknown;
}
type NavGraph = Record<NavArea["id"], NavEdge[] | undefined>;
declare var NAVAREAS: MapPack["navmesh"]["areas"];
declare var NAV_BLOCKED: Record<NavArea["id"], boolean | undefined>;
declare function navFloorZ(a: Pick<NavArea, "points"> & Partial<Pick<NavArea, "z">>, x: number, y: number): number;
declare var DLOG: { dec?: { on: boolean }; decLook?: (b: Bot, phase: string, data: Record<string, unknown>) => void };
declare function segCrossesManualWalls(x1: number, y1: number, x2: number, y2: number): boolean;

declare var MAP: MapPack;                          // 010:5
declare var AIM_TURN_RATE: number;                 // 070:71
declare var bots: Bot[];                           // 070:74
declare var tick: Ticks;                           // 540:4
declare var TICK_HZ: number;                       // 540:2 — тиков в секунду
declare var roundNum: number;                      // 520:2
declare var BZ: { ids: unknown[] };                // 200:16 — зоны карты команды (только длина списка)
declare var LOOK_REPLAN: { [team: string]: boolean };   // 270:315 {CT, T}
declare var LOOK: { readonly planTicks: number };
declare var LOOK_LEVEL: { [level: string]: number };    // 270:468
declare var LOOKDBG: { on: boolean };              // 270:460
declare var AIM_LAG: number;                       // 490:12 — с
declare var PX_UNITS: number;
declare var VIS_EYE: { stand: number; crouch: number };
declare var VIS_BODY: { stand: readonly number[]; crouch: readonly number[] };
declare function visParts(vx: number, vy: number, vC: boolean | undefined, tx: number, ty: number, tC: boolean | undefined, bodyOk?: boolean, vz?: number, tz?: number, vLift?: number, tLift?: number): { head: boolean; body: boolean; side?: number };
declare function visFloorAt(x: number, y: number, z?: number): number;
declare function visBotZ(b: Bot): number;
declare function m3(): unknown;
declare function m3FloorAt(M: unknown, x: number, y: number, z?: number): number | null;
declare function navAt(x: number, y: number, z?: number | null): NavArea | null;
declare function hasLOS(x1: number, y1: number, x2: number, y2: number, z1?: number | null, z2?: number | null): boolean;
declare function lookPlan(team: string): void;                                     // 270:252
declare function lookWarmSlot(): void;
declare function lookArbiter(b: Bot): LookPoint | null;                            // 270 — прежний ответ «точка»
declare function lookArbiterR(b: Bot): LookAnswer;
/** ответ арбитра взгляда (270, Р3.2 взгляд ш.1): точка, уровень LOOK_LEVEL, причина, заявки (null — заявок не было: «враг виден») */
interface LookAnswer { pt: LookPoint | null; lvl: number; kind: string | null; C: unknown[] | null }
declare function lookApply(b: Bot, R: LookAnswer, deferTrace?: boolean): LookPoint | null;                // 270 — запись причины и уровня (одно место)
declare function lookCommit(b: Bot, rawR: LookAnswer | null, look: LookPoint | null, reason: string | null, lvl: number, heldOld?: boolean): void;
declare function lookClearLand(b: Bot): void;
declare function damageSetFlashDodge(b: Bot, awayAngle: number | null, untilTick: number): unknown;
declare function lookFilter(b: Bot, look: LookPoint | null, LD: LookDebug | null): { look: LookPoint | null; urgent: number; heldOld?: boolean };   // 270:690; urgent — lookUrgent (270:316): 0 / 1 / 2
declare function botPrevFace(b: Bot, a: number | undefined): number | undefined;                      // tick-step — хозяин pfacing (Р3.2, 27.11)
declare function _angOff(a: number, ref: number): number;                          // 260:187 — |разность углов|, приведённая
declare var NAV_STEP_Z: number;
declare var NAV_JUMP_UP: number;
declare function hashRand(seed: number): number;                                   // 060:112 — [0, 1)
