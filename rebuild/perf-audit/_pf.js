// _pf.js — профайлер страницы sim-cs2 (аудит производительности, 07.12).
// node _pf.js --page <html> --out <json> [--secs 30] [--mode live2d|live3d|live3dh|live3dp|live3dx|idle3d|overlays3d|worker3d] [--match 3] [--headed] [--pre <js>] [--view 1600x900]
// Метод обёрток — как tools/measure/frame_prof.js (М146): имена через eval, ядро не оборачиваем (доли ядра — из CDP-профиля).
'use strict';
const fs = require('fs'), path = require('path'), url = require('url'), cp = require('child_process');
const A = {}; process.argv.slice(2).forEach((x, i, arr) => { if (x.startsWith('--')) A[x.slice(2)] = arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true; });
const ROOT = 'C:/Projects/sim-cs2-v647a';
const { chromium } = require('playwright');
const PAGE = A.url ? String(A.url) : (String(A.page).startsWith('http') ? String(A.page) : url.pathToFileURL(path.resolve(String(A.page))).href);
const SECS = +(A.secs || 30), MODE = A.mode || 'live2d', MATCH = +(A.match || 3), OUT = path.resolve(String(A.out));
const BB = !!A.blackbox;
const VIEW = String(A.view || '1600x900').split('x').map(Number);
function ngFor(p) { const m = /page-(\w+)\.html/.exec(p); if (!m) return null; const f = ROOT + '/data/maps/' + m[1] + '/nadeguess.json'; return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; }
const setup = (ng) => `
(function(){
  ${ng ? `try{ var NG=${JSON.stringify(ng)}; MAP.nadeguess=NG; for(var k in NG.g){ nadeGuessStore(k,NG.g[k]); } }catch(e){}` : ''}
  if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false};
  var P=window.__P={fr:[],cur:null,ft:[],tk:[],slow:[],gc:[],lt:[],t0:performance.now()};
  window.__wrap=function(f,n){ return function(){ var t0=performance.now(); try{ return f.apply(this,arguments); } finally{ var d=performance.now()-t0; if(P.cur){ P.cur[n]=(P.cur[n]||0)+d; } } }; };
  ["stepTick","mkAfterTicks","mkCheckpoint","obsFrame","draw","obsOverlay","miniDraw","playersUpdate","scoreboardUpdate","renderEcon","renderVoice","renderFeed","sndFireTick","d3Frame","d3Draw2D","d3BuildShadow","rpFrame","tsFrame","showSync","wkPageFrame","rpRecord","labFrame"].forEach(function(n){ try{ if(eval("typeof "+n+"==='function'")) eval(n+" = __wrap("+n+", '"+n+"')"); }catch(e){} });
  var __st=stepTick; stepTick=function(){ var t0=performance.now(), rn=roundNum, rs=roundState; var r=__st.apply(this,arguments); var d=performance.now()-t0; if(P.tk.length<80000) P.tk.push([tick,+d.toFixed(2),rs,rn,(typeof teamTac!=='undefined'&&teamTac.T&&teamTac.T.phase)||'-']); if(d>40&&P.slow.length<80)P.slow.push([Math.round(d),tick,rn,rs]); return r; };
  var __of=frame; frame=function(ts){ var t0=performance.now(); P.cur={}; try{ return __of(ts); } finally{ P.cur.total=performance.now()-t0; P.cur.ts=ts; P.cur.tick=tick; P.fr.push(P.cur); P.cur=null; } };
  (function(){ requestAnimationFrame(function f(ts){ P.ft.push(ts); requestAnimationFrame(f); }); })();
  try{ new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ P.gc.push([Math.round(e.startTime),+e.duration.toFixed(1),e.kind]); }); }).observe({entryTypes:['gc']}); }catch(e){}
  try{ new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ P.lt.push([Math.round(e.startTime),Math.round(e.duration)]); }); }).observe({entryTypes:['longtask']}); }catch(e){}
  return 'ok';
})()`;
const modeSetup = (m) => {
  if (/3d/.test(m)) {
    const q = m === 'live3dh' ? 'high' : m === 'live3dp' ? 'performance' : 'balanced';
    return `(function(){ try{localStorage.setItem('sim-3d-qual','${q}');}catch(e){} ${m === 'live3dx' ? "try{localStorage.setItem('sim-3d-xray','1');}catch(e){}" : ''} var b=document.getElementById('btn3d'); if(b&&typeof D3!=='undefined'&&!D3.on) b.click(); return '3d:'+(typeof D3!=='undefined'?D3.on:'no D3'); })()`;
  }
  return "'2d'";
};
const overlays = `(function(){ ["chkTracers","chkCalls","chkSound","chkPaths","chkLos"].forEach(function(id){ var e=document.getElementById(id); if(e&&!e.checked) e.click(); }); return 'ov'; })()`;
const q = (a, p) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * (b.length - 1)))]; };
(async () => {
  const br = await chromium.launch({ headless: !A.headed, channel: A.headed ? String(A.channel || 'msedge') : undefined });
  const pg = await br.newPage({ viewport: { width: VIEW[0], height: VIEW[1] } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Performance.enable').catch(() => {});
  await pg.goto(PAGE); await pg.waitForTimeout(2500);
  const BB = !!A.blackbox;
  if (BB) {
    await pg.evaluate(() => { window.__BB = { ft: [], gc: [], lt: [], t0: performance.now() }; (function () { requestAnimationFrame(function f(ts) { window.__BB.ft.push(ts); requestAnimationFrame(f); }); })(); try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__BB.gc.push([Math.round(e.startTime), +e.duration.toFixed(1), e.kind]); }); }).observe({ entryTypes: ['gc'] }); } catch (e) {} try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__BB.lt.push([Math.round(e.startTime), Math.round(e.duration)]); }); }).observe({ entryTypes: ['longtask'] }); } catch (e) {} });
    const q3 = String(A.url || '').indexOf('ancient') >= 0 ? 'ancient' : 'mirage';
    await pg.evaluate((mm) => { var el = document.getElementById('inpMatchNum'); if (el) { el.value = String(mm); } }, MATCH);
    await pg.evaluate(() => { var w = document.getElementById('chkWarm'); if (w) w.checked = false; var b = document.getElementById('btnFreshMatch'); if (b) b.click(); });
    await pg.waitForTimeout(4000);
    await pg.evaluate(() => { var b = document.getElementById('btn3d'); if (b) b.click(); });
    await pg.waitForTimeout(6000); // мир 25–100 МБ грузится
    console.log('bb: match started, 3d clicked');
  } else {
  var ng = A.ng === 'off' ? null : ngFor(PAGE);
  console.log('setup:', await pg.evaluate(s => __ev(s), setup(ng)), '| ng:', ng ? Object.keys(ng.g || {}).length : 0);
  console.log('live:', await pg.evaluate(s => __ev(s), MODE === 'idle3d' || MODE === 'idle2d' ? `freshMatch(${MATCH}); paused=true; 'idle'` : `freshMatch(${MATCH}); paused=false; 'live'`));
  // порядок как у владельца: матч запущен, потом включаем 3D (mkMatchClean на старте матча сбрасывает D3 — FP_OBSERVER_DEFECT.md)
  console.log('mode:', await pg.evaluate(s => __ev(s), modeSetup(MODE)));
  if (MODE === 'overlays3d') await pg.evaluate(s => __ev(s), overlays);
  if (A.pre) console.log('pre:', await pg.evaluate(s => __ev(s), A.pre));
  if (/3d/.test(MODE)) { for (let i = 0; i < 30; i++) { const okg = await pg.evaluate(() => __ev(`(typeof D3!=='undefined')&&D3.visualState!=='loading'&&(D3.stats?D3.stats.drawCalls>0:false)`)); if (okg) { console.log('3D рендер подтверждён, drawCalls>0 на сэмпле', i); break; } await pg.waitForTimeout(2000); } console.log('D3:', await pg.evaluate(() => __ev(`JSON.stringify({vs:D3.visualState,fs:D3.finishState,on:D3.on,gl:!!D3.gl,dc:D3.stats&&D3.stats.drawCalls,ch:D3.stats&&D3.stats.chunksTotal})`))); }
  if (A.livepre) console.log('livepre:', await pg.evaluate(s => __ev(s), String(A.livepre).startsWith('@') ? fs.readFileSync(String(A.livepre).slice(1), 'utf8') : A.livepre));
  }
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start');
  const gpuFile = OUT.replace(/\.json$/, '.gpu.csv'); let gw = null;
  try { const gpu = cp.spawn('nvidia-smi', ['--query-gpu=timestamp,utilization.gpu,utilization.memory,memory.used', '--format=csv,noheader', '-l', '1'], { windowsHide: true }); gw = fs.createWriteStream(gpuFile); gpu.stdout.pipe(gw); gpu.on('error', () => {}); pg.__gpu = gpu; } catch (e) {}
  const samples = [];
  for (let s = 0; s < SECS; s++) {
    await pg.waitForTimeout(1000);
    const m = await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }));
    const met = {}; m.metrics.forEach(x => met[x.name] = Math.round(x.value * 1000) / 1000);
    const st = BB ? await pg.evaluate(() => { var el = document.getElementById('matchTick'); var mm = el && /матч (\d+) · тик (\d+)/.exec(el.textContent || ''); var d = document.getElementById('fatalBox'); return JSON.stringify({ tick: mm ? +mm[2] : -1, rn: mm ? +mm[1] : -1, rs: '?', fatal: d ? 1 : 0 }); }).catch(() => null)
      : await pg.evaluate(() => __ev(`(function(){ var d=(typeof D3!=='undefined')?D3.stats:null; var w=(typeof WK_STAT!=='undefined')?WK_STAT:null; return JSON.stringify({tick:tick,rs:roundState,rn:roundNum,ph:(typeof teamTac!=='undefined'&&teamTac.T)?teamTac.T.phase:'-',paused:paused,smokes:smokes.length,fires:fires.length,air:nadesInAir.length,tracers:(typeof tracers!=='undefined')?tracers.length:-1,d3:d?{dc:d.drawCalls,tr:d.trisDrawn,ch:d.chunksVisible+"/"+d.chunksTotal,shMs:Math.round(d.shadowMs)}:null,wk:w?{n:w.n,bytes:w.bytes,mb:w.maxBytes,enc:Math.round(w.enc),dec:Math.round(w.dec),ap:Math.round(w.apply),max:Math.round(w.maxMs),long:w.long}:null,acc:(typeof accumulator!=='undefined')?+accumulator.toFixed(1):null,heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576*10)/10:null}); })()`)).catch(() => null);
    samples.push({ s, st: st ? JSON.parse(st) : null, cdp: { ScriptDuration: met.ScriptDuration, LayoutDuration: met.LayoutDuration, RecalcStyleDuration: met.RecalcStyleDuration, TaskDuration: met.TaskDuration, JSHeapUsedSize: met.JSHeapUsedSize, Nodes: met.Nodes } });
  }
  const { profile } = await cdp.send('Profiler.stop');
  if (pg.__gpu) pg.__gpu.kill(); if (gw) gw.end();
  const pf = BB ? await pg.evaluate(() => { var B = window.__BB, dts = []; for (var i = 1; i < B.ft.length; i++) dts.push(Math.round((B.ft[i] - B.ft[i - 1]) * 10) / 10); return JSON.stringify({ dts: dts, tk: [], slow: [], gc: B.gc, lt: B.lt, fr: [], span: Math.round(performance.now() - B.t0) }); })
    : await pg.evaluate(() => __ev(`(function(){ var P=window.__P; var ft=P.ft,dts=[]; for(var i=1;i<ft.length;i++) dts.push(Math.round((ft[i]-ft[i-1])*10)/10); return JSON.stringify({dts:dts,tk:P.tk,slow:P.slow,gc:P.gc,lt:P.lt,fr:P.fr,span:Math.round(performance.now()-P.t0)}); })()`));
  const P = JSON.parse(pf);
  // CDP self/incl
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  profile.nodes.forEach(n => (n.children || []).forEach(c => parent.set(c, n.id)));
  const self = {}, incl = {}; let tot = 0;
  profile.samples.forEach((id, i) => { const d = profile.timeDeltas[i] || 0; tot += d; const n = byId.get(id); const k = (n.callFrame.functionName || '(anon)') + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + d; const seen = new Set(); for (let x = id; x != null; x = parent.get(x)) { const nn = byId.get(x); const kk = (nn.callFrame.functionName || '(anon)') + ':' + nn.callFrame.lineNumber; if (!seen.has(kk)) { incl[kk] = (incl[kk] || 0) + d; seen.add(kk); } } });
  const f100 = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, +(100 * v / tot).toFixed(1)]);
  const tkms = P.tk.map(x => x[1]);
  const frTot = P.fr.map(f => f.total);
  const summary = {
    page: path.basename(PAGE), mode: MODE, match: MATCH, secs: SECS, headless: !A.headed, ng: ng ? 'injected' : 'off',
    frames: { n: P.dts.length, p50: q(P.dts, .5), p95: q(P.dts, .95), p99: q(P.dts, .99), p999: q(P.dts, .999), max: P.dts.length ? Math.max.apply(null, P.dts) : null, over: { '16.67': P.dts.filter(x => x > 16.67).length, '33.3': P.dts.filter(x => x > 33.3).length, '50': P.dts.filter(x => x > 50).length, '100': P.dts.filter(x => x > 100).length } },
    frameJS: { n: frTot.length, p50: q(frTot, .5), p95: q(frTot, .95), max: frTot.length ? Math.max.apply(null, frTot) : null },
    ticks: { n: P.tk.length, p50: q(tkms, .5), p95: q(tkms, .95), p99: q(tkms, .99), max: tkms.length ? Math.max.apply(null, tkms) : null, over50: tkms.filter(x => x > 50).length, over500: tkms.filter(x => x > 500).length, rate: P.tk.length ? Math.round(P.tk.length / (P.span / 1000) * 10) / 10 : 0 },
    gc: { n: P.gc.length, ms: Math.round(P.gc.reduce((a, x) => a + x[1], 0)) },
    longTasks: { n: P.lt.length, ms: P.lt.reduce((a, x) => a + x[1], 0) },
    profileTotMs: Math.round(tot / 1000), selfTop: f100(self), inclTop: f100(incl),
    errs: errs.slice(0, 6),
  };
  fs.writeFileSync(OUT, JSON.stringify({ summary, samples, slowTicks: P.slow, dts: P.dts.filter((x, i) => i % Math.max(1, Math.floor(P.dts.length / 1500)) === 0), tk: P.tk.length > 8000 ? P.tk.filter(x => x[1] > 25).slice(0, 400) : P.tk, frTail: P.fr.slice(-200) }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  await br.close(); process.exit(0);
})().catch(e => { console.error('PF_FAIL', e); process.exit(1); });
