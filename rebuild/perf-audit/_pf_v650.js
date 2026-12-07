// _pf_v650.js — расширенный профайлер v649 vs v650 (FPS, 1%/0.1% Low, микрофризы, GPU/VRAM, плавность/интерполяция, 3D-проверка).
'use strict';
const fs = require('fs'), path = require('path'), url = require('url'), cp = require('child_process');
const A = {};
process.argv.slice(2).forEach((x, i, arr) => {
  if (x.startsWith('--')) A[x.slice(2)] = arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true;
});
const DATA_ROOT = A.dataroot ? String(A.dataroot) : 'C:/Projects/sim-cs2-v647a';
const { chromium } = require('playwright');
const PAGE = A.url ? String(A.url) : (String(A.page).startsWith('http') ? String(A.page) : url.pathToFileURL(path.resolve(String(A.page))).href);
const SECS = +(A.secs || 35), MODE = A.mode || 'live3dh', MATCH = +(A.match || 3), OUT = path.resolve(String(A.out));
const BB = !!A.blackbox;
const VIEW = String(A.view || '1600x900').split('x').map(Number);

function ngFor(p) {
  const m = /page-(\w+)/.exec(p);
  if (!m) return null;
  const f = DATA_ROOT + '/data/maps/' + m[1] + '/nadeguess.json';
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

const setup = (ng) => `
(function(){
  ${ng ? `try{ var NG=${JSON.stringify(ng)}; MAP.nadeguess=NG; for(var k in NG.g){ nadeGuessStore(k,NG.g[k]); } }catch(e){}` : ''}
  if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false};
  var P=window.__P={fr:[],cur:null,ft:[],tk:[],slow:[],gc:[],lt:[],smooth:[],t0:performance.now()};
  window.__wrap=function(f,n){ return function(){ var t0=performance.now(); try{ return f.apply(this,arguments); } finally{ var d=performance.now()-t0; if(P.cur){ P.cur[n]=(P.cur[n]||0)+d; } } }; };
  ["stepTick","mkAfterTicks","mkCheckpoint","obsFrame","draw","obsOverlay","miniDraw","playersUpdate","scoreboardUpdate","renderEcon","renderVoice","renderFeed","sndFireTick","d3Frame","d3Draw2D","d3BuildShadow","rpFrame","tsFrame","showSync","wkPageFrame","rpRecord","labFrame"].forEach(function(n){ try{ if(eval("typeof "+n+"==='function'")) eval(n+" = __wrap("+n+", '"+n+"')"); }catch(e){} });
  var __st=stepTick;
  stepTick=function(){
    var t0=performance.now(), rn=roundNum, rs=roundState;
    var r=__st.apply(this,arguments);
    var d=performance.now()-t0;
    if(P.tk.length<80000) P.tk.push([tick,+d.toFixed(2),rs,rn,(typeof teamTac!=='undefined'&&teamTac.T&&teamTac.T.phase)||'-']);
    if(d>25&&P.slow.length<120) P.slow.push([+d.toFixed(1),tick,rn,rs]);
    return r;
  };
  var __of=frame;
  frame=function(ts){
    var t0=performance.now(); P.cur={};
    try{ return __of(ts); }
    finally{
      P.cur.total=performance.now()-t0; P.cur.ts=ts; P.cur.tick=tick;
      P.fr.push(P.cur); P.cur=null;
      if(P.smooth.length<6000){
        var b0=null;
        if(typeof D3!=='undefined'&&D3.fpId) b0=bots.find(function(x){return x.id===D3.fpId;});
        if(!b0&&typeof bots!=='undefined') b0=bots.find(function(x){return x.alive;});
        var e=(typeof D3!=='undefined'&&D3.eye)?D3.eye:null;
        P.smooth.push([
          tick,
          typeof accumulator!=='undefined'?+accumulator.toFixed(2):0,
          b0?+(b0.px||b0.x).toFixed(3):0,
          b0?+(b0.py||b0.y).toFixed(3):0,
          e?+e[0].toFixed(3):0,
          e?+e[2].toFixed(3):0
        ]);
      }
    }
  };
  (function(){ requestAnimationFrame(function f(ts){ P.ft.push(ts); requestAnimationFrame(f); }); })();
  try{ new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ P.gc.push([Math.round(e.startTime),+e.duration.toFixed(1),e.kind]); }); }).observe({entryTypes:['gc']}); }catch(e){}
  try{ new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ P.lt.push([Math.round(e.startTime),Math.round(e.duration)]); }); }).observe({entryTypes:['longtask']}); }catch(e){}
  return 'ok';
})()`;

const modeSetup = (m) => {
  if (/3d/.test(m)) {
    const q = m === 'live3dh' || m === 'overlays3d' || m === 'fp3d' ? 'high' : m === 'live3dp' ? 'performance' : 'balanced';
    const fp = m === 'fp3d' ? "try{localStorage.setItem('sim-3d-cam','fp'); var fb=document.getElementById('v3Fp'); if(fb&&typeof D3!=='undefined'&&D3.cam!=='fp') fb.click();}catch(e){}" : '';
    const xr = m === 'live3dx' ? "try{localStorage.setItem('sim-3d-xray','1');}catch(e){}" : '';
    return `(function(){ try{localStorage.setItem('sim-3d-qual','${q}');}catch(e){} ${xr} var b=document.getElementById('btn3d'); if(b&&typeof D3!=='undefined'&&!D3.on) b.click(); ${fp} return '3d:'+(typeof D3!=='undefined'?D3.on:'no D3'); })()`;
  }
  return "'2d'";
};

const overlays = `(function(){ ["chkTracers","chkCalls","chkSound","chkPaths","chkLos"].forEach(function(id){ var e=document.getElementById(id); if(e&&!e.checked) e.click(); }); return 'ov'; })()`;
const q = (a, p) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * (b.length - 1)))]; };
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

