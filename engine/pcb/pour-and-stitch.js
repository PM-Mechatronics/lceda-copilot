"use strict";

/**
 * Multi-Layer Concentric GND Copper Pour & Conflict-Free Stitching / Thermal Via Engine
 *
 * Builds solid rounded GND copper pours across all active copper layers (2L or 4L),
 * places board-wide stitching vias + exposed-pad thermal vias strictly avoiding ALL
 * foreign tracks/pads/vias and ALL through-hole drills, and automatically escapes
 * remaining isolated GND SMD pads into the ground planes.
 */

const { buildConcentricRectPolygon } = require("./outline-and-stackup");
const { distPointToSegment, distPointToPadBox } = require("./grid-dijkstra-patcher");

/**
 * Pure conflict-free via planner for unit testing and pre-flight verification.
 * Evaluates candidate `(x, y)` locations against board margins, foreign tracks,
 * existing vias, and ALL pads (keeping generous clearance from through-hole drills).
 */
function planSafeStitchingVias(candidates, obstacles, options = {}) {
  const viaOD = options.viaDiameterMil || 24;
  const viaR = viaOD / 2;
  const clearanceMil = options.clearanceMil || 7;
  const minViaPitchMil = options.minViaPitchMil || viaOD + 10;
  const marginMil = options.marginMil || 60;
  const boardW = options.boardWidthMil || 4173;
  const boardH = options.boardHeightMil || 3071;
  const net = options.net || "GND";
  const layers = options.layers || [1, 15, 16, 2];

  const obsLines = (obstacles.lines || []).filter(
    (l) => l && layers.includes(l.layer) && l.net !== net
  );
  const obsVias = (obstacles.vias || []).filter(Boolean);
  const obsPads = (obstacles.pads || []).filter(Boolean);

  const accepted = [];
  const rejected = [];

  for (const cand of candidates || []) {
    const vx = cand.x;
    const vy = cand.y;
    let reason = null;

    if (vx < marginMil || vx > boardW - marginMil || vy < marginMil || vy > boardH - marginMil) {
      reason = "board_edge_margin";
    }

    if (!reason) {
      for (const l of obsLines) {
        if (
          distPointToSegment(vx, vy, l.startX, l.startY, l.endX, l.endY) <
          viaR + (l.lineWidth || 7) / 2 + clearanceMil
        ) {
          reason = "foreign_track";
          break;
        }
      }
    }

    if (!reason) {
      for (const v of [...obsVias, ...accepted]) {
        const minDist = v.net === net ? Math.min(minViaPitchMil, viaOD + 4) : minViaPitchMil;
        if (Math.hypot(vx - v.x, vy - v.y) < minDist) {
          reason = "existing_via";
          break;
        }
      }
    }

    if (!reason) {
      for (const p of obsPads) {
        if (p.layer === 12) {
          // Always stay well clear of through-hole pads/drills (even same-net mounting holes)
          if (distPointToPadBox(vx, vy, p) < viaR + clearanceMil + 8) {
            reason = "through_hole_pad";
            break;
          }
        } else if (p.net !== net) {
          if (distPointToPadBox(vx, vy, p) < viaR + clearanceMil + 2) {
            reason = "foreign_smd_pad";
            break;
          }
        }
      }
    }

    if (reason) rejected.push({ x: vx, y: vy, reason });
    else accepted.push({ x: vx, y: vy, net, diameter: viaOD });
  }

  return { accepted, rejected };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that:
 * 1. Replaces all copper pours with concentric rounded solid GND pours on `[1, 2]` or `[1, 15, 16, 2]`.
 * 2. Places safe grid stitching vias + optional IC thermal pad (`EP`) vias.
 * 3. Spirals outward from any remaining isolated `GND` SMD pads to place conflict-free stitching vias + stubs.
 * 4. Rebuilds all pours and returns live `checkDetailed` + `getRatlines` verification metrics.
 */
function buildPourAndStitchCode(options) {
  const boardW = options.boardWidthMil;
  const boardH = options.boardHeightMil;
  const insetMil = options.insetMil ?? 20;
  const cornerR = options.boardCornerRadiusMil ?? 0;
  const layerCount = options.layerCount === 2 ? 2 : 4;
  const pourLayers =
    layerCount === 4
      ? [
          { id: 1, name: "GND_TOP" },
          { id: 15, name: "GND_INNER1" },
          { id: 16, name: "GND_INNER2" },
          { id: 2, name: "GND_BOT" },
        ]
      : [
          { id: 1, name: "GND_TOP" },
          { id: 2, name: "GND_BOT" },
        ];

  const pourPoly = buildConcentricRectPolygon(boardW, boardH, insetMil, cornerR);
  const payload = JSON.stringify(
    {
      boardW,
      boardH,
      pourPoly,
      pourLayers,
      gridStepX: options.gridStepX || 420,
      gridStepY: options.gridStepY || 380,
      thermalDesignators: options.thermalDesignators || [],
      viaDrillMil: options.viaDrillMil || 12,
      viaDiameterMil: options.viaDiameterMil || 24,
    },
    null,
    2
  );

  return `
const cfg = ${payload};
const activeLayerIds = cfg.pourLayers.map(p => p.id);

// 1. Delete old pours & create concentric rounded solid GND pours
const oldPours = await eda.pcb_PrimitivePour.getAll();
for (const p of (oldPours || [])) {
  const pid = p?.primitiveId || p?.getState_PrimitiveId?.();
  if (pid) await eda.pcb_PrimitivePour.delete(pid);
}

const poly = eda.pcb_MathPolygon.createPolygon(cfg.pourPoly);
const pours = [];
for (const pl of cfg.pourLayers) {
  const p = await eda.pcb_PrimitivePour.create('GND', pl.id, poly, 'solid', false, pl.name, 0, 10, false);
  await p.rebuildCopperRegion();
  pours.push(p);
}

// 2. Gather obstacles across board
const allLines = (await eda.pcb_PrimitiveLine.getAll()).filter(Boolean);
const allVias = (await eda.pcb_PrimitiveVia.getAll()).filter(Boolean);
const allComps = (await eda.pcb_PrimitiveComponent.getAll()).filter(Boolean);
const allPads = [...(await eda.pcb_PrimitivePad.getAll()).filter(Boolean)];
for (const c of allComps) {
  const ps = await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
  for (const p of (ps || [])) if (p && p.primitiveId) allPads.push(p);
}
const padById = Object.fromEntries(allPads.map(p => [p.primitiveId, p]));

function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2-x1, dy = y2-y1, l2 = dx*dx+dy*dy;
  if (l2 < 1e-6) return Math.hypot(px-x1, py-y1);
  const t = Math.max(0, Math.min(1, ((px-x1)*dx+(py-y1)*dy)/l2));
  return Math.hypot(px-(x1+t*dx), py-(y1+t*dy));
}
function padDist(wx, wy, p) {
  let hw = 18, hh = 18;
  if (Array.isArray(p.pad)) {
    const nums = p.pad.filter(x => typeof x === 'number' && x > 0);
    if (nums.length >= 2) { hw = nums[0]/2; hh = nums[1]/2; }
    else if (nums.length === 1) { hw = nums[0]/2; hh = nums[0]/2; }
  }
  const rx = (Math.abs(Number(p.rotation || 0)) % 180 === 90) ? hh : hw;
  const ry = (Math.abs(Number(p.rotation || 0)) % 180 === 90) ? hw : hh;
  return Math.hypot(Math.max(0, Math.abs(wx - p.x) - rx), Math.max(0, Math.abs(wy - p.y) - ry));
}

const addedVias = [];
const vr = cfg.viaDiameterMil / 2;
function isViaClear(vx, vy) {
  if (vx < 65 || vx > cfg.boardW - 65 || vy < 65 || vy > cfg.boardH - 65) return false;
  for (const l of allLines) {
    if (!activeLayerIds.includes(l.layer) || l.net === 'GND') continue;
    if (distSeg(vx, vy, l.startX, l.startY, l.endX, l.endY) < vr + (l.lineWidth || 7)/2 + 7.5) return false;
  }
  for (const v of [...allVias, ...addedVias]) {
    if (Math.hypot(vx - v.x, vy - v.y) < cfg.viaDiameterMil + 10) return false;
  }
  for (const p of allPads) {
    if (p.layer === 12) {
      if (padDist(vx, vy, p) < vr + 15) return false;
    } else if (p.net !== 'GND') {
      if (padDist(vx, vy, p) < vr + 9) return false;
    }
  }
  return true;
}

// 3. Place thermal EP vias + board-wide stitching grid
let gridAdded = 0;
for (const des of cfg.thermalDesignators) {
  const c = allComps.find(x => x.designator === des);
  if (c && isViaClear(c.x, c.y)) {
    await eda.pcb_PrimitiveVia.create('GND', c.x, c.y, cfg.viaDrillMil, cfg.viaDiameterMil);
    addedVias.push({ x: c.x, y: c.y });
    gridAdded++;
  }
}
for (let gx = 280; gx <= cfg.boardW - 280; gx += cfg.gridStepX) {
  for (let gy = 260; gy <= cfg.boardH - 260; gy += cfg.gridStepY) {
    if (isViaClear(gx, gy)) {
      await eda.pcb_PrimitiveVia.create('GND', gx, gy, cfg.viaDrillMil, cfg.viaDiameterMil);
      addedVias.push({ x: gx, y: gy });
      gridAdded++;
    }
  }
}

for (const p of pours) await p.rebuildCopperRegion();

// 4. Spiral-escape any remaining isolated GND SMD pads
const drcMid = await eda.pcb_Drc.checkDetailed({ includeGroups: false });
const openGnd = (drcMid?.violations || []).filter(v => v.errorType === 'No Connection' && padById[v.obj1]?.net === 'GND' && padById[v.obj1]?.layer !== 12);
let padsStitched = 0;
for (const ov of openGnd) {
  const p = padById[ov.obj1];
  let placed = false;
  for (let r = 0; r <= 95 && !placed; r += 6) {
    const steps = r === 0 ? 1 : 12;
    for (let s = 0; s < steps && !placed; s++) {
      const ang = (2 * Math.PI * s) / steps;
      const vx = Math.round((p.x + r * Math.cos(ang)) * 10) / 10;
      const vy = Math.round((p.y + r * Math.sin(ang)) * 10) / 10;
      if (isViaClear(vx, vy)) {
        await eda.pcb_PrimitiveVia.create('GND', vx, vy, cfg.viaDrillMil, cfg.viaDiameterMil);
        if (r >= 2 && (p.layer === 1 || p.layer === 2)) {
          await eda.pcb_PrimitiveLine.create('GND', p.layer, p.x, p.y, vx, vy, 7, false);
        }
        addedVias.push({ x: vx, y: vy });
        padsStitched++;
        placed = true;
      }
    }
  }
}

for (const p of pours) await p.rebuildCopperRegion();
await eda.pcb_Drc.check(true, false, true);
const drcFinal = await eda.pcb_Drc.checkDetailed({ includeGroups: false });
const rl = await eda.pcb_Document.getRatlines(1, 200);
const rlArr = Array.isArray(rl) ? rl : (rl?.ratlines || rl?.items || []);

return {
  poursCreated: pours.length,
  gridAdded,
  padsStitched,
  drcTotal: drcFinal?.violations?.length || 0,
  ratlinesTotal: rlArr.length
};
`.trim();
}

module.exports = {
  planSafeStitchingVias,
  buildPourAndStitchCode,
};
