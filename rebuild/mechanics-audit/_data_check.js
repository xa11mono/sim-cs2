// аудит: сверка данных карт с ожиданиями кода (только чтение)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = 'C:/Projects/sim-cs2-v647a';
const J = p => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', p), 'utf8'));
for (const m of ['mirage', 'ancient']) {
  const t = J(`${m}/tactics.json`), cs = J(`${m}/ctshare.json`), pr = J(`${m}/pro.json`);
  const S = t.ctSetups || [];
  const roleCounts = S.map(s => [s.id, (s.roles ? Object.keys(s.roles).length : 0)]);
  const shareIds = Object.keys((cs.by && cs.by.full) || {});
  const missing5 = S.filter(s => !s.roles || Object.keys(s.roles).length !== 5).map(s => s.id);
  console.log(m, '| ctSetups:', S.length, '| !=5 ролей:', JSON.stringify(missing5));
  console.log(m, '| ctshare.by.full ids:', shareIds.length, '| есть в ctshare, нет setups:', shareIds.filter(i => !S.find(s => s.id === i)), '| есть в setups, нет ctshare:', S.map(s => s.id).filter(i => !shareIds.includes(i)));
  console.log(m, '| retake-сетапы:', S.filter(s => /^retake/.test(s.id)).map(s => s.id), '| plays keys:', Object.keys(t.plays || {}), '| geoMid:', !!t.geoMid, '| playerRoles:', t.playerRoles ? Object.keys(t.playerRoles).length : 0);
  console.log(m, '| prior.src:', pr.prior && pr.prior.src, '| positions.rounds:', pr.positions && pr.positions.rounds, '| awpBy:', !!pr.awpBy, '| jumps:', !!pr.jumps, '| boosts:', !!pr.boosts);
  console.log(m, '| tTactics:', (t.tTactics || []).length, '| weight пример:', (t.tTactics || []).slice(0, 3).map(x => x.weight));
  for (const k of ['demorounds.json', 'nadeguess.json', 'ctspots.json', 'spawnearly.json']) {
    console.log(m, '|', k, fs.existsSync(path.join(ROOT, 'data/maps', m, k)) ? 'есть' : 'НЕТ');
  }
  const mj = J(`${m}/map.json`); console.log(m, '| sightSolid:', !!mj.sightSolid);
  const z = J(`${m}/zones.json`); console.log(m, '| zones keys:', Object.keys(z), '| zonemap.centers:', !!(z.zones && z.zones.centers), '| names:', !!(z.zones && z.zones.names));
  const ng = J(`${m}/nadeguess.json`); console.log(m, '| nadeguess keys:', Object.keys(ng), 'v=', ng.v, 'vp=', ng.vp);
}
// pro.spots ключи-слои и consumers-именования
for (const m of ['mirage', 'ancient']) {
  const pr = J(`${m}/pro.json`);
  console.log(m, '| pro.spots keys:', pr.spots ? Object.keys(pr.spots) : 'НЕТ');
  console.log(m, '| pro.look:', pr.look ? Object.keys(pr.look) : 'НЕТ', '| look.n:', pr.look && pr.look.n);
}
