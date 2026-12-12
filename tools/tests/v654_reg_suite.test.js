"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runControlledScenarios, runReachProofs } = require("../dev/reg_runner.js");

const ROOT = path.resolve(__dirname, "..", "..");
const REG_PATH = path.join(ROOT, "rebuild", "v654-audit", "REG_STATUS.json");

const ALL_IDS = [
  "REG-001", "REG-002", "REG-003", "REG-004", "REG-005", "REG-006", "REG-007",
  "REG-008", "REG-009", "REG-010", "REG-011", "REG-012", "REG-013A", "REG-013B", "REG-014"
];

test("Контрольная точка 0: реестр REG_STATUS.json покрывает 15 REG-сценариев + 7 REACH без ложного PASS при eligible=0", () => {
  assert.equal(fs.existsSync(REG_PATH), true, "rebuild/v654-audit/REG_STATUS.json должен существовать");
  const data = JSON.parse(fs.readFileSync(REG_PATH, "utf8"));
  for (const id of ALL_IDS) {
    const entry = data.registry && data.registry[id];
    assert.ok(entry, `Отсутствует ${id} в REG_STATUS.json`);
    assert.ok(["PASS", "KNOWN_FAIL", "REGRESSION", "NOT_COVERED"].includes(entry.controlled.result));
    assert.ok(["PASS", "KNOWN_FAIL", "REGRESSION", "NOT_COVERED"].includes(entry.natural.result));
    if (entry.natural.eligible === 0) {
      assert.equal(entry.natural.result, "NOT_COVERED", `${id}: eligible=0 обязан иметь статус NOT_COVERED, а не ${entry.natural.result}`);
    }
    if ("failRatePct" in entry.natural && entry.natural.eligible > 0) {
      assert.equal(typeof entry.natural.failRatePct, "number");
    }
    if (entry.natural.byMap) {
      assert.ok(entry.natural.byMap.mirage && entry.natural.byMap.ancient, `${id}: отсутствует byMap.mirage/ancient`);
    }
    if (entry.natural.trend != null) {
      assert.ok(["NOT_COVERED", "INSUFFICIENT_SAMPLE", "DEGRADED", "IMPROVED", "UNCHANGED"].includes(entry.natural.trend));
    }
  }
  for (const m of ["mirage", "ancient"]) {
    assert.ok(data.reachProofs && data.reachProofs[m], `Отсутствуют REG-REACH-* для ${m}`);
    for (let k = 1; k <= 7; k++) {
      assert.ok(data.reachProofs[m][`REG-REACH-${k}`], `Отсутствует ${m} REG-REACH-${k}`);
    }
  }
});

test("Воспроизводимость контролируемых сценариев и REACH на текущей сборке (без неожиданных падений)", () => {
  const { controlled } = runControlledScenarios();
  for (const id of ALL_IDS) {
    assert.ok(id in controlled, `${id} не выполнен в runControlledScenarios`);
  }
  const rMir = runReachProofs("mirage");
  const rAnc = runReachProofs("ancient");
  assert.ok("REG-REACH-1" in rMir && "REG-REACH-1" in rAnc);
});
