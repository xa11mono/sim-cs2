#!/usr/bin/env node
"use strict";
/**
 * Единый классификатор исходов командных комбинаций Блока 7.5.1.
 * Используется одновременно в tools/dev/diag_block7_5_nades.js и tools/dev/recalc_block7_5_compare.js.
 * Инварианты:
 *  - только finalState === "ready" считается исполненным слотом (flying/forming/thrownAt не засчитываются);
 *  - идентификация слотов каталога 1-к-1 по luId или паре (normType, dest), исключая двойной учёт;
 *  - outcome = "full" только при variant === "full", готовности всех catalogN уникальных слотов (вкл. обязательные) и 0 провалов/отмен/полёта;
 *  - outcome = "reduced_ok" только при подтверждённом принятии сокращённого состава (variant = partial_* / reduced / smoke_only / reconciled, 0 < targetN < catalogN),
 *    готовности всех обязательных слотов и всех targetN принятых уникальных слотов, без провалов/отмен/полёта.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");

function normType(tp) {
  const s = String(tp || "").toLowerCase().trim();
  return s === "inc" ? "molly" : s;
}

function normDest(d) {
  return String(d || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseItemDest(it) {
  if (!it) return "";
  if (it.dest) return String(it.dest).trim();
  const why = String(it.why || "");
  const m = /(?:→|->)\s*([^→\n]+)$/.exec(why);
  return m ? m[1].trim() : "";
}

function getItemLuIds(it) {
  const ids = [];
  if (it && it.luId) ids.push(String(it.luId));
  if (it && Array.isArray(it.transitions)) {
    for (const tr of it.transitions) {
      if (tr && tr.luId && !ids.includes(String(tr.luId))) ids.push(String(tr.luId));
    }
  }
  return ids;
}

function slotIsRequired(s) {
  return Boolean(s && (s.req === true || s.crit === true || s.required === true || normType(s.type) === "smoke"));
}

function buildCatalogEntry(c) {
  if (!c || !c.id) return null;
  const rawSlots = Array.isArray(c.slots) ? c.slots : [];
  const anyExplicitReq = rawSlots.some(slotIsRequired);
  const slots = rawSlots.map((s, idx) => ({
    idx,
    lid: s && s.lid ? String(s.lid) : null,
    naiId: s && s.naiId ? String(s.naiId) : null,
    type: normType(s && s.type),
    dest: String((s && s.dest) || "").trim(),
    destNorm: normDest(s && s.dest),
    required: rawSlots.length > 0 ? (anyExplicitReq ? slotIsRequired(s) : true) : false
  }));
  const requiredSlots = slots.filter(s => s.required).length;
  return {
    comboId: c.id,
    label: c.label || c.id,
    catalogSlots: slots.length,
    requiredSlots,
    optionalSlots: Math.max(0, slots.length - requiredSlots),
    slots
  };
}

function loadCatalog(mapName) {
  const p = path.join(ROOT, "data", "maps", mapName, "nades_ai_index.json");
  const idx = JSON.parse(fs.readFileSync(p, "utf8"));
  const out = {};
  for (const c of idx.combos || []) {
    const entry = buildCatalogEntry(c);
    if (entry) out[entry.comboId] = entry;
  }
  return out;
}

function isConfirmedReducedVariant(rawVariant) {
  if (!rawVariant || rawVariant === "full") return false;
  return /^(partial(_\d+)?|reduced|smoke_only|reconciled)$/i.test(String(rawVariant).trim());
}

/**
 * Классифицирует исход конкретной комбинации.
 * @param {object} c Запись комбо (comboId, round, site, epoch, variant, targetSlots, catalogSlots, requiredSlots, optionalSlots, epBuilt, ...)
 * @param {Array<object>} exuItems Все EXU-элементы матча
 * @param {Array<object>} rounds Раунды матча (для флага completed)
 * @param {object} catalogMap Карта каталога { [comboId]: catalogEntry }
 */
