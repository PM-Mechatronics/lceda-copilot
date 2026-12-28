"use strict";

/**
 * PCB Outline, Stackup & JLCPCB Multi-Layer DRC Rule Engine (JLCEDA Pro V4.1.140+)
 *
 * Encodes the exact JLCEDA Pro geometry & DRC contracts verified in live hardware runs:
 * 1. `['R', x, y, w, h, rot, r]` uses TOP-LEFT `(x, y)` with +Y pointing UP (`bottom = y - h`).
 * 2. `overwriteCurrentRuleConfiguration` takes `current.config` (not `{ name, config }`).
 * 3. `Differential Pair` tables must populate EVERY active copper layer (`1, 2, 15, 16`)
 *    so inner/bottom differential traces never fail missing-layer lookups.
 */

const MIL_PER_MM = 39.37007874;

function mmToMil(mm) {
  return Math.round(Number(mm) * MIL_PER_MM * 100) / 100;
}

/**
 * Builds a JLCEDA Pro rectangle polygon `['R', leftX, topY, width, height, 0, radius]`
 * centered inside `[0..boardW] x [0..boardH]` with uniform edge inset and concentric corner radius.
 */
function buildConcentricRectPolygon(boardWidthMil, boardHeightMil, insetMil = 0, boardCornerRadiusMil = 0) {
  const w = Math.round((boardWidthMil - 2 * insetMil) * 100) / 100;
  const h = Math.round((boardHeightMil - 2 * insetMil) * 100) / 100;
  if (w <= 0 || h <= 0) {
    throw new Error(`Invalid inset ${insetMil} for board ${boardWidthMil}x${boardHeightMil} mil`);
  }
  const r = Math.max(0, Math.round((boardCornerRadiusMil - insetMil) * 100) / 100);
  // Top-left corner in +Y-up coordinates is (insetMil, boardHeightMil - insetMil)
  return ["R", insetMil, Math.round((boardHeightMil - insetMil) * 100) / 100, w, h, 0, r];
}

/**
 * Pure mutator that patches a cloned JLCEDA Pro `current.config` DRC object for
 * JLCPCB 2-layer (5 mil) or 4-layer (4 mil) capability + full multi-layer differential pairs.
 */
