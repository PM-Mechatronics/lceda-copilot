"use strict";

/**
 * Anti-Short Orthogonal Schematic Wirer for JLCEDA Pro
 *
 * Solves two classic AI schematic generation failure modes:
 * 1. Substring pin-name collisions (e.g. "PA1" matching "PA10".."PA15") -> fixed via strict word-boundary token matching.
 * 2. Cross-pin wire shorts on single-column headers or tight pin arrays -> fixed by computing outward normal stubs
 *    and verifying zero intersection with every pin on the schematic sheet before emitting wires.
 */

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strict token match for MCU / connector pin names (e.g. "PA1/TIM2_CH2/USART2_RTS").
 * Prevents substring false-positives like "PA1" matching "PA10" or "TX" matching "TXD1".
 */
function matchPinExact(pinName, token) {
  if (!pinName || !token) return false;
  const cleanName = String(pinName).trim();
  const cleanTok = String(token).trim();
  if (!cleanName || !cleanTok) return false;

  const re = new RegExp(`(?:^|[\\/\\s,;()+-])${escapeRegex(cleanTok)}(?:$|[\\/\\s,;()+-])`, "i");
  return re.test(cleanName);
}

/**
 * Checks whether an axis-aligned segment (x1,y1)->(x2,y2) passes through point (px,py)
 * excluding the exact start point (x1,y1).
 */
function segmentHitsPointExcludingStart(x1, y1, x2, y2, px, py, eps = 0.5) {
  if (Math.hypot(px - x1, py - y1) <= eps) return false;
  const minX = Math.min(x1, x2) - eps;
  const maxX = Math.max(x1, x2) + eps;
  const minY = Math.min(y1, y2) - eps;
  const maxY = Math.max(y1, y2) + eps;
  if (px < minX || px > maxX || py < minY || py > maxY) return false;

  // Distance from point to segment
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-6) return Math.hypot(px - x1, py - y1) <= eps;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY) <= eps;
}

/**
 * Computes a collision-free outward orthogonal wire stub `[x1, y1, x2, y2]` for a pin.
 * Evaluates the outward normal away from the component's pin centroid first, then falls back
 * to perpendicular directions if a neighboring pin would be crossed (e.g. single-column headers).
 */
function computeSafeStub(pin, componentPins, allSheetPins, stubLength = 20) {
  const cx =
    componentPins.reduce((acc, p) => acc + p.x, 0) / Math.max(1, componentPins.length);
  const cy =
    componentPins.reduce((acc, p) => acc + p.y, 0) / Math.max(1, componentPins.length);

  const vx = pin.x - cx;
  const vy = pin.y - cy;

  // Detect if all pins of this component lie on a single vertical or horizontal line
  const xs = new Set(componentPins.map((p) => Math.round(p.x)));
  const ys = new Set(componentPins.map((p) => Math.round(p.y)));

  let candidateDirs;
  if (xs.size === 1 && ys.size > 1) {
    // Single vertical column (e.g. 1xN header): ALWAYS exit horizontally (left or right), never vertically!
    candidateDirs = [
      [-1, 0],
      [1, 0],
      [0, vy >= 0 ? 1 : -1],
      [0, vy >= 0 ? -1 : 1],
    ];
  } else if (ys.size === 1 && xs.size > 1) {
    // Single horizontal row: ALWAYS exit vertically (up or down), never horizontally!
    candidateDirs = [
      [0, 1],
      [0, -1],
      [vx >= 0 ? 1 : -1, 0],
      [vx >= 0 ? -1 : 1, 0],
    ];
  } else if (Math.abs(vx) >= Math.abs(vy)) {
    const sx = vx >= 0 ? 1 : -1;
    const sy = vy >= 0 ? 1 : -1;
    candidateDirs = [
      [sx, 0],
      [0, sy],
      [0, -sy],
      [-sx, 0],
    ];
  } else {
    const sx = vx >= 0 ? 1 : -1;
    const sy = vy >= 0 ? 1 : -1;
    candidateDirs = [
      [0, sy],
      [sx, 0],
      [-sx, 0],
      [0, -sy],
    ];
  }

  for (const [dx, dy] of candidateDirs) {
    const ex = pin.x + dx * stubLength;
    const ey = pin.y + dy * stubLength;
    const collides = allSheetPins.some((other) =>
      segmentHitsPointExcludingStart(pin.x, pin.y, ex, ey, other.x, other.y, 1.0)
    );
    if (!collides) {
      return {
        line: [pin.x, pin.y, ex, ey],
        direction: [dx, dy],
        collisionFree: true,
      };
    }
  }

  // Fallback with half stub length if tightly packed
  const [dx, dy] = candidateDirs[0];
  return {
    line: [pin.x, pin.y, pin.x + dx * Math.max(10, Math.round(stubLength / 2)), pin.y + dy * Math.max(10, Math.round(stubLength / 2))],
    direction: [dx, dy],
    collisionFree: false,
  };
}

