"use strict";

/**
 * 4-Layer ULTRA_FAST Autorouter Driver & V4.1.140 Bottom/Inner Layer Calibration Engine
 *
 * Addresses a real production defect observed on 4-layer double-sided JLCEDA Pro V4.1.140 boards:
 * When routing layers `[1, 15, 16, 2]` (Top, Inner1, Inner2, Bottom), the `ULTRA_FAST` worker
 * sorts layer IDs numerically `[1, 2, 15, 16]` and maps Bottom (`Layer 2`) SMD pads onto the
 * highest numeric layer (`Layer 16`), leaving Bottom SMD pads disconnected with 0-length airwires
 * while routing `Layer 2` tracks straight through Bottom SMD pads.
 *
 * Because all vias and through-hole pads span all 4 copper layers, swapping `Layer 2 <-> Layer 16`
 * on copper tracks (`Line` & `Arc`, strictly excluding Board Outline `11` and Silkscreen `3`/`4`)
 * deterministically restores 100% Bottom SMD connectivity and eliminates all false Layer-2 pad collisions.
 */

/**
 * Detects whether Bottom (`Layer 2`) SMD pad connections were misrouted onto `Layer 16` (`Inner2`).
 * @param {{ L1?: number, L2?: number, L15?: number, L16?: number }} l2PadEndpointHits
 */
function detectBottomLayerSwapNeeded(l2PadEndpointHits) {
  if (!l2PadEndpointHits) return false;
  const hitsL2 = Number(l2PadEndpointHits.L2 || 0);
  const hitsL16 = Number(l2PadEndpointHits.L16 || 0);
  return hitsL16 > 0 && hitsL2 === 0;
}

/**
 * Computes exact copper-primitive layer swaps (`2 -> 16` and `16 -> 2`) while strictly
 * preserving non-copper layers (Top 1, Inner1 15, Silkscreen 3/4, Outline 11).
 */
function planLayerSwap(primitives, layerA = 2, layerB = 16) {
  const toB = [];
  const toA = [];
  for (const p of primitives || []) {
    if (!p || !p.primitiveId) continue;
    if (p.layer === layerA) toB.push(p.primitiveId);
    else if (p.layer === layerB) toA.push(p.primitiveId);
  }
  return {
    layerA,
    layerB,
    toB,
    toA,
    totalSwaps: toB.length + toA.length,
  };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that:
 * 1. Launches `ULTRA_FAST` autorouting skipping `GND` (avoiding combinatorial stall on dense ground nets).
 * 2. Polls until `completed`.
 * 3. On 4-layer boards, probes Bottom (`Layer 2`) SMD pad track endpoints and automatically performs
 *    the `Layer 2 <-> Layer 16` copper track calibration if `ULTRA_FAST` misrouted Bottom SMD pads to Layer 16.
 */
function buildAutoroute4LayerCode(options = {}) {
  const layerCount = options.layerCount === 2 ? 2 : 4;
  const layers =
    options.layers ||
    (layerCount === 4
      ? [
          { id: 1, dir: "H" },
          { id: 16, dir: "V" },
          { id: 2, dir: "H" },
        ]
      : [
          { id: 1, dir: "H" },
          { id: 2, dir: "V" },
        ]);

  const payload = JSON.stringify(
    {
      layerCount,
      layers,
      skipNets: options.skipNets || ["GND"],
      classes: options.classes || [],
      pairClasses: options.pairClasses || [],
      pollSeconds: options.pollSeconds || 180,
      autoCalibrateLayerSwap: options.autoCalibrateLayerSwap !== false && layerCount === 4,
    },
    null,
    2
  );

  return `
const cfg = ${payload};

const job = await eda.pcb_Document.startAutoRouting({
  optimization: EPCB_AutoRoutingOptimization.ULTRA_FAST,
  existingPrimitiveMode: EPCB_AutoRoutingExistingPrimitiveMode.REMOVE,
  engineConfig: {
    layers: cfg.layers,
    skipNets: cfg.skipNets,
    classes: cfg.classes,
    pairClasses: cfg.pairClasses
  }
});

let status = null;
for (let i = 0; i < cfg.pollSeconds; i++) {
  await new Promise(r => setTimeout(r, 1000));
  status = await eda.pcb_Document.getAutoJobStatus(job.jobId);
  if (status?.state === 'completed' || status?.state === 'failed' || status?.state === 'canceled') break;
}

let calibration = { checked: false, swapped: false, swappedL2ToL16: 0, swappedL16ToL2: 0 };

if (status?.state === 'completed' && cfg.autoCalibrateLayerSwap) {
  const lines = (await eda.pcb_PrimitiveLine.getAll()).filter(Boolean);
  const comps = (await eda.pcb_PrimitiveComponent.getAll()).filter(Boolean);
  const l2Comps = comps.filter(c => c.layer === 2).slice(0, 20);
  const hits = { L1: 0, L2: 0, L15: 0, L16: 0 };

  for (const c of l2Comps) {
    const ps = await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
    for (const p of (ps || [])) {
      if (!p || p.layer !== 2 || !p.net || cfg.skipNets.includes(p.net)) continue;
      for (const l of lines) {
        if (l.net !== p.net) continue;
        if (Math.hypot(l.startX - p.x, l.startY - p.y) < 2 || Math.hypot(l.endX - p.x, l.endY - p.y) < 2) {
          if (l.layer === 1) hits.L1++;
          else if (l.layer === 2) hits.L2++;
          else if (l.layer === 15) hits.L15++;
          else if (l.layer === 16) hits.L16++;
        }
      }
    }
  }

  calibration.checked = true;
  calibration.hits = hits;

  if (hits.L16 > 0 && hits.L2 === 0) {
    for (const l of lines) {
      if (l.layer === 2) {
        await eda.pcb_PrimitiveLine.modify(l.primitiveId, { layer: 16 });
        calibration.swappedL2ToL16++;
      } else if (l.layer === 16) {
        await eda.pcb_PrimitiveLine.modify(l.primitiveId, { layer: 2 });
        calibration.swappedL16ToL2++;
      }
    }
    const arcs = (await eda.pcb_PrimitiveArc.getAll()).filter(Boolean);
    for (const a of arcs) {
      if (a.layer === 2) await eda.pcb_PrimitiveArc.modify(a.primitiveId, { layer: 16 });
      else if (a.layer === 16) await eda.pcb_PrimitiveArc.modify(a.primitiveId, { layer: 2 });
    }
    calibration.swapped = true;
  }
}

const drc = await eda.pcb_Drc.checkDetailed({ includeGroups: false });
const rl = await eda.pcb_Document.getRatlines(1, 500);
const rlArr = Array.isArray(rl) ? rl : (rl?.ratlines || rl?.items || []);
const nonSkipRatlines = rlArr.filter(r => !cfg.skipNets.includes(r.net));

return {
  jobId: job.jobId,
  status,
  calibration,
  nonSkipRatlinesCount: nonSkipRatlines.length,
  nonSkipOpenNets: [...new Set(nonSkipRatlines.map(r => r.net))],
  totalDrcViolations: drc?.violations?.length || 0
};
`.trim();
}

module.exports = {
  detectBottomLayerSwapNeeded,
  planLayerSwap,
  buildAutoroute4LayerCode,
};
