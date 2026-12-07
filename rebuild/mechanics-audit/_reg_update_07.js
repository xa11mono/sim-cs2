'use strict';
const fs = require('fs');
const F = 'C:/Projects/sim-cs2-v647a/rebuild/mechanics-audit/MECHANICS_REGISTRY.json';
const j = JSON.parse(fs.readFileSync(F, 'utf8'));
const fix = {
  A8: { loc: "engine/know/knowledge.js:109,126", note: "+ ~48 мест чтения" },
  A11: { loc: "tools/rebuild/truth_reads.js;rebuild/truth_known.json", note: "73 записи; в шапке реестра сами признаны слепые зоны: ids.map(teamBot), killer в событиях, поля внутри функций" },
  B1: { loc: "engine/bot/fight.js:233,240,314,346;engine/bot/shoot.js:326-341" },
  B3: { loc: "engine/bot/shoot.js:447;engine/bot/move.js:219,221" },
  B4: { loc: "engine/bot/shoot.js:256;engine/bot/fight.js:607,654;engine/bot/fight-state.js:277;engine/core/tick-step.js:57;engine/bot/brain-t.js:120,125,161" },
  B6: { loc: "engine/bot/fight-state.js:180-220" },
  B10: { loc: "engine/bot/fight-state.js:180;engine/bot/fight.js:duelContext" },
  B12: { loc: "engine/bot/look.js:355-380" },
  B13: { loc: "engine/bot/fight.js:443;engine/bot/look.js:160;engine/bot/fight-state.js:264,331;engine/bot/position.js" },
  B15: { loc: "engine/bot/look.js:150-175" },
  C1: { loc: "engine/core/tick.js:47-60;engine/bot/move.js:330-420" },
  C3: { loc: "engine/core/tick.js:5-25;engine/core/tick-step.js:140-200;engine/nav/levels.js:211;engine/bot/move.js:150-180" },
  C6: { loc: "engine/nav/path-search.js:200-260" },
  D1: { loc: "engine/bot/brain-t.js:136,153,314,333;engine/match/round.js:160;engine/team/tactics.js:10;engine/bot/brain-ct-players.js:303,322" },
  D2: { loc: "engine/team/save-retake.js:42-52,56-68" },
  D3: { loc: "engine/team/ct-setup.js:110-130" },
  D4: { loc: "engine/team/ct-setup.js:159-161" },
  E1: { loc: "engine/nades/throw.js:140-160" },
  E3: { loc: "engine/nades/decide.js:125-145;engine/bot/look-peek.js:60-80" },
  F2: { loc: "engine/match/bomb.js:281-282,350-354" },
  F3: { loc: "engine/bot/brain-t.js:370-420" },
  F6: { loc: "engine/match/journal.js:140-141;engine/team/tactics.js:124" },
  G1: { loc: "data/maps/ancient/tactics.json;data/maps/ancient/pro.json;data/maps/ancient/zones.json" },
  G3: { loc: "src/mapset.py:105;tools/nades/guess_bake.py:50" },
  H1: { loc: "engine/team/rosters.js:5-30" },
};
for (const id in fix) { const m = j.mechanics.find(x => x.id === id); if (m) Object.assign(m, fix[id]); }
const m13 = j.mechanics.find(x => x.id === 'B13'); if (m13) m13.note = 'пересчёт 07.12: 74 из 152 вызовов hasLOS без целевой высоты';
const a11 = j.mechanics.find(x => x.id === 'A11'); if (a11) a11.status = 'confirmed';
j.mechanics.push(
  { id: "H1r", zone: "roles/anchors", name: "Роумер: два хозяина роли — слот b.role (fov/engagements/move/fight-state) против ctRoleNow/tRole (мозги/экономика/intel)", loc: "engine/match/weapons-bots.js:173;engine/sense/fov.js:20;engine/bot/engagements.js:169,256;engine/bot/move.js:60;engine/bot/fight-state.js:33;engine/bot/brain-ct-players.js:7", class: "D", priority: "P1", status: "confirmed", evidence: "b.role ставится один раз по id=='CT4' и никогда не обновляется; ctSeatRoles/ctRoleShift двигают tRole", fix: "единственный доступ к роли (ctRoleNow); roam-механизм слушает его", dynamic: "probe4 seed 64911" },
  { id: "H2a", zone: "roles/anchors", name: "GEO[k].anchor — синтетическая точка опорника (55/45 сайт+ctEntry, без демок) как цель гранат, точка броска, референс фейк-контроля и безопасности планта", loc: "engine/map/sites-spots.js:80;engine/nades/lineups.js:346,348,352,353;engine/nades/decide.js:112,138;engine/bot/brain-t-phases.js:140,159;engine/map/sites-spots.js:119", class: "B", priority: "P2", status: "confirmed", note: "для молотов есть надстройка знания (habitTop, decide.js:139-146) — верный паттерн; смоки/флешки/фейк-чеки — только геометрия", fix: "целевые точки — из PRO_ROLE/про-позиций с тем же двухуровневым паттерном" },
  { id: "H3b", zone: "roles/anchors", name: "2-1-2: ротатор «вторым на горячий сайт» (комментарий владельца 14.10) фактически закреплён за A (ks=\"A\")", loc: "engine/bot/brain-ct-players.js:283-285", class: "D", priority: "P2", status: "confirmed", note: "комментарий устарел после правки v285; siteHeat в ветке не участвует" },
  { id: "H4c", zone: "roles/anchors", name: "2-1-2 roamer: proRolePost игнорирует ko2 — ref GEO.B.anchor и тег anchor2B при ветке «второй на другой сайт»", loc: "engine/bot/brain-ct-players.js:322-325", class: "D", priority: "P2", status: "confirmed", note: "при hot=B (ko2=A) данные roam212 ставят на B; фолбэк — на ko2; два разных смысла одного решения" },
  { id: "H5d", zone: "roles/anchors", name: "BAL.stable2nd — фантомная ручка #9 (не в tuning.js; undefined!==false включает кэш)", loc: "engine/team/ct-early.js:114;engine/core/tuning.js:11-35", class: "D", priority: "P3", status: "confirmed" },
  { id: "H6e", zone: "roles/anchors", name: "Roam-патруль: взгляд на спавн врага (не на угрозы), pie-цикл 136 тиков, окно своего звука 4 тика", loc: "engine/sense/fov.js:60-76;engine/bot/move.js:303-317;engine/sense/fov.js:41", class: "C", priority: "P2", status: "confirmed", note: "частично A9" }
);
j.meta.dynamicRuns.push({ map: "mirage", seed: 64911, note: "role-пробег: расхождения слот/tRole/ctRoleNow + roam-move (см. findings/H)" });
fs.writeFileSync(F, JSON.stringify(j, null, 2));
console.log('registry обновлён:', j.mechanics.length, 'записей');