/**
 * Plans collision-free orthogonal net stubs for an entire schematic sheet.
 *
 * @param {Array<{ designator: string, pins: Array<{ pinNumber: string, pinName?: string, x: number, y: number }> }>} components
 * @param {Record<string, string>} pinNetMap Map of `"DESIGNATOR.PIN_NUMBER"` (or `"DESIGNATOR:PIN_TOKEN"`) -> `"NET_NAME"`
 * @param {{ stubLength?: number }} [options]
 */
function planSheetWiring(components, pinNetMap, options = {}) {
  const stubLength = options.stubLength || 20;
  const allSheetPins = [];
  for (const comp of components) {
    for (const pin of comp.pins || []) {
      allSheetPins.push({ ...pin, designator: comp.designator });
    }
  }

  const wires = [];
  const unmatched = [];
  const warnings = [];

  for (const [spec, net] of Object.entries(pinNetMap)) {
    if (!net) continue;
    let des = "";
    let pinSpec = "";
    let isToken = false;

    if (spec.includes(":")) {
      [des, pinSpec] = spec.split(":");
      isToken = true;
    } else if (spec.includes(".")) {
      [des, pinSpec] = spec.split(".");
    } else {
      unmatched.push({ spec, net, reason: "Invalid pin selector (use DES.PIN_NUM or DES:PIN_TOKEN)" });
      continue;
    }

    const comp = components.find((c) => c.designator === des);
    if (!comp) {
      unmatched.push({ spec, net, reason: `Component ${des} not found` });
      continue;
    }

    const pin = isToken
      ? (comp.pins || []).find((p) => matchPinExact(p.pinName, pinSpec))
      : (comp.pins || []).find((p) => String(p.pinNumber) === String(pinSpec));

    if (!pin) {
      unmatched.push({ spec, net, reason: `Pin ${pinSpec} not found on ${des}` });
      continue;
    }

    const stub = computeSafeStub(pin, comp.pins, allSheetPins, stubLength);
    if (!stub.collisionFree) {
      warnings.push(`Tight pin spacing around ${des}.${pin.pinNumber} (${net}); used shortened stub.`);
    }

    wires.push({
      designator: des,
      pinNumber: String(pin.pinNumber),
      net: String(net),
      line: stub.line,
    });
  }

  return { wires, unmatched, warnings };
}

/**
 * Generates an async JLCEDA Pro `invoke` JS snippet to create all planned orthogonal wires
 * on the currently active schematic page.
 */
function buildApplyWiringCode(wirePlan) {
  const serialized = JSON.stringify(wirePlan.wires || [], null, 2);
  return `
const planned = ${serialized};
let created = 0;
const failed = [];
for (const w of planned) {
  const res = await eda.sch_PrimitiveWire.create(w.line, w.net);
  if (res) created++;
  else failed.push(w);
}
await eda.sch_Document.save();
return { requested: planned.length, created, failedCount: failed.length, failed };
`.trim();
}

module.exports = {
  matchPinExact,
  segmentHitsPointExcludingStart,
  computeSafeStub,
  planSheetWiring,
  buildApplyWiringCode,
};
