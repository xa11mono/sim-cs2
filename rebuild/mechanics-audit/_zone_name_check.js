// резолв про-имён зон по алгоритму движка (aliases/synonyms)
'use strict';
const fs = require('fs');
const R = 'C:/Projects/sim-cs2-v647a/data/maps/';
for (const m of ['mirage', 'ancient']) {
  const z = JSON.parse(fs.readFileSync(R + m + '/zones.json', 'utf8'));
  const syn = z.synonyms || {}, nm = z.names || {};
  const norm = s => { s = String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); return syn[s] || s; };
  const al = new Set();
  for (const id in nm) String(nm[id]).split('/').forEach(p => al.add(norm(p)));
  const t = JSON.parse(fs.readFileSync(R + m + '/tactics.json', 'utf8'));
  const missR = [];
  const pr = t.proRole || {};
  for (const k in pr) (Array.isArray(pr[k]) ? pr[k] : []).forEach(n => { if (!al.has(norm(n))) missR.push(k + ':' + n); });
  const missP = []; let totP = 0;
  const tp = t.pos || {};
  for (const s in tp) for (const f in tp[s]) (Array.isArray(tp[s][f]) ? tp[s][f] : []).forEach(n => { if (typeof n === 'string') { totP++; if (!al.has(norm(n))) missP.push(s + '.' + f + ':' + n); } });
  // entries в tTactics groups.via — те же имена
  const missV = [];
  (t.tTactics || []).forEach(tt => (tt.groups || []).forEach(g => (g.via || []).forEach(n => { if (!al.has(norm(n))) missV.push(tt.id + ':' + n); })));
  const missSt = [];
  (t.tTactics || []).forEach(tt => (tt.groups || []).forEach(g => { if (g.stage && !al.has(norm(g.stage))) missSt.push(tt.id + ':' + g.stage); }));
  console.log(m, '| proRole не резолвятся:', JSON.stringify(missR));
  console.log(m, '| tactics.pos: всего', totP, '| не резолвятся:', JSON.stringify(missP));
  console.log(m, '| tTactics.via не резолвятся:', JSON.stringify([...new Set(missV)].slice(0, 10)), '| stage:', JSON.stringify([...new Set(missSt)]));
  console.log(m, '| pos keys:', Object.keys(tp).join(','), '| A fields:', Object.keys(tp.A || {}).join(','));
}
