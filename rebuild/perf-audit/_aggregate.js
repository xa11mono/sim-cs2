// _aggregate.js — PERFORMANCE_METRICS.json из результатов прогонов + сводка для матрицы
'use strict';
const fs = require('fs');
const D = __dirname;
const files = fs.readdirSync(D).filter(f => (/^p_|^b8080|^m_/.test(f)) && f.endsWith('.json') && f !== 'PERFORMANCE_METRICS.json');
const out = { meta: { rev: 'v649 (CHANGELOG 06.12; дерево не менялось 07.12)', date: new Date().toISOString(), machine: 'Ryzen 7 7800X3D / 16GB / RTX 3070 / Win10; Chromium(Edge 144)/headless-shell, WebGL2', harness: 'rebuild/perf-audit/_pf.js (rAF-дельты, stepTick-обёртка, CDP Profiler 250мкс, nvidia-smi 1Гц)', notes: ['часть прогонов цепочки-2 с меткой 3d была фактически 2D (дефект R-1) — заменены цепочкой-3', 'GC PerformanceObserver в Edge не эмитит — GC по CDP self', 'rAF в окне без vsync-капа: p50 5мс = 200fps; на 60Гц мониторе владельца p50=16.7'] }, runs: {} };
function gpu(f) { try { const a = fs.readFileSync(D + '/' + f, 'utf8').trim().split(/\r?\n/).map(l => +l.split(', ')[1].replace('%', '')); return { avg: Math.round(a.reduce((x, y) => x + y, 0) / a.length), max: Math.max.apply(null, a) }; } catch (e) { return null; } }
for (const f of files) {
  let j; try { j = JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')); } catch (e) { continue; }
  const s = j.summary; if (!s) continue;
  const g = gpu(f.replace(/\.json$/, '.gpu.csv'));
  const sm = j.samples || [];
  const heaps = sm.map(x => x.st && x.st.heap).filter(x => x != null);
  const d3s = sm.map(x => x.st && x.st.d3).filter(x => x && x.dc > 0);
  const wks = sm.map(x => x.st && x.st.wk).filter(Boolean);
  out.runs[f.replace(/\.json$/, '')] = {
    mode: s.mode, page: s.page, headless: s.headless, secs: s.secs,
    frames: s.frames, frameJS: s.frameJS, ticks: s.ticks, gc: s.gc, longTasks: s.longTasks,
    gpuUtil: g,
    heapMB: heaps.length ? { first: heaps[0], last: heaps[heaps.length - 1], min: Math.min(...heaps), max: Math.max(...heaps) } : null,
    d3: d3s.length ? { drawCalls: d3s[d3s.length - 1].dc, tris: d3s[d3s.length - 1].tr, chunks: d3s[d3s.length - 1].ch, shadowMs: d3s[d3s.length - 1].shMs, confirmedFrames: d3s.length } : null,
    wk: wks.length ? wks[wks.length - 1] : null,
    selfTop: (s.selfTop || []).slice(0, 12), errs: s.errs,
    slowTicks: (j.slowTicks || []).filter(x => x[0] > 50).slice(0, 12),
  };
}
fs.writeFileSync(D + '/PERFORMANCE_METRICS.json', JSON.stringify(out, null, 1));
// матрица
const rows = [];
for (const k in out.runs) { const r = out.runs[k]; rows.push([k, r.mode + (r.headless ? ' hl' : ' gpu'), r.frames.p50, r.frames.p95, r.frames.p99, r.frames.p999, r.frames.max, r.frames.over['33.3'] + '/' + r.frames.over['100'], r.ticks.p50, r.ticks.p99, r.ticks.max, r.ticks.rate, r.d3 ? 'dc' + r.d3.drawCalls : '2D', r.gpuUtil ? r.gpuUtil.avg + '%' : '-', r.heapMB ? r.heapMB.min + '→' + r.heapMB.max : '-']); }
console.log('run;режим;ft50;ft95;ft99;ft999;ftmax;>33/>100;тик50;тик99;тикmax;тик/с;3D;GPU;heap');
rows.forEach(r => console.log(r.join(';')));
console.log('PERFORMANCE_METRICS.json:', fs.statSync(D + '/PERFORMANCE_METRICS.json').size, 'байт');
