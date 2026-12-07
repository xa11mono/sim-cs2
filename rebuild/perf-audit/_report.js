// _report.js — собирает итоговый HTML-отчёт из JSON-результатов прогонов. node _report.js
'use strict';
const fs = require('fs');
const D = __dirname;
const rd = f => { try { return JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')); } catch (e) { return null; } };
const q = (a, p) => { if (!a || !a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * (b.length - 1)))]; };
const fmt = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('ru-RU');

// категории профиля
const CATS = {
  'Навигация': /zoneDijkstra|relax|buildWaypointPath|funnel|pathPts|pathLen|knownSegCost|pathQ|navAt|navFloor|Detour|recoverPhysicalRoute|makeHeap|dist2|zoneGraph/i,
  'Perception / LOS': /m3Cast|m3SegTri|m3SolidHit|visLine|visMarch|hasLOS|visFloorAt|visParts|m3Line|inFov|rayClip|sight/i,
  'Принятие решений': /look|teamBrains|brain|decide|fight|engage|^task|setPost|pickSpots|postViewPoint|eval1|duck|holdSpot|choose|plan|igl|tactics/i,
  'Физика игроков': /stepBot|tick-step|tick-jump|tick-keys|move|playerMove|physical|stepTick(?!$)/i,
  'Физика гранат': /nade|m3NadeTrace|m3TriPl|throw|flight|smoke|exu/i,
  'Снимки и события': /mkSnapshot|mkPack|mkAfterTicks|mkCheckpoint|simEv|dlog|journal|logEvent|snap/i,
  '3D Rendering': /d3|drawArrays|drawElements|texSubImage|bufferSubData|frame$|frameBody|obsFrame|obsOverlay|miniDraw|draw$|render/i,
  'Диагностика': /labRec|labFrame|why|counters|truth|prof/i,
  'Звук/HUD': /snd|voice|scoreboard|killfeed|playersUpdate|hud/i,
};
function catOf(k) { for (const c in CATS) if (CATS[c].test(k)) return c; return 'Прочее JS'; }
function shareByCat(selfTop) {
  const out = {};
  (selfTop || []).forEach(([k, pct]) => {
    if (/^\(idle\)|^\(program\)|^\(garbage/.test(k)) return;
    const c = catOf(k); out[c] = (out[c] || 0) + pct;
  });
  return out;
}

const runs = {
  b2d: rd('m_2d_headless.json'),
  gpu3d: rd('p_3dh_gpu.json') || rd('m_3d_gpu.json'),
  idle3d: rd('p_idle3d_gpu.json'),
  "3dp": rd('p_3dp_gpu.json'),
  ovl: rd('p_ovl_gpu.json'),
  worker: rd('p_w3d_gpu.json'),
  anc3d: rd('p_anc3d_gpu.json'),
  soak: rd('p_soak_gpu.json'),
  crowd: rd('p_crowd_gpu.json'),
  spam: rd('p_spam_gpu.json'),
  b8080m: rd('b8080_mirage_3d.json'),
  b8080a: rd('b8080_ancient_3d.json'),
  m2dgpu: rd('p_m2d_gpu.json'),
};
function summ(r) { return r && r.summary; }

// карточки
const s3 = summ(runs.gpu3d) || summ(runs.b8080m);
const tickAll = s3 ? s3.ticks : null;
const cards = `
<div class="grid4">
 <div class="card"><div class="h">Время игрового тика</div><div class="v">${fmt(tickAll && tickAll.p50)} · ${fmt(tickAll && tickAll.p95)} · ${fmt(tickAll && tickAll.p99)} · ${fmt(tickAll && tickAll.max)} <span class=u>мс</span></div><div class="s">p50 / p95 / p99 / max · 3D live GPU ${runs.gpu3d ? '(identical build :8791)' : '(8080 blackbox)'}</div></div>
 <div class="card"><div class="h">3D Frametime</div><div class="v">${fmt(s3 && s3.frames.p50)} · ${fmt(s3 && s3.frames.p95)} · ${fmt(s3 && s3.frames.p99)} <span class=u>мс</span></div><div class="s">p50/p95/p99; max ${fmt(s3 && s3.frames.max)}; CPU-часть кадра p50 ${fmt(s3 && s3.frameJS && s3.frameJS.p50)} мс; GPU util по nvidia-smi — см. разрез</div></div>
 <div class="card"><div class="h">Потребление памяти</div><div class="v">${fmt(s3 && s3.gc && s3.gc.ms)} <span class=u>мс GC</span></div><div class="s">JS heap ${heapRange(runs.soak || runs.gpu3d)}; VRAM — см. GPU-разрез; RAM процесса — Get-Process, см. таблицу</div></div>
 <div class="card"><div class="h">Скорость симуляции</div><div class="v">${fmt(tickAll && tickAll.rate)} <span class=u>тиков/с</span></div><div class="s">real-time factor = rate/64 = ${fmt(tickAll && tickAll.rate / 64)}× (3D live, GPU)</div></div>
</div>`;
function heapRange(r) { if (!r || !r.samples) return '—'; const h = r.samples.map(s => s.st && s.st.heap).filter(x => x != null); return h.length ? fmt(h[0]) + ' → ' + fmt(h[h.length - 1]) + ' МБ' : '—'; }

// распределение нагрузки
const shares = shareByCat(s3 && s3.selfTop);
const bars = Object.entries(shares).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="row"><div class="lbl">${c}</div><div class="bar"><i style="width:${Math.min(100, v)}%"></i></div><div class="num">${fmt(v)}%</div></div>`).join('\n');

// матрица стресс-тестов
const MROWS = [
  ['Обычный раунд (3D live)', 'b8080m', 'b8080a'],
  ['Стандартный раунд (identical build)', 'gpu3d', 'anc3d'],
  ['Скопление игроков (artificial)', 'crowd', null],
  ['Массовая раскидка (artificial)', 'spam', null],
  ['Комбинированная: 3D+overlays', 'ovl', null],
  ['Worker-режим (3D, sim в Worker)', 'worker', null],
  ['Длительная симуляция (soak 150с, 3 матча)', 'soak', null],
  ['3D + эффекты, качество High', 'gpu3d', null],
  ['2D без 3D', 'm2dgpu', null],
  ['Idle 3D (без симуляции)', 'idle3d', null],
];
function cell(key) { const s = summ(runs[key]); if (!s) return '<td class="no">Не измерено</td>'; const f = s.frames, t = s.ticks;
  return `<td>${fmt(f.p50)} / ${fmt(f.p95)} / ${fmt(f.p99)} <span class=u>мс</span><br><span class=s>кадров&gt;33.3: ${f.over['33.3']}, &gt;100: ${f.over['100']}; тик p99 ${fmt(t.p99)}, max ${fmt(t.max)}; GC ${s.gc.n}/${fmt(s.gc.ms)}мс; LT ${s.longTasks.n}</span></td>`; }
const matrix = MROWS.map(([n, a, b]) => `<tr><td>${n}</td>${cell(a)}${b ? cell(b) : (runs[b] ? cell(b) : '<td class="no">Не измерено</td>')}</tr>`).join('\n');

// тяжёлые кадры
function worstFrames(r) {
  if (!r || !r.summary) return '';
  const fr = (r.frTail || []);
  return '';
}

// архитектурные проблемы — счётчики из аудитов
const arch = `
<div class="grid4">
 <div class="card"><div class="h">Избыточная сложность</div><div class="v">К-5 lookPlan по таймеру; 160 сфер/дым; m3NadeTrace 822/тик</div><div class="s">См. PERFORMANCE_HOTSPOTS.md §2</div></div>
 <div class="card"><div class="h">Недостаточный анализ</div><div class="v">FP-камера без коллизий (3 механизма «однотонного экрана»)</div><div class="s">FP_OBSERVER_DEFECT.md; скан: SMOKEIN10/MATEFRONT10 в бою</div></div>
 <div class="card"><div class="h">Устаревшие механики</div><div class="v">Bake-цепочка nadeguess разорвана; r7/TS дубли; 9 фантомных BAL-ручек</div><div class="s">MECHANICS_REGISTRY (аудит механик) G3/B4/C6</div></div>
 <div class="card"><div class="h">Лишние вычисления</div><div class="v">m3Cast 14–17% повторов в тике; pointInPoly 8.7k/тик; тик 961 = 118 мс (первый live-тик)</div><div class="s">R6 castrep + этот аудит (slowTicks)</div></div>
</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>SIM-CS2 Performance Lab — аудит v649</title>
<style>
body{background:#0e1116;color:#e6ebf2;font:14px/1.5 system-ui,monospace;margin:24px}
h1{font-size:20px}h2{font-size:16px;margin-top:34px;border-bottom:1px solid #2a3442;padding-bottom:6px}
.grid4{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.card{background:#161c24;border:1px solid #263141;border-radius:10px;padding:12px 14px}
.card .h{color:#9fb3cc;font-size:12px}.card .v{font-size:20px;margin:6px 0}.card .s{color:#718096;font-size:11px}
.u{font-size:11px;color:#718096}
.row{display:flex;align-items:center;gap:10px;margin:6px 0}
.lbl{width:190px;font-size:13px}.bar{flex:1;background:#1b2330;border-radius:4px;height:12px}.bar i{display:block;height:12px;background:#4f8cc9;border-radius:4px}
.num{width:52px;text-align:right;font-size:12px}
table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #263141;padding:6px 8px;vertical-align:top}th{background:#161c24;text-align:left}
td .s{color:#718096;font-size:11px}.no{color:#5a6a80}
.note{color:#9fb3cc;font-size:12px}
svg rect.b{fill:#4f8cc9}svg rect.w{fill:#c95f4f}
</style></head><body>
<h1>SIM-CS2 · Performance Lab — фактические измерения <span class="u">(v649, ${new Date().toISOString().slice(0, 10)}, машина владельца: 7800X3D / RTX 3070 / 16GB; Chromium headed, WebGL2)</span></h1>
${cards}
<h2>Распределение вычислительной нагрузки (self-time CDP-профиля, 3D live)</h2>
${bars}
<div class="note">Доли — от JS-времени без (idle)/(program)/GC; GPU-часть — по nvidia-smi и frametime: см. таблицу.</div>
<h2>Матрица стресс-тестов</h2>
<table><tr><th>Сценарий</th><th>Mirage</th><th>Ancient</th></tr>${matrix}</table>
<h2>Архитектурные проблемы</h2>
${arch}
<h2>Frametime-разрез (3D live GPU, прогон ${runs.gpu3d ? 'identical build' : '8080'})</h2>
${ftChart(runs.gpu3d || runs.b8080m)}
<h2>Источники и границы</h2>
<div class="note">Все числа — прогоны харнесса rebuild/perf-audit/_pf.js (rAF-дельты, обёртка stepTick, CDP Profiler/Performance, nvidia-smi 1 Гц). Файлы: ${Object.keys(runs).filter(k => runs[k]).join(', ')}. Blackbox 8080 не instrumentируется (__ev вырезан сборкой) — только внешние зонды. Инструментальные страницы: NADEGUESS_BAKING=1 + runtime-инъекция подбора (Mirage 312 ключей). Искусственные стрессы (crowd/spam) помечены — вне боевого набора ограничений.</div>
<script>
</script></body></html>`;
function ftChart(r) {
  if (!r) return '<div class=note>нет данных</div>';
  const dts = (r.dts || (r.summary && null)) || [];
  const arr = r.dts ? r.dts : null;
  const data = arr || [];
  if (!data.length) return '<div class="note">данные dts лежат в JSON-файле прогона; график пуст без него</div>';
  const W = 1160, H = 160, mx = Math.min(200, Math.max.apply(null, data));
  const bars = data.map((v, i) => `<rect class="${v > 33.3 ? 'w' : 'b'}" x="${(i * W / data.length).toFixed(1)}" y="${(H - Math.min(H, v / mx * H)).toFixed(1)}" width="${(Math.max(1, W / data.length - 1)).toFixed(1)}" height="${Math.min(H, v / mx * H).toFixed(1)}"/>`).join('');
  return `<svg width="${W}" height="${H}" style="background:#131923;border-radius:8px">${bars}</svg><div class="note">кадры &gt;33.3 мс — красным; шкала 0–${mx} мс; n=${data.length}</div>`;
}
fs.writeFileSync(D + '/report.html', html);
console.log('report.html запислен,', html.length, 'байт');
