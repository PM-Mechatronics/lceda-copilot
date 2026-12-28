"use strict";

/**
 * Multi-Layer (2L / 4L) 8-Direction Local Grid Dijkstra Patcher
 *
 * Used to deterministically close the final stubborn airwires after global autorouting
 * (such as fine-pitch Type-C / LQFP escapes or isolated ground islands) with 100% geometric
 * obstacle avoidance across tracks, vias, and rotated SMD/TH pad bounding boxes.
 */

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distPointToPadBox(wx, wy, pad) {
  let hw = pad.hw ?? 16;
  let hh = pad.hh ?? 16;
  if (Array.isArray(pad.pad)) {
    const nums = pad.pad.filter((x) => typeof x === "number" && x > 0);
    if (nums.length >= 2) {
      hw = nums[0] / 2;
      hh = nums[1] / 2;
    } else if (nums.length === 1) {
      hw = nums[0] / 2;
      hh = nums[0] / 2;
    }
  }
  const rot = Math.abs(Number(pad.rotation || 0)) % 180;
  const rx = rot === 90 ? hh : hw;
  const ry = rot === 90 ? hw : hh;
  const dx = Math.max(0, Math.abs(wx - pad.x) - rx);
  const dy = Math.max(0, Math.abs(wy - pad.y) - ry);
  return Math.hypot(dx, dy);
}

/**
 * Removes intermediate collinear points along a piecewise-linear path.
 */