function fpsStats(dts) {
  if (!dts.length) return {};
  const valid = dts.filter(x => x > 0.1);
  const avgFt = mean(valid);
  const desc = valid.slice().sort((a, b) => b - a);
  const n1 = Math.max(1, Math.floor(desc.length * 0.01));
  const n01 = Math.max(1, Math.floor(desc.length * 0.001));
  const low1Ft = mean(desc.slice(0, n1));
  const low01Ft = mean(desc.slice(0, n01));
  const st = thr => {
    const f = valid.filter(x => x > thr);
    return { count: f.length, ms: Math.round(f.reduce((s, x) => s + x, 0)) };
  };
  return {
    n: valid.length,
    avgFps: +(1000 / avgFt).toFixed(1),
    low1Fps: +(1000 / low1Ft).toFixed(1),
    low01Fps: +(1000 / low01Ft).toFixed(1),
    p50: q(valid, .5),
    p95: q(valid, .95),
    p99: q(valid, .99),
    p999: q(valid, .999),
    max: Math.max(...valid),
    over: {
      '16.67': valid.filter(x => x > 16.67).length,
      '25': valid.filter(x => x > 25).length,
      '33.3': valid.filter(x => x > 33.3).length,
      '50': valid.filter(x => x > 50).length,
      '100': valid.filter(x => x > 100).length
    },
    hitches: { over16_7: st(16.67), over25: st(25), over33_3: st(33.3), over50: st(50) }
  };
}

function smoothStats(sm) {
  if (!sm || sm.length < 3) return null;
  let sameTickFrames = 0, jumpTickFrames = 0;
  const botSteps = [], camSteps = [];
  for (let i = 1; i < sm.length; i++) {
    const dtick = sm[i][0] - sm[i - 1][0];
    if (dtick === 0) sameTickFrames++;
    if (dtick > 1) jumpTickFrames++;
    const bd = Math.hypot(sm[i][2] - sm[i - 1][2], sm[i][3] - sm[i - 1][3]);
    const cd = Math.hypot(sm[i][4] - sm[i - 1][4], sm[i][5] - sm[i - 1][5]);
    if (bd < 50) botSteps.push(bd);
    if (cd < 200) camSteps.push(cd);
  }
  return {
    frames: sm.length,
    sameTickPct: +(sameTickFrames * 100 / (sm.length - 1)).toFixed(1),
    jumpTickFrames,
    botStepP50: q(botSteps, .5) != null ? +q(botSteps, .5).toFixed(3) : null,
    botStepP99: q(botSteps, .99) != null ? +q(botSteps, .99).toFixed(3) : null,
    botStepMax: botSteps.length ? +Math.max(...botSteps).toFixed(3) : null,
    camStepP99: q(camSteps, .99) != null ? +q(camSteps, .99).toFixed(2) : null,
    camStepMax: camSteps.length ? +Math.max(...camSteps).toFixed(2) : null
  };
}

