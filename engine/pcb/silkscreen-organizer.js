"use strict";

/**
 * PCB Silkscreen Anti-Collision & In-Board Organizer for JLCEDA Pro (V4.1.140+)
 *
 * Ensures every component's Designator silkscreen on a PCB satisfies 4 strict manufacturing rules:
 * 1. Strictly INSIDE the board outline (never protruding outside board edges).
 * 2. Directly BESIDE its owning component (never overlapping pads, bodies, or mounting holes).
 * 3. Zero overlap between adjacent silkscreen labels.
 * 4. Uniform readable orientation (0° horizontal) and JLCPCB-compliant stroke width (>= 5 mil).
 */

function boxesOverlap(a, b, margin = 0) {
  return !(
    a.maxX + margin <= b.minX ||
    a.minX - margin >= b.maxX ||
    a.maxY + margin <= b.minY ||
    a.minY - margin >= b.maxY
  );
}

function estimateLabelBox(text, cx, cy, fontSize = 30) {
  const chars = Math.max(2, String(text || "").length);
  const w = chars * fontSize * 0.72;
  const h = fontSize;
  return {
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
  };
}

/**
 * Audits existing silkscreen placements for out-of-board, pad/body overlap, or label-to-label collision.
 */
function auditSilkscreens(items, obstacles, boardBox, options = {}) {
  const edgeMargin = options.edgeMarginMil ?? 25;
  const issues = [];
  const labelBoxes = [];

  for (const item of items || []) {
    const box = estimateLabelBox(item.designator, item.x, item.y, item.fontSize || 30);
    const reasons = [];

    if (
      box.minX < boardBox.minX + edgeMargin ||
      box.maxX > boardBox.maxX - edgeMargin ||
      box.minY < boardBox.minY + edgeMargin ||
      box.maxY > boardBox.maxY - edgeMargin
    ) {
      reasons.push("outside_board_margin");
    }

    for (const obs of obstacles || []) {
      if (boxesOverlap(box, obs, 4)) {
        reasons.push(`overlaps_${obs.label || "obstacle"}`);
        break;
      }
    }

    for (const prev of labelBoxes) {
      if (boxesOverlap(box, prev.box, 4)) {
        reasons.push(`overlaps_label_${prev.designator}`);
        break;
      }
    }

    labelBoxes.push({ designator: item.designator, box });
    if (reasons.length > 0) {
      issues.push({ designator: item.designator, x: item.x, y: item.y, reasons });
    }
  }

  return {
    total: (items || []).length,
    cleanCount: (items || []).length - issues.length,
    issueCount: issues.length,
    issues,
  };
}

/**
 * Plans clean, collision-free, strictly in-board silkscreen positions beside every component.
 * @param {Array<{designator: string, bbox: {minX: number, maxX: number, minY: number, maxY: number}}>} components
 * @param {Array<{label?: string, minX: number, maxX: number, minY: number, maxY: number}>} extraObstacles
 * @param {{minX: number, maxX: number, minY: number, maxY: number}} boardBox
 */