function applyJlcpcbRulePatch(rawConfig, options = {}) {
  const config = JSON.parse(JSON.stringify(rawConfig || {}));
  const layerCount = options.layerCount === 4 ? 4 : 2;
  const layers = layerCount === 4 ? ["1", "2", "15", "16"] : ["1", "2"];

  // JLCPCB 4-layer standard = 0.1016mm (4mil); 2-layer standard = 0.127mm (5mil)
  const minCopperMm = options.minCopperMm ?? (layerCount === 4 ? 0.1016 : 0.127);
  const diffDefaultWidthMm = options.diffDefaultWidthMm ?? (layerCount === 4 ? 0.1778 : 0.2032);
  const diffDefaultGapMm = options.diffDefaultGapMm ?? 0.1524;
  const diffLenTolerMaxMm = options.diffLenTolerMaxMm ?? 7.62;

  const safeSp = config?.Spacing?.["Safe Spacing"];
  if (safeSp && typeof safeSp === "object") {
    for (const ruleEntry of Object.values(safeSp)) {
      const data = ruleEntry?.form?.data;
      if (!data || typeof data !== "object") continue;
      for (const row of Object.values(data)) {
        if (!row || typeof row !== "object") continue;
        for (const col of Object.keys(row)) {
          if (typeof row[col] === "number" && row[col] > minCopperMm && col !== "boardOutline") {
            row[col] = minCopperMm;
          }
        }
      }
    }
  }

  const dpForm = config?.Physics?.["Differential Pair"]?.differentialPair?.form;
  if (dpForm) {
    dpForm.strokeWidthTables = dpForm.strokeWidthTables || { status: 1, data: {} };
    dpForm.strokeWidthTables.data = dpForm.strokeWidthTables.data || {};
    dpForm.diffPairSpacingTables = dpForm.diffPairSpacingTables || { status: 1, data: {} };
    dpForm.diffPairSpacingTables.data = dpForm.diffPairSpacingTables.data || {};

    for (const lid of layers) {
      dpForm.strokeWidthTables.data[lid] = {
        minValue: minCopperMm,
        defaultValue: diffDefaultWidthMm,
        maxValue: 2.54,
      };
      dpForm.diffPairSpacingTables.data[lid] = {
        minValue: minCopperMm,
        defaultValue: diffDefaultGapMm,
        maxValue: 2.54,
      };
    }
    dpForm.differentailPairLenTolerMax = diffLenTolerMaxMm;
  }

  return config;
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that sets up:
 * - Single clean rounded Board Outline on Layer 11
 * - Locked M2/M3 mounting holes on Layer 12
 * - JLCPCB 2-layer / 4-layer spacing & full-layer Differential Pair DRC rules
 * - Differential pair net registrations
 */
function buildOutlineAndRulesCode(spec) {
  const widthMil = spec.widthMil ?? mmToMil(spec.widthMm);
  const heightMil = spec.heightMil ?? mmToMil(spec.heightMm);
  const cornerRadiusMil = spec.cornerRadiusMil ?? mmToMil(spec.cornerRadiusMm || 0);
  const outlinePoly = buildConcentricRectPolygon(widthMil, heightMil, 0, cornerRadiusMil);
  const payload = JSON.stringify(
    {
      outlinePoly,
      layerCount: spec.layerCount === 4 ? 4 : 2,
      minCopperMm: spec.minCopperMm ?? (spec.layerCount === 4 ? 0.1016 : 0.127),
      diffDefaultWidthMm: spec.diffDefaultWidthMm ?? (spec.layerCount === 4 ? 0.1778 : 0.2032),
      diffDefaultGapMm: spec.diffDefaultGapMm ?? 0.1524,
      diffLenTolerMaxMm: spec.diffLenTolerMaxMm ?? 7.62,
      mountingHoles: spec.mountingHoles || [],
      diffPairs: spec.diffPairs || [],
    },
    null,
    2
  );

  return `
const cfg = ${payload};

// 1. Replace Board Outline (Layer 11) cleanly
const allPolys = await eda.pcb_PrimitivePolyline.getAll();
for (const pl of (allPolys || [])) {
  if (pl && pl.layer === 11) await eda.pcb_PrimitivePolyline.delete(pl.primitiveId);
}
const outline = eda.pcb_MathPolygon.createPolygon(cfg.outlinePoly);
await eda.pcb_PrimitivePolyline.create('', 11, outline, 10, true);

// 2. Place / update locked mounting holes (Layer 12)
if (cfg.mountingHoles.length > 0) {
  const existingPads = await eda.pcb_PrimitivePad.getAll();
  const targetNames = new Set(cfg.mountingHoles.map(h => h.name));
  for (const p of (existingPads || [])) {
    if (targetNames.has(p.padNumber)) await eda.pcb_PrimitivePad.delete(p.primitiveId);
  }
  for (const h of cfg.mountingHoles) {
    await eda.pcb_PrimitivePad.create(
      12, h.name, h.x, h.y, 0,
      ['ELLIPSE', h.odMil, h.odMil],
      h.net ?? 'GND',
      ['ROUND', h.drillMil],
      0, 0, 0, true, 0, null, null, true
    );
  }
}

// 3. Patch JLCPCB Safe Spacing + Full-Layer Differential Pair Rules
const current = await eda.pcb_Drc.getCurrentRuleConfiguration();
const ruleCfg = current?.config;
const layers = cfg.layerCount === 4 ? ['1', '2', '15', '16'] : ['1', '2'];

const safeSp = ruleCfg?.Spacing?.['Safe Spacing'];
if (safeSp) {
  for (const entry of Object.values(safeSp)) {
    const data = entry?.form?.data;
    if (!data || typeof data !== 'object') continue;
    for (const row of Object.values(data)) {
      if (!row || typeof row !== 'object') continue;
      for (const col of Object.keys(row)) {
        if (typeof row[col] === 'number' && row[col] > cfg.minCopperMm && col !== 'boardOutline') {
          row[col] = cfg.minCopperMm;
        }
      }
    }
  }
}

const dpForm = ruleCfg?.Physics?.['Differential Pair']?.differentialPair?.form;
if (dpForm) {
  for (const lid of layers) {
    dpForm.strokeWidthTables.data[lid] = { minValue: cfg.minCopperMm, defaultValue: cfg.diffDefaultWidthMm, maxValue: 2.54 };
    dpForm.diffPairSpacingTables.data[lid] = { minValue: cfg.minCopperMm, defaultValue: cfg.diffDefaultGapMm, maxValue: 2.54 };
  }
  dpForm.differentailPairLenTolerMax = cfg.diffLenTolerMaxMm;
}
const ruleUpdated = await eda.pcb_Drc.overwriteCurrentRuleConfiguration(ruleCfg);

// 4. Register differential pairs idempotently
const existingPairs = await eda.pcb_Drc.getAllDifferentialPairs();
const pairArr = Array.isArray(existingPairs) ? existingPairs : Object.values(existingPairs || {});
let pairsCreated = 0;
for (const dp of cfg.diffPairs) {
  if (!pairArr.some(p => p.name === dp.name)) {
    await eda.pcb_Drc.createDifferentialPair(dp.name, dp.positiveNet, dp.negativeNet);
    pairsCreated++;
  }
}

await eda.pcb_Document.zoomToBoardOutline();
return { ruleUpdated, pairsCreated, outlinePoly: cfg.outlinePoly, mountingHoles: cfg.mountingHoles.length };
`.trim();
}

module.exports = {
  MIL_PER_MM,
  mmToMil,
  buildConcentricRectPolygon,
  applyJlcpcbRulePatch,
  buildOutlineAndRulesCode,
};
