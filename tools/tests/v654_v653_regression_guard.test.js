"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("V653 Guard 1: контракты владельцев и FoW-чтений (tools/sim.js check)", () => {
  execFileSync("node", ["tools/sim.js", "check"], { cwd: ROOT, encoding: "utf8" });
});

test("V653 Guard 2: звуки CS2 (SND_DATA) встроены в пользовательские radar HTML", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const html = fs.readFileSync(path.join(ROOT, `${mapName}-radar.html`), "utf8");
    const m = html.match(/SND_DATA\s*=\s*(\{[\s\S]*?\});/);
    assert.ok(m, `${mapName}-radar.html: отсутствует SND_DATA`);
    const sndObj = JSON.parse(m[1]);
    assert.ok(Object.keys(sndObj).length >= 100, `${mapName}-radar.html: ожидалось >=100 звуков, получено ${Object.keys(sndObj).length}`);
  }
});

test("V653 Guard 3: SiteCoverageGuard, 3D coverPick и voice.js", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live") stepTick();
    for (var i = 0; i < 120; i++) stepTick();
    var ctB = bots.filter(function(b){
      if (b.team !== "CT" || !b.alive) return false;
      return b.ctRole === "anchorB" || (b.post && SITES.B && Math.hypot(b.post.x - SITES.B.x, b.post.y - SITES.B.y) < 700);
    }).length;
    var canLeaveWeak = typeof ctSiteCanLeave === "function" ? ctSiteCanLeave("B", { count: 1, otherMass: 0 }) : null;
    return {
      ctB: ctB,
      canLeaveWeak: canLeaveWeak,
      hasCoverPick: typeof coverPick === "function",
      hasVoice: typeof teamChannel === "function" || typeof voiceSay === "function" || typeof voiceLog === "function"
    };
  })()`);
  assert.equal(res.hasCoverPick, true, "отсутствует 3D coverPick");
  assert.equal(res.hasVoice, true, "отсутствует голосовой канал voice.js");
  assert.ok(res.ctB >= 1, `SiteCoverageGuard: на защите B в старте должно оставаться >=1 CT (ctB=${res.ctB})`);
  assert.equal(res.canLeaveWeak, false, "SiteCoverageGuard: ctSiteCanLeave должен запрещать оголять сайт при слабом сигнале на другом");
});

test("V653 Guard 4: носитель C4 в спокойном setup не выходит впереди живого атакующего entry", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      freshMatch(mapName === "mirage" ? 19 : 7);
      var viol = 0;
      for (var r = 1; r <= 3; r++) {
        while (roundNum < r && tick < 50000) stepTick();
        for (var i = 0; i < 3000 && roundNum === r; i++) {
          stepTick();
          if (roundState !== "live" || !teamTac.T || teamTac.T.phase !== "setup") continue;
          var tt = teamTac.T, s = SITES[tt.site];
          var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
          var ent = bots.find(function(o){ return o.team === "T" && o.alive && o.tRole === "entry" && o !== car; });
          var siteEmp = typeof siteAssess === "function" ? siteAssess("T", tt.site).level === "empty" : false;
          if (car && car.alive && !car.planting && ent && s && !siteEmp && !tt.w1Contact &&
              !(car.post && /^(bombWait|repos:flank)/.test(String(car.post.tag))) &&
              !(ent.post && /^(coverplant|repos:lowhp)/.test(String(ent.post.tag)))) {
            var dCar = Math.hypot(car.x - s.x, car.y - s.y);
            var dEnt = Math.hypot(ent.x - s.x, ent.y - s.y);
            if (dCar < 380 && dCar + 100 < dEnt) viol++;
          }
        }
      }
      return { viol: viol };
    })()`.replace('mapName === "mirage"', `"${mapName}" === "mirage"`));
    assert.equal(res.viol, 0, `${mapName}: носитель C4 опередил живого entry в спокойном setup (${res.viol} тиков)`);
  }
});