function planCleanSilkscreens(components, extraObstacles, boardBox, options = {}) {
  const fontSize = options.fontSizeMil ?? 30;
  const lineWidth = options.lineWidthMil ?? 5;
  const edgeMargin = options.edgeMarginMil ?? 25;
  const gap = options.gapMil ?? 14;

  const staticObstacles = [
    ...(components || []).map((c) => ({ label: c.designator, ...c.bbox })),
    ...(extraObstacles || []),
  ];
  const placedLabels = [];
  const placements = [];

  for (const comp of components || []) {
    const cx = (comp.bbox.minX + comp.bbox.maxX) / 2;
    const cy = (comp.bbox.minY + comp.bbox.maxY) / 2;
    const halfH = fontSize / 2;
    const halfW = (Math.max(2, comp.designator.length) * fontSize * 0.72) / 2;

    // Candidate slots around component: Top, Bottom, Left, Right (plus slightly shifted offsets)
    const candidates = [
      { dir: "top", x: cx, y: comp.bbox.maxY + gap + halfH },
      { dir: "bottom", x: cx, y: comp.bbox.minY - gap - halfH },
      { dir: "left", x: comp.bbox.minX - gap - halfW, y: cy },
      { dir: "right", x: comp.bbox.maxX + gap + halfW, y: cy },
      { dir: "top-far", x: cx, y: comp.bbox.maxY + gap * 2 + halfH },
      { dir: "bottom-far", x: cx, y: comp.bbox.minY - gap * 2 - halfH },
      { dir: "left-far", x: comp.bbox.minX - gap * 2 - halfW, y: cy },
      { dir: "right-far", x: comp.bbox.maxX + gap * 2 + halfW, y: cy },
    ];

    let chosen = null;
    for (const cand of candidates) {
      const box = estimateLabelBox(comp.designator, cand.x, cand.y, fontSize);
      const inside =
        box.minX >= boardBox.minX + edgeMargin &&
        box.maxX <= boardBox.maxX - edgeMargin &&
        box.minY >= boardBox.minY + edgeMargin &&
        box.maxY <= boardBox.maxY - edgeMargin;
      if (!inside) continue;

      const hitsObs = staticObstacles.some((obs) => boxesOverlap(box, obs, 3));
      if (hitsObs) continue;

      const hitsLabel = placedLabels.some((lbl) => boxesOverlap(box, lbl.box, 4));
      if (hitsLabel) continue;

      chosen = {
        designator: comp.designator,
        x: Math.round(cand.x),
        y: Math.round(cand.y),
        rotation: 0,
        fontSize,
        lineWidth,
        alignMode: 5,
        dir: cand.dir,
        clean: true,
        box,
      };
      break;
    }

    if (!chosen) {
      const fallback = candidates[0];
      const clampedX = Math.max(
        boardBox.minX + edgeMargin + halfW,
        Math.min(boardBox.maxX - edgeMargin - halfW, fallback.x)
      );
      const clampedY = Math.max(
        boardBox.minY + edgeMargin + halfH,
        Math.min(boardBox.maxY - edgeMargin - halfH, fallback.y)
      );
      chosen = {
        designator: comp.designator,
        x: Math.round(clampedX),
        y: Math.round(clampedY),
        rotation: 0,
        fontSize,
        lineWidth,
        alignMode: 5,
        dir: "clamped-fallback",
        clean: false,
        box: estimateLabelBox(comp.designator, clampedX, clampedY, fontSize),
      };
    }

    placedLabels.push({ designator: comp.designator, box: chosen.box });
    const { box: _drop, ...entry } = chosen;
    placements.push(entry);
  }

  return {
    placements,
    cleanCount: placements.filter((p) => p.clean).length,
    total: placements.length,
  };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script to apply planned silkscreen coordinates
 * via `eda.pcb_PrimitiveAttribute.modify(...)`.
 */
function buildApplySilkscreenCode(placements, options = {}) {
  const layer = options.layer || 3; // Layer 3 = Top Silkscreen
  const payload = JSON.stringify({ placements, layer }, null, 2);

  return `
const cfg = ${payload};
const byDes = Object.fromEntries(cfg.placements.map((p) => [p.designator, p]));
const comps = await eda.pcb_PrimitiveComponent.getAll(undefined, false);
const compIdToDes = new Map(comps.map((c) => [c.getState_PrimitiveId(), c.getState_Designator()]));
const attrs = await eda.pcb_PrimitiveAttribute.getAll();

let updated = 0;
for (const a of attrs) {
  if (a.getState_Key() !== 'Designator') continue;
  const des = compIdToDes.get(a.getState_ParentPrimitiveId()) || a.getState_Value();
  const target = byDes[des];
  if (!target) continue;
  await eda.pcb_PrimitiveAttribute.modify(a.getState_PrimitiveId(), {
    x: target.x,
    y: target.y,
    rotation: target.rotation ?? 0,
    fontSize: target.fontSize ?? 30,
    lineWidth: target.lineWidth ?? 5,
    alignMode: target.alignMode ?? 5,
    valueVisible: true,
    layer: cfg.layer
  });
  updated++;
}
return { updated, requested: cfg.placements.length };
`.trim();
}

module.exports = {
  estimateLabelBox,
  auditSilkscreens,
  planCleanSilkscreens,
  buildApplySilkscreenCode,
};