function classifyComboOutcome(c, exuItems, rounds, catalogMap) {
  const cat = (catalogMap && c.comboId) ? (catalogMap[c.comboId] || null) : null;
  let catSlots = (cat && Array.isArray(cat.slots) && cat.slots.length > 0)
    ? cat.slots
    : (Array.isArray(c.slotsSpec) ? c.slotsSpec.map((s, idx) => ({
      idx,
      lid: s.lid || null,
      naiId: s.naiId || null,
      type: normType(s.type),
      dest: String(s.dest || "").trim(),
      destNorm: normDest(s.dest),
      required: slotIsRequired(s)
    })) : []);

  const catalogN = (cat && cat.catalogSlots) || c.catalogSlots || catSlots.length || c.targetSlots || 0;
  // Если в catSlots не оказалось флагов required — считаем обязательными все, когда заданы слоты без меток
  if (catSlots.length > 0 && !catSlots.some(s => s.required)) {
    catSlots = catSlots.map(s => ({ ...s, required: true }));
  }

  let requiredN = 0;
  if (catSlots.length > 0) {
    requiredN = catSlots.filter(s => s.required).length;
  } else if (c.requiredSlots != null && c.requiredSlots > 0) {
    requiredN = c.requiredSlots;
  } else {
    requiredN = catalogN;
  }
  const optionalN = Math.max(0, catalogN - requiredN);
  const targetN = (c.targetSlots != null && c.targetSlots > 0) ? c.targetSlots : catalogN;

  const items = (exuItems || []).filter(it => {
    if (!it) return false;
    if (c.round != null && it.round !== c.round) return false;
    if (c.comboId != null && it.comboId !== c.comboId) return false;
    if (c.site && it.site && it.site !== c.site) return false;
    if (c.epoch != null && it.planEpoch != null && it.planEpoch !== c.epoch) return false;
    return true;
  });

  const activeItems = items.filter(it => !it.voided && it.finalState !== "void");
  const evalItems = activeItems.length > 0 ? activeItems : items;
  const roC = Array.isArray(rounds) && c.round != null ? rounds[(c.round || 1) - 1] : null;
  const incomplete = (c.incompleteRound != null && c.round == null) ? !!c.incompleteRound : !(roC && roC.completed);
  const allVoided = items.length > 0 && activeItems.length === 0;

  let readyCnt = 0;
  let inFlightCnt = 0;
  let assignedCnt = 0;
  let failedCnt = 0;
  let cancelledCnt = 0;
  let voidedCnt = 0;
  let thrownOrReady = 0;

  for (const it of items) {
    if (it.voided || it.finalState === "void") voidedCnt++;
  }
  for (const it of evalItems) {
    const fsSt = it.finalState || it.state || "assigned";
    if (fsSt === "ready") readyCnt++;
    else if (fsSt === "flying" || fsSt === "forming") inFlightCnt++;
    else if (fsSt === "assigned") assignedCnt++;
    else if (fsSt === "failed") failedCnt++;
    else if (fsSt === "cancelled" || fsSt === "void") cancelledCnt++;
    if (it.thrownAt != null || fsSt === "ready" || fsSt === "forming" || fsSt === "flying") thrownOrReady++;
  }

  // Сопоставление EXU-элементов со слотами каталога 1-к-1 для защиты от двойного учёта
  const matchedBySlot = new Map(); // key (slotIdx или fallbackSlotKey) -> { items: [], ready: false, required: bool, dest, type }
  let duplicateSlotItems = 0;
  let unmatchedItems = 0;

  if (catSlots.length > 0) {
    for (let idx = 0; idx < catSlots.length; idx++) {
      const s = catSlots[idx];
      matchedBySlot.set(idx, { idx, items: [], ready: false, required: s.required, dest: s.dest, type: s.type });
    }
    const usedSlots = new Set();
    for (const it of evalItems) {
      const luIds = getItemLuIds(it);
      const itType = normType(it.type);
      const itDestN = normDest(parseItemDest(it));

      let pickedIdx = -1;
      // 1) Точное совпадение luId с незанятым слотом (или с занятым — тогда это явный дубль)
      if (luIds.length > 0) {
        const freeById = catSlots.findIndex(s => !usedSlots.has(s.idx) && ((s.naiId && luIds.includes(s.naiId)) || (s.lid && luIds.includes(s.lid))));
        if (freeById >= 0) pickedIdx = freeById;
        else {
          const anyById = catSlots.findIndex(s => (s.naiId && luIds.includes(s.naiId)) || (s.lid && luIds.includes(s.lid)));
          if (anyById >= 0) pickedIdx = anyById;
        }
      }
      // 2) Совпадение по (type, dest)
      if (pickedIdx < 0 && itDestN) {
        const freeByTD = catSlots.findIndex(s => !usedSlots.has(s.idx) && s.type === itType && s.destNorm === itDestN);
        if (freeByTD >= 0) pickedIdx = freeByTD;
        else {
          const anyByTD = catSlots.findIndex(s => s.type === itType && s.destNorm === itDestN);
          if (anyByTD >= 0) pickedIdx = anyByTD;
        }
      }
      // 3) Fallback только по типу, если dest не заполнен и есть ровно один подходящий свободный слот такого типа
      if (pickedIdx < 0 && !itDestN) {
        const freeByType = catSlots.filter(s => !usedSlots.has(s.idx) && s.type === itType);
        if (freeByType.length === 1) pickedIdx = freeByType[0].idx;
      }

      if (pickedIdx >= 0) {
        if (usedSlots.has(pickedIdx)) duplicateSlotItems++;
        usedSlots.add(pickedIdx);
        const rec = matchedBySlot.get(pickedIdx);
        rec.items.push(it);
        if ((it.finalState || it.state) === "ready") rec.ready = true;
      } else {
        unmatchedItems++;
      }
    }
  } else {
    // Без каталога: дедуплицируем по уникальному ключу слота (luId || type:dest || id)
    for (const it of evalItems) {
      const luIds = getItemLuIds(it);
      const itType = normType(it.type);
      const itDestN = normDest(parseItemDest(it));
      const key = luIds[0] || (itDestN ? `${itType}:${itDestN}` : `id:${it.id}`);
      if (!matchedBySlot.has(key)) {
        matchedBySlot.set(key, { idx: key, items: [], ready: false, required: true, dest: parseItemDest(it), type: itType });
      } else {
        duplicateSlotItems++;
      }
      const rec = matchedBySlot.get(key);
      rec.items.push(it);
      if ((it.finalState || it.state) === "ready") rec.ready = true;
    }
  }

  let uniqueReadyCount = 0;
  let uniqueRequiredReadyCount = 0;
  const missingRequiredSlots = [];
  for (const rec of matchedBySlot.values()) {
    if (rec.ready) {
      uniqueReadyCount++;
      if (rec.required) uniqueRequiredReadyCount++;
    } else if (rec.required) {
      missingRequiredSlots.push({ idx: rec.idx, type: rec.type, dest: rec.dest });
    }
  }
  const allRequiredReady = catSlots.length > 0
    ? missingRequiredSlots.length === 0
    : (requiredN <= 0 || uniqueReadyCount >= requiredN);

  const rawVariant = c.variant != null ? String(c.variant) : null;
  const confirmedReduced = isConfirmedReducedVariant(rawVariant);
  const allCleanSettled = evalItems.length > 0 && failedCnt === 0 && cancelledCnt === 0 && inFlightCnt === 0 && assignedCnt === 0;

  let outcome = "not_started";
  if (items.length === 0) {
    outcome = incomplete ? "incomplete" : "not_started";
  } else if (allVoided) {
    outcome = (uniqueReadyCount > 0 && failedCnt === 0) ? "partial" : "cancelled";
  } else if (cancelledCnt === evalItems.length && uniqueReadyCount === 0 && failedCnt === 0 && inFlightCnt === 0 && assignedCnt === 0) {
    outcome = "cancelled";
  } else if (allCleanSettled && (rawVariant === "full" || rawVariant === null) && catalogN > 0 && uniqueReadyCount >= catalogN && allRequiredReady) {
    outcome = "full";
  } else if (allCleanSettled && confirmedReduced && targetN > 0 && targetN < catalogN && evalItems.length >= targetN && uniqueReadyCount >= targetN && allRequiredReady) {
    outcome = "reduced_ok";
  } else if (uniqueReadyCount > 0 || inFlightCnt > 0 || (thrownOrReady > 0 && failedCnt < evalItems.length)) {
    outcome = "partial";
  } else if (failedCnt > 0) {
    outcome = "failed";
  } else if (incomplete) {
    outcome = "incomplete";
  } else if (assignedCnt > 0) {
    outcome = "not_started";
  }

  return {
    round: c.round,
    site: c.site,
    epoch: c.epoch || 1,
    comboId: c.comboId,
    label: c.label,
    variant: rawVariant,
    confirmedReduced,
    catalogSlots: catalogN,
    targetSlots: targetN,
    requiredSlots: requiredN,
    optionalSlots: optionalN,
    itemCount: items.length,
    assignedSlots: evalItems.length,
    uniqueReadyCount,
    uniqueRequiredReadyCount,
    duplicateSlotItems,
    unmatchedItems,
    missingRequiredSlots,
    allRequiredReady,
    readyCnt,
    inFlightCount: inFlightCnt,
    assignedUnthrownCount: assignedCnt,
    thrownOrReady,
    failedCnt,
    cancelledCnt,
    voidedCnt,
    legacyOutcome: c.outcome || null,
    outcome,
    recalcOutcome: outcome
  };
}

module.exports = {
  normType,
  normDest,
  parseItemDest,
  buildCatalogEntry,
  loadCatalog,
  isConfirmedReducedVariant,
  classifyComboOutcome
};