function simplifyCollinearPath(pts) {
  if (!Array.isArray(pts) || pts.length <= 2) return pts || [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dy2 = c[1] - b[1];
    if (Math.abs(dx1 * dy2 - dy1 * dx2) < 1e-3 && dx1 * dx2 + dy1 * dy2 >= 0) {
      continue;
    }
    out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Pure multi-layer 8-direction (orthogonal + 45-degree) bucket-queue Dijkstra router.
 *
 * @param {{
 *   net: string,
 *   layers: number[],
 *   box: { x0: number, y0: number, x1: number, y1: number },
 *   stepMil?: number,
 *   trackWidthMil?: number,
 *   clearanceMil?: number,
 *   viaDiameterMil?: number,
 *   viaCost?: number,
 *   start: { x: number, y: number, layer: number },
 *   goal: { x: number, y: number, layer: number },
 *   obstacles?: {
 *     lines?: Array<{ net?: string, layer: number, lineWidth?: number, startX: number, startY: number, endX: number, endY: number }>,
 *     vias?: Array<{ net?: string, x: number, y: number, diameter?: number }>,
 *     pads?: Array<{ net?: string, layer: number, x: number, y: number, hw?: number, hh?: number, pad?: any[], rotation?: number }>
 *   }
 * }} config
 */
function routePointToPointGrid(config) {
  const {
    net,
    layers,
    box,
    stepMil = 6,
    trackWidthMil = 6,
    clearanceMil = 5,
    viaDiameterMil = 24,
    viaCost = 20,
    start,
    goal,
  } = config;

  const obsLines = (config.obstacles?.lines || []).filter((l) => l && l.net !== net);
  const obsVias = (config.obstacles?.vias || []).filter((v) => v && v.net !== net);
  const obsPads = (config.obstacles?.pads || []).filter((p) => p && p.net !== net);

  const layerCount = layers.length;
  const startLi = layers.indexOf(start.layer);
  const goalLi = layers.indexOf(goal.layer);
  if (startLi < 0 || goalLi < 0) {
    throw new Error("Start or goal layer is not in `layers` list");
  }

  const W = Math.floor((box.x1 - box.x0) / stepMil) + 1;
  const H = Math.floor((box.y1 - box.y0) / stepMil) + 1;
  const sx = Math.max(0, Math.min(W - 1, Math.round((start.x - box.x0) / stepMil)));
  const sy = Math.max(0, Math.min(H - 1, Math.round((start.y - box.y0) / stepMil)));
  const tx = Math.max(0, Math.min(W - 1, Math.round((goal.x - box.x0) / stepMil)));
  const ty = Math.max(0, Math.min(H - 1, Math.round((goal.y - box.y0) / stepMil)));

  const halfW = trackWidthMil / 2;
  const viaR = viaDiameterMil / 2;

  const N = W * H * layerCount;
  const freeCache = new Int8Array(N).fill(-1);
  const viaCache = new Int8Array(W * H).fill(-1);

  function cellFree(cx, cy, li) {
    const idx = (li * H + cy) * W + cx;
    if (freeCache[idx] !== -1) return freeCache[idx] === 1;
    const wx = box.x0 + cx * stepMil;
    const wy = box.y0 + cy * stepMil;
    const layer = layers[li];

    let ok = true;
    for (const l of obsLines) {
      if (l.layer !== layer) continue;
      if (
        distPointToSegment(wx, wy, l.startX, l.startY, l.endX, l.endY) <
        halfW + (l.lineWidth || 7) / 2 + clearanceMil
      ) {
        ok = false;
        break;
      }
    }
    if (ok) {
      for (const v of obsVias) {
        const rv = (v.diameter || 24) / 2;
        if (Math.hypot(wx - v.x, wy - v.y) < halfW + rv + clearanceMil) {
          ok = false;
          break;
        }
      }
    }
    if (ok) {
      for (const p of obsPads) {
        if (p.layer !== layer && p.layer !== 12) continue;
        if (distPointToPadBox(wx, wy, p) < halfW + clearanceMil) {
          ok = false;
          break;
        }
      }
    }
    freeCache[idx] = ok ? 1 : 0;
    return ok;
  }

  function viaFree(cx, cy) {
    const idx = cy * W + cx;
    if (viaCache[idx] !== -1) return viaCache[idx] === 1;
    const wx = box.x0 + cx * stepMil;
    const wy = box.y0 + cy * stepMil;

    let ok = true;
    for (const l of obsLines) {
      if (!layers.includes(l.layer)) continue;
      if (
        distPointToSegment(wx, wy, l.startX, l.startY, l.endX, l.endY) <
        viaR + (l.lineWidth || 7) / 2 + clearanceMil
      ) {
        ok = false;
        break;
      }
    }
    if (ok) {
      for (const v of obsVias) {
        const rv = (v.diameter || 24) / 2;
        if (Math.hypot(wx - v.x, wy - v.y) < viaR + rv + clearanceMil + 1) {
          ok = false;
          break;
        }
      }
    }
    if (ok) {
      for (const p of obsPads) {
        if (distPointToPadBox(wx, wy, p) < viaR + clearanceMil + (p.layer === 12 ? 3 : 0)) {
          ok = false;
          break;
        }
      }
    }
    viaCache[idx] = ok ? 1 : 0;
    return ok;
  }

  const dist = new Int32Array(N).fill(1e9);
  const prev = new Int32Array(N).fill(-1);
  const sIdx = (startLi * H + sy) * W + sx;
  const gIdx = (goalLi * H + ty) * W + tx;
  dist[sIdx] = 0;

  const buckets = [];
  const pushB = (c, u) => {
    if (!buckets[c]) buckets[c] = [];
    buckets[c].push(u);
  };
  pushB(0, sIdx);

  // 8-direction moves: orthogonal cost = 2, diagonal (45-deg) cost = 3 (~sqrt(2)*2)
  const dirs = [
    [1, 0, 2],
    [-1, 0, 2],
    [0, 1, 2],
    [0, -1, 2],
    [1, 1, 3],
    [1, -1, 3],
    [-1, 1, 3],
    [-1, -1, 3],
  ];

  let found = false;
  let explored = 0;
  const maxCost = config.maxCost || 6000;

  for (let cost = 0; cost < maxCost && !found; cost++) {
    const b = buckets[cost];
    if (!b) continue;
    for (let i = 0; i < b.length; i++) {
      const u = b[i];
      if (dist[u] !== cost) continue;
      explored++;
      if (u === gIdx) {
        found = true;
        break;
      }

      const li = Math.floor(u / (W * H));
      const rem = u - li * W * H;
      const cy = Math.floor(rem / W);
      const cx = rem - cy * W;

      for (const [dx, dy, dc] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const v = (li * H + ny) * W + nx;
        const ncost = cost + dc;
        if (ncost >= dist[v]) continue;
        if (v === gIdx || cellFree(nx, ny, li)) {
          dist[v] = ncost;
          prev[v] = u;
          pushB(ncost, v);
        }
      }

      if (layerCount > 1 && viaFree(cx, cy)) {
        for (let nli = 0; nli < layerCount; nli++) {
          if (nli === li) continue;
          const v = (nli * H + cy) * W + cx;
          const ncost = cost + viaCost;
          if (ncost >= dist[v]) continue;
          if (v === gIdx || cellFree(cx, cy, nli)) {
            dist[v] = ncost;
            prev[v] = u;
            pushB(ncost, v);
          }
        }
      }
    }
  }

  if (!found) {
    return { ok: false, explored, segments: [], vias: [] };
  }

  // Reconstruct node chain and split into simplified per-layer segments + layer-change vias
  const nodes = [];
  for (let cur = gIdx; cur !== -1; cur = prev[cur]) {
    const li = Math.floor(cur / (W * H));
    const rem = cur - li * W * H;
    const cy = Math.floor(rem / W);
    const cx = rem - cy * W;
    nodes.push({ layer: layers[li], x: box.x0 + cx * stepMil, y: box.y0 + cy * stepMil });
  }
  nodes.reverse();
  nodes[0].x = start.x;
  nodes[0].y = start.y;
  nodes[nodes.length - 1].x = goal.x;
  nodes[nodes.length - 1].y = goal.y;

  const segments = [];
  const vias = [];
  let run = [nodes[0]];

  const flushRun = (r) => {
    const pts = simplifyCollinearPath(r.map((n) => [n.x, n.y]));
    for (let j = 0; j < pts.length - 1; j++) {
      segments.push({
        net,
        layer: r[0].layer,
        startX: pts[j][0],
        startY: pts[j][1],
        endX: pts[j + 1][0],
        endY: pts[j + 1][1],
        lineWidth: trackWidthMil,
      });
    }
  };

  for (let i = 1; i < nodes.length; i++) {
    if (nodes[i].layer === nodes[i - 1].layer) {
      run.push(nodes[i]);
    } else {
      flushRun(run);
      vias.push({ net, x: nodes[i].x, y: nodes[i].y, diameter: viaDiameterMil });
      run = [nodes[i]];
    }
  }
  flushRun(run);

  return {
    ok: true,
    cost: dist[gIdx],
    explored,
    segments,
    vias,
  };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that writes pre-computed
 * Dijkstra segments & vias onto the PCB canvas and rebuilds all copper pours.
 */
function buildApplyPatchCode(routeResult, viaDrillMil = 12, viaDiameterMil = 24) {
  const payload = JSON.stringify(
    {
      segments: routeResult.segments || [],
      vias: routeResult.vias || [],
      viaDrillMil,
      viaDiameterMil,
    },
    null,
    2
  );

  return `
const patch = ${payload};
for (const seg of patch.segments) {
  await eda.pcb_PrimitiveLine.create(seg.net, seg.layer, seg.startX, seg.startY, seg.endX, seg.endY, seg.lineWidth, false);
}
for (const v of patch.vias) {
  await eda.pcb_PrimitiveVia.create(v.net, v.x, v.y, patch.viaDrillMil, v.diameter || patch.viaDiameterMil);
}
const pours = await eda.pcb_PrimitivePour.getAll();
for (const p of (pours || [])) {
  if (p && typeof p.rebuildCopperRegion === 'function') await p.rebuildCopperRegion();
}
const drc = await eda.pcb_Drc.checkDetailed({ includeGroups: false });
const rl = await eda.pcb_Document.getRatlines(1, 200);
const rlArr = Array.isArray(rl) ? rl : (rl?.ratlines || rl?.items || []);
return {
  segmentsCreated: patch.segments.length,
  viasCreated: patch.vias.length,
  drcTotal: drc?.violations?.length || 0,
  ratlinesTotal: rlArr.length
};
`.trim();
}

module.exports = {
  distPointToSegment,
  distPointToPadBox,
  simplifyCollinearPath,
  routePointToPointGrid,
  buildApplyPatchCode,
};