(async () => {
  const br = await chromium.launch({ headless: !A.headed, channel: A.headed ? String(A.channel || 'msedge') : undefined });
  const pg = await br.newPage({ viewport: { width: VIEW[0], height: VIEW[1] } });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  pg.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text().slice(0, 180)); });
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Performance.enable').catch(() => {});
  await pg.goto(PAGE); await pg.waitForTimeout(2500);

  if (BB) {
    await pg.evaluate(() => { window.__BB = { ft: [], gc: [], lt: [], t0: performance.now() }; (function () { requestAnimationFrame(function f(ts) { window.__BB.ft.push(ts); requestAnimationFrame(f); }); })(); try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__BB.gc.push([Math.round(e.startTime), +e.duration.toFixed(1), e.kind]); }); }).observe({ entryTypes: ['gc'] }); } catch (e) {} try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__BB.lt.push([Math.round(e.startTime), Math.round(e.duration)]); }); }).observe({ entryTypes: ['longtask'] }); } catch (e) {} });
    await pg.evaluate((mm) => { var el = document.getElementById('inpMatchNum'); if (el) el.value = String(mm); }, MATCH);
    await pg.evaluate(() => { var w = document.getElementById('chkWarm'); if (w) w.checked = false; var b = document.getElementById('btnFreshMatch'); if (b) b.click(); });
    await pg.waitForTimeout(3000);
    await pg.evaluate(() => { var b = document.getElementById('btn3d'); if (b) b.click(); });
    await pg.waitForTimeout(5000);
  } else {
    var ng = (A.ng === 'off' || MODE === 'worker3d') ? null : ngFor(PAGE);
    await pg.evaluate(s => __ev(s), setup(ng));
    await pg.evaluate(s => __ev(s), (MODE === 'idle3d' || MODE === 'idle2d') ? `freshMatch(${MATCH}); paused=true; 'idle'` : (MODE === 'worker3d' ? `(function(){ if(typeof WK!=='undefined'&&WK.w){ WK.on=true; WK.stay=''; WK.fresh=false; WK.w.postMessage({cmd:'match', n:${MATCH}}); paused=false; return 'wk_match'; } freshMatch(${MATCH}); paused=false; return 'live'; })()` : `freshMatch(${MATCH}); paused=false; 'live'`));
    await pg.evaluate(s => __ev(s), modeSetup(MODE));
    if (MODE === 'overlays3d') await pg.evaluate(s => __ev(s), overlays);
    if (A.pre) await pg.evaluate(s => __ev(s), A.pre);
    if (/3d/.test(MODE)) {
      for (let i = 0; i < 30; i++) {
        const okg = await pg.evaluate(() => __ev(`(typeof D3!=='undefined')&&D3.visualState==='ready'&&(D3.stats?D3.stats.drawCalls>0:false)`));
        if (okg) break;
        await pg.waitForTimeout(1000);
      }
      // Пересбрасываем счётчики после завершения стартовой загрузки 3D если не измеряем 1st load
      if (!A.keepInit) {
        await pg.evaluate(() => __ev(`window.__P.ft=[]; window.__P.fr=[]; window.__P.tk=[]; window.__P.slow=[]; window.__P.lt=[]; window.__P.smooth=[]; window.__P.t0=performance.now(); if(typeof WK_STAT!=='undefined') WK_STAT={n:0,bytes:0,maxBytes:0,enc:0,dec:0,apply:0,maxMs:0,long:0};`));
      }
    }
    if (A.livepre) await pg.evaluate(s => __ev(s), String(A.livepre).startsWith('@') ? fs.readFileSync(String(A.livepre).slice(1), 'utf8') : A.livepre);
  }

  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  const gpuFile = OUT.replace(/\.json$/, '.gpu.csv');
  let gw = null;
  try {
    const gpu = cp.spawn('nvidia-smi', ['--query-gpu=timestamp,utilization.gpu,utilization.memory,memory.used', '--format=csv,noheader', '-l', '1'], { windowsHide: true });
    gw = fs.createWriteStream(gpuFile); gpu.stdout.pipe(gw); gpu.on('error', () => {}); pg.__gpu = gpu;
  } catch (e) {}

  const samples = [];
  for (let s = 0; s < SECS; s++) {
    await pg.waitForTimeout(1000);
    const m = await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }));
    const met = {}; m.metrics.forEach(x => met[x.name] = Math.round(x.value * 1000) / 1000);
    const st = BB
      ? await pg.evaluate(() => { var el = document.getElementById('matchTick'); var mm = el && /матч (\d+) · тик (\d+)/.exec(el.textContent || ''); return JSON.stringify({ tick: mm ? +mm[2] : -1, rn: mm ? +mm[1] : -1 }); }).catch(() => null)
      : await pg.evaluate(() => __ev(`(function(){ var d=(typeof D3!=='undefined')?D3.stats:null; var w=(typeof WK_STAT!=='undefined')?WK_STAT:null; return JSON.stringify({tick:tick,rs:roundState,rn:roundNum,ph:(typeof teamTac!=='undefined'&&teamTac.T)?teamTac.T.phase:'-',paused:paused,smokes:smokes.length,fires:fires.length,air:nadesInAir.length,d3on:(typeof D3!=='undefined')?D3.on:false,vs:(typeof D3!=='undefined')?D3.visualState:null,cam:(typeof D3!=='undefined')?D3.cam:null,mode:(typeof D3!=='undefined')?D3.mode:null,noTags:(typeof D3!=='undefined')?D3.noTags:false,d3:d?{dc:d.drawCalls,tr:d.trisDrawn,ch:d.chunksVisible+"/"+d.chunksTotal,shMs:Math.round(d.shadowMs),loadMs:d.loadMs||null}:null,wk:w?{n:w.n,bytes:w.bytes,mb:w.maxBytes,enc:Math.round(w.enc),dec:Math.round(w.dec),ap:Math.round(w.apply),max:Math.round(w.maxMs),long:w.long}:null,heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576*10)/10:null}); })()`)).catch(() => null);
    samples.push({ s, st: st ? JSON.parse(st) : null, cdp: { ScriptDuration: met.ScriptDuration, LayoutDuration: met.LayoutDuration, RecalcStyleDuration: met.RecalcStyleDuration, TaskDuration: met.TaskDuration, JSHeapUsedSize: met.JSHeapUsedSize, Nodes: met.Nodes } });
  }

  const { profile } = await cdp.send('Profiler.stop');
  if (pg.__gpu) pg.__gpu.kill(); if (gw) gw.end();

  const pf = BB
    ? await pg.evaluate(() => { var B = window.__BB, dts = []; for (var i = 1; i < B.ft.length; i++) dts.push(Math.round((B.ft[i] - B.ft[i - 1]) * 10) / 10); return JSON.stringify({ dts: dts, tk: [], slow: [], gc: B.gc, lt: B.lt, fr: [], smooth: [], span: Math.round(performance.now() - B.t0) }); })
    : await pg.evaluate(() => __ev(`(function(){ var P=window.__P; var ft=P.ft,dts=[]; for(var i=1;i<ft.length;i++) dts.push(Math.round((ft[i]-ft[i-1])*10)/10); return JSON.stringify({dts:dts,tk:P.tk,slow:P.slow,gc:P.gc,lt:P.lt,fr:P.fr,smooth:P.smooth,span:Math.round(performance.now()-P.t0)}); })()`));
  const P = JSON.parse(pf);

  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  profile.nodes.forEach(n => (n.children || []).forEach(c => parent.set(c, n.id)));
  const self = {}, incl = {}; let tot = 0;
  profile.samples.forEach((id, i) => {
    const d = profile.timeDeltas[i] || 0; tot += d; const n = byId.get(id);
    const k = (n.callFrame.functionName || '(anon)') + ':' + n.callFrame.lineNumber;
    self[k] = (self[k] || 0) + d;
    const seen = new Set();
    for (let x = id; x != null; x = parent.get(x)) {
      const nn = byId.get(x); const kk = (nn.callFrame.functionName || '(anon)') + ':' + nn.callFrame.lineNumber;
      if (!seen.has(kk)) { incl[kk] = (incl[kk] || 0) + d; seen.add(kk); }
    }
  });
  const f100 = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, +(100 * v / Math.max(1, tot)).toFixed(1)]);

  const tkms = P.tk.map(x => x[1]);
  const frTot = P.fr.map(f => f.total);
  const frBreakdown = {};
  if (P.fr.length) {
    ['d3Frame', 'd3Draw2D', 'draw', 'playersUpdate', 'scoreboardUpdate', 'obsFrame', 'miniDraw', 'wkPageFrame', 'stepTick', 'd3BuildShadow'].forEach(fn => {
      const arr = P.fr.map(f => f[fn] || 0).filter(x => x > 0);
      if (arr.length) frBreakdown[fn] = { calls: arr.length, p50: +q(arr, .5).toFixed(2), p95: +q(arr, .95).toFixed(2), max: +Math.max(...arr).toFixed(2) };
    });
  }

  let gpuStat = null;
  try {
    const lines = fs.readFileSync(gpuFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    const g = lines.map(l => +l.split(', ')[1].replace('%', ''));
    const mem = lines.map(l => parseInt(l.split(', ')[3], 10));
    if (g.length) gpuStat = { avg: Math.round(mean(g)), max: Math.max(...g), vramMinMB: Math.min(...mem), vramMaxMB: Math.max(...mem) };
  } catch (e) {}

  const d3ValidSamples = samples.filter(s => s.st && s.st.d3on && s.st.vs === 'ready' && s.st.d3 && s.st.d3.dc > 0);
  const lastSample = samples[samples.length - 1] && samples[samples.length - 1].st;
  const heaps = samples.map(s => s.st && s.st.heap).filter(x => x != null);

  const summary = {
    page: path.basename(PAGE), mode: MODE, match: MATCH, secs: SECS, headless: !A.headed,
    frames: fpsStats(P.dts),
    frameJS: { n: frTot.length, p50: q(frTot, .5), p95: q(frTot, .95), p99: q(frTot, .99), max: frTot.length ? Math.max(...frTot) : null },
    frameBreakdown: frBreakdown,
    ticks: { n: P.tk.length, p50: q(tkms, .5), p95: q(tkms, .95), p99: q(tkms, .99), max: tkms.length ? Math.max(...tkms) : null, over25: tkms.filter(x => x > 25).length, over50: tkms.filter(x => x > 50).length, rate: P.tk.length ? +(P.tk.length / (P.span / 1000)).toFixed(1) : 0 },
    smooth: smoothStats(P.smooth),
    gpu: gpuStat,
    d3Check: {
      totalSamples: samples.length,
      confirmed3DSamples: d3ValidSamples.length,
      lastState: lastSample ? { on: lastSample.d3on, vs: lastSample.vs, cam: lastSample.cam, mode: lastSample.mode, noTags: lastSample.noTags, d3: lastSample.d3 } : null
    },
    wk: lastSample && lastSample.wk ? lastSample.wk : null,
    heapMB: heaps.length ? { first: heaps[0], last: heaps[heaps.length - 1], min: Math.min(...heaps), max: Math.max(...heaps) } : null,
    gc: { n: P.gc.length, ms: Math.round(P.gc.reduce((a, x) => a + x[1], 0)) },
    longTasks: { n: P.lt.length, ms: P.lt.reduce((a, x) => a + x[1], 0) },
    profileTotMs: Math.round(tot / 1000),
    selfTop: f100(self),
    inclTop: f100(incl),
    errs: errs.slice(0, 8),
  };

  fs.writeFileSync(OUT, JSON.stringify({
    summary, samples, slowTicks: P.slow,
    dts: P.dts.filter((x, i) => i % Math.max(1, Math.floor(P.dts.length / 1500)) === 0),
    tk: P.tk.length > 8000 ? P.tk.filter(x => x[1] > 20).slice(0, 400) : P.tk
  }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  await br.close();
  process.exit(0);
})().catch(e => { console.error('PF650_FAIL', e); process.exit(1); });
