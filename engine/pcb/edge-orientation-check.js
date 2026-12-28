"use strict";

/**
 * Edge Connector Outward-Orientation Mathematical Auditor
 *
 * Different LCSC connector footprints (USB Type-C, USB-A, XT30, XH2.54-WT, GH1.25)
 * use inconsistent 0-degree reference orientations. Rather than guessing rotation angles,
 * this auditor mathematically verifies that the signal-pin centroid lies INWARD from the
 * component center relative to the target board edge (meaning the mating mouth faces OUTWARD).
 */

/**
 * Checks a single edge connector's outward orientation and board-boundary containment.
 *
 * @param {{ designator: string, x: number, y: number, rotation: number, signalPads: Array<{x: number, y: number}>, allPads?: Array<{x: number, y: number}> }} connector
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} boardBox
 * @param {'left' | 'right' | 'top' | 'bottom'} expectedEdge
 */
function checkConnectorFacingOutward(connector, boardBox, expectedEdge) {
  const sigPads = connector.signalPads || [];
  if (sigPads.length === 0) {
    return {
      designator: connector.designator,
      expectedEdge,
      ok: false,
      reason: "No signal pads supplied for orientation check",
    };
  }

  const avgX = sigPads.reduce((s, p) => s + p.x, 0) / sigPads.length;
  const avgY = sigPads.reduce((s, p) => s + p.y, 0) / sigPads.length;
  const dx = avgX - connector.x;
  const dy = avgY - connector.y;

  // Signal tail pins must sit INWARD from component center so the plug mouth opens OUTWARD
  let facingOutward = false;
  let inwardOffsetMil = 0;

  switch (expectedEdge) {
    case "left":
      inwardOffsetMil = dx;
      facingOutward = dx > 5;
      break;
    case "right":
      inwardOffsetMil = -dx;
      facingOutward = dx < -5;
      break;
    case "bottom":
      inwardOffsetMil = dy;
      facingOutward = dy > 5;
      break;
    case "top":
      inwardOffsetMil = -dy;
      facingOutward = dy < -5;
      break;
    default:
      throw new Error(`Invalid expectedEdge "${expectedEdge}". Use left|right|top|bottom.`);
  }

  // Check if any pad protrudes outside the board outline
  const padsToCheck = connector.allPads || sigPads;
  const outOfBounds = padsToCheck.some(
    (p) =>
      p.x < boardBox.minX ||
      p.x > boardBox.maxX ||
      p.y < boardBox.minY ||
      p.y > boardBox.maxY
  );

  const recommendedRotation = facingOutward
    ? connector.rotation
    : (Number(connector.rotation || 0) + 180) % 360;

  return {
    designator: connector.designator,
    expectedEdge,
    facingOutward,
    inwardOffsetMil: Math.round(inwardOffsetMil * 10) / 10,
    outOfBounds,
    ok: facingOutward && !outOfBounds,
    currentRotation: connector.rotation,
    recommendedRotation,
  };
}

/**
 * Audits a batch of edge connectors against the board bounding box.
 */
function auditAllEdgeConnectors(connectors, boardBox) {
  const results = connectors.map((c) =>
    checkConnectorFacingOutward(c, boardBox, c.expectedEdge)
  );
  return {
    total: results.length,
    passed: results.filter((r) => r.ok).length,
    failedCount: results.filter((r) => !r.ok).length,
    failed: results.filter((r) => !r.ok),
    results,
  };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that audits specified edge connectors
 * and optionally auto-flips any inward-facing connector by 180 degrees.
 */
function buildOrientationAuditCode(specs, boardBox, autoFix = false) {
  const payload = JSON.stringify({ specs, boardBox, autoFix }, null, 2);
  return `
const cfg = ${payload};
const comps = await eda.pcb_PrimitiveComponent.getAll();
const byDes = Object.fromEntries(comps.map(c => [c.designator, c]));
const report = [];

for (const item of cfg.specs) {
  const c = byDes[item.designator];
  if (!c) {
    report.push({ designator: item.designator, ok: false, reason: 'Component not found' });
    continue;
  }
  const pads = await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.primitiveId);
  const sigPads = (pads || []).filter(p => p && p.net && p.net !== 'GND' && p.layer !== 12);
  const refPads = sigPads.length > 0 ? sigPads : (pads || []);
  const avgX = refPads.reduce((s, p) => s + p.x, 0) / Math.max(1, refPads.length);
  const avgY = refPads.reduce((s, p) => s + p.y, 0) / Math.max(1, refPads.length);
  const dx = avgX - c.x, dy = avgY - c.y;

  let facingOutward = false;
  if (item.expectedEdge === 'left') facingOutward = dx > 5;
  else if (item.expectedEdge === 'right') facingOutward = dx < -5;
  else if (item.expectedEdge === 'bottom') facingOutward = dy > 5;
  else if (item.expectedEdge === 'top') facingOutward = dy < -5;

  let fixed = false;
  if (!facingOutward && cfg.autoFix) {
    const newRot = (Number(c.rotation || 0) + 180) % 360;
    await eda.pcb_PrimitiveComponent.modify(c.primitiveId, { rotation: newRot });
    fixed = true;
  }

  report.push({
    designator: item.designator,
    expectedEdge: item.expectedEdge,
    facingOutward,
    dx: Math.round(dx),
    dy: Math.round(dy),
    fixed
  });
}

return { total: report.length, inwardCount: report.filter(r => !r.facingOutward).length, report };
`.trim();
}

module.exports = {
  checkConnectorFacingOutward,
  auditAllEdgeConnectors,
  buildOrientationAuditCode,
};
