"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  mmToMil,
  buildConcentricRectPolygon,
  applyJlcpcbRulePatch,
  buildOutlineAndRulesCode,
} = require("../engine/pcb/outline-and-stackup");
const {
  checkConnectorFacingOutward,
  auditAllEdgeConnectors,
} = require("../engine/pcb/edge-orientation-check");
const {
  detectBottomLayerSwapNeeded,
  planLayerSwap,
  buildAutoroute4LayerCode,
} = require("../engine/pcb/autoroute-4layer");
const {
  simplifyCollinearPath,
  routePointToPointGrid,
  buildApplyPatchCode,
} = require("../engine/pcb/grid-dijkstra-patcher");
const {
  planSafeStitchingVias,
  buildPourAndStitchCode,
} = require("../engine/pcb/pour-and-stitch");
const {
  auditSilkscreens,
  planCleanSilkscreens,
  buildApplySilkscreenCode,
} = require("../engine/pcb/silkscreen-organizer");
const {
  planModuleFrames,
  planTiledGridFrames,
  buildModuleFramerCode,
} = require("../engine/sch/module-framer");

test("outline-and-stackup builds top-left Y-up concentric rect polygons and patches 4-layer DRC tables", () => {
  assert.equal(mmToMil(36), 1417.32);
  // 106x78mm = 4173x3071 mil, R=118 mil, inset=20 -> top-left = (20, 3051), w=4133, h=3031, r=98
  const pourPoly = buildConcentricRectPolygon(4173, 3071, 20, 118);
  assert.deepEqual(pourPoly, ["R", 20, 3051, 4133, 3031, 0, 98]);

  const patched = applyJlcpcbRulePatch(
    {
      Spacing: {
        "Safe Spacing": {
          copperThickness1oz: {
            form: { data: { track: { track: 0.1524, boardOutline: 0.254 } } },
          },
        },
      },
      Physics: {
        "Differential Pair": {
          differentialPair: {
            form: { strokeWidthTables: { data: { "1": {} } }, diffPairSpacingTables: { data: { "1": {} } } },
          },
        },
      },
    },
    { layerCount: 4 }
  );

  assert.equal(patched.Spacing["Safe Spacing"].copperThickness1oz.form.data.track.track, 0.1016);
  // boardOutline clearance must NOT be shrunk to 4 mil
  assert.equal(patched.Spacing["Safe Spacing"].copperThickness1oz.form.data.track.boardOutline, 0.254);
  assert.deepEqual(
    Object.keys(patched.Physics["Differential Pair"].differentialPair.form.strokeWidthTables.data).sort(),
    ["1", "15", "16", "2"]
  );

  const invokeCode = buildOutlineAndRulesCode({
    widthMm: 36,
    heightMm: 20,
    cornerRadiusMm: 2,
    layerCount: 2,
    diffPairs: [{ name: "USB_90R", positiveNet: "USB_DP", negativeNet: "USB_DM" }],
  });
  assert.match(invokeCode, /overwriteCurrentRuleConfiguration\(ruleCfg\)/);
});

test("edge-orientation-check detects inward-facing edge connectors and recommends 180-deg flip", () => {
  const boardBox = { minX: 0, maxX: 1417, minY: 0, maxY: 787 };
  // Left-edge USB-C: signal pins at x=229 (> center 155) -> mouth faces LEFT outward!
  const goodUsb = checkConnectorFacingOutward(
    { designator: "J1", x: 155, y: 393, rotation: 270, signalPads: [{ x: 229, y: 380 }, { x: 229, y: 405 }] },
    boardBox,
    "left"
  );
  assert.equal(goodUsb.ok, true);
  assert.equal(goodUsb.facingOutward, true);

  // Reversed USB-C on left edge: signal pins at x=80 (< center 155) -> mouth faces INWARD!
  const badUsb = checkConnectorFacingOutward(
    { designator: "J_BAD", x: 155, y: 393, rotation: 90, signalPads: [{ x: 80, y: 380 }, { x: 80, y: 405 }] },
    boardBox,
    "left"
  );
  assert.equal(badUsb.ok, false);
  assert.equal(badUsb.facingOutward, false);
  assert.equal(badUsb.recommendedRotation, 270);

  const audit = auditAllEdgeConnectors(
    [
      { designator: "J1", x: 155, y: 393, rotation: 270, expectedEdge: "left", signalPads: [{ x: 229, y: 393 }] },
      { designator: "J_BAD", x: 155, y: 393, rotation: 90, expectedEdge: "left", signalPads: [{ x: 80, y: 393 }] },
    ],
    boardBox
  );
  assert.equal(audit.passed, 1);
  assert.equal(audit.failedCount, 1);
});

test("autoroute-4layer detects V4.1.140 L2<->L16 swap defect and strictly preserves non-copper layers", () => {
  assert.equal(detectBottomLayerSwapNeeded({ L1: 0, L2: 0, L15: 0, L16: 35 }), true);
  assert.equal(detectBottomLayerSwapNeeded({ L1: 0, L2: 35, L15: 0, L16: 0 }), false);

  const plan = planLayerSwap([
    { primitiveId: "t1", layer: 1 },
    { primitiveId: "t2", layer: 2 },
    { primitiveId: "t15", layer: 15 },
    { primitiveId: "t16", layer: 16 },
    { primitiveId: "outline", layer: 11 },
    { primitiveId: "silk", layer: 3 },
  ]);
  assert.deepEqual(plan.toB, ["t2"]);
  assert.deepEqual(plan.toA, ["t16"]);
  assert.equal(plan.totalSwaps, 2);

  const code = buildAutoroute4LayerCode({ layerCount: 4 });
  assert.match(code, /skipNets/);
  assert.match(code, /swappedL2ToL16/);
});

test("grid-dijkstra-patcher routes around a blocking Layer-1 wall using a via onto Layer-16 and simplifies segments", () => {
  assert.deepEqual(
    simplifyCollinearPath([
      [0, 0],
      [10, 0],
      [20, 0],
      [20, 10],
      [20, 20],
    ]),
    [
      [0, 0],
      [20, 0],
      [20, 20],
    ]
  );

  // Full vertical wall of foreign tracks across Layer 1 at x=150 (y=0..300), forcing a layer jump via to Layer 16!
  const result = routePointToPointGrid({
    net: "5V_SYS",
    layers: [1, 15, 16, 2],
    box: { x0: 50, y0: 50, x1: 250, y1: 250 },
    stepMil: 10,
    trackWidthMil: 6,
    clearanceMil: 5,
    viaDiameterMil: 24,
    start: { x: 80, y: 150, layer: 1 },
    goal: { x: 220, y: 150, layer: 1 },
    obstacles: {
      lines: [
        { net: "SIG_BLOCK", layer: 1, lineWidth: 10, startX: 150, startY: 0, endX: 150, endY: 300 },
      ],
      vias: [],
      pads: [],
    },
  });

  assert.equal(result.ok, true);
  assert.ok(result.vias.length >= 2, "Must drop at least 2 vias to jump under Layer-1 wall and return to Layer 1");
  assert.ok(result.segments.some((s) => s.layer !== 1), "Must route across an inner/bottom layer");

  const applyCode = buildApplyPatchCode(result);
  assert.match(applyCode, /pcb_PrimitiveVia\.create/);
  assert.match(applyCode, /rebuildCopperRegion/);
});

test("pour-and-stitch rejects candidates colliding with foreign tracks or through-hole drills and accepts open spots", () => {
  const plan = planSafeStitchingVias(
    [
      { x: 20, y: 200 },   // rejected: board_edge_margin
      { x: 200, y: 200 },  // rejected: foreign_track
      { x: 400, y: 400 },  // rejected: through_hole_pad
      { x: 600, y: 600 },  // accepted!
    ],
    {
      lines: [{ net: "3V3", layer: 1, lineWidth: 10, startX: 180, startY: 200, endX: 220, endY: 200 }],
      vias: [],
      pads: [{ net: "GND", layer: 12, x: 400, y: 400, hw: 40, hh: 40 }],
    },
    { boardWidthMil: 1417, boardHeightMil: 787, layers: [1, 2] }
  );

  assert.equal(plan.accepted.length, 1);
  assert.equal(plan.accepted[0].x, 600);
  assert.equal(plan.rejected.length, 3);
  assert.deepEqual(
    plan.rejected.map((r) => r.reason),
    ["board_edge_margin", "foreign_track", "through_hole_pad"]
  );

  const code = buildPourAndStitchCode({
    boardWidthMil: 4173,
    boardHeightMil: 3071,
    boardCornerRadiusMil: 118,
    layerCount: 4,
    thermalDesignators: ["U1", "U2"],
  });
  assert.match(code, /GND_INNER1/);
  assert.match(code, /rebuildCopperRegion/);
});

test("module-framer computes schematic dashed module boxes and title coordinates cleanly", () => {
  const frames = planModuleFrames([
    {
      title: "1. USB Type-C 输入接口",
      color: "#2B6CB0",
      components: [{ x: 180, y: 500 }],
    },
    {
      title: "2. 电源稳压模块",
      color: "#C53030",
      components: [{ x: 350, y: 650 }, { x: 880, y: 650 }],
    },
  ]);

  assert.equal(frames.length, 2);
  assert.equal(frames[0].topLeftX, 115);
  assert.equal(frames[0].topLeftY, 595);
  assert.ok(frames[1].width > 600);

  // Verify tiled "field-grid" alignment: identical left/right outer edges & uniform 15-unit gutters
  const tiled = planTiledGridFrames(
    [
      { height: 160, cells: [{ title: "0. Spec", weight: 1 }, { title: "1. Power", weight: 3 }] },
      { height: 200, cells: [{ title: "2. USB", weight: 1 }, { title: "3. ESD", weight: 1 }, { title: "4. Bridge", weight: 2 }] },
    ],
    { leftX: 70, rightX: 1100, topY: 765, gutter: 15 }
  );
  assert.equal(tiled.length, 5);
  assert.equal(tiled[0].topLeftX, 70);
  assert.equal(tiled[1].topLeftX + tiled[1].width, 1100);
  assert.equal(tiled[2].topLeftX, 70);
  assert.equal(tiled[4].topLeftX + tiled[4].width, 1100);
  assert.equal(tiled[0].topLeftY - tiled[0].height - tiled[2].topLeftY, 15);

  const code = buildModuleFramerCode(frames);
  assert.match(code, /sch_PrimitiveRectangle\.create/);
  assert.match(code, /sch_PrimitiveText\.create/);
  assert.match(code, /sch_Drc\.check\(true, false, false\)/);
});

test("silkscreen-organizer detects out-of-board / overlapping labels and places clean horizontal in-board labels", () => {
  const boardBox = { minX: 0, maxX: 1417, minY: 0, maxY: 787 };
  const comps = [
    { designator: "U3", bbox: { minX: 652, maxX: 981, minY: 533, maxY: 757 } },
    { designator: "R1", bbox: { minX: 334, maxX: 366, minY: 68, maxY: 162 } },
    { designator: "R2", bbox: { minX: 419, maxX: 451, minY: 68, maxY: 162 } },
  ];

  // Old buggy silkscreens: U3 outside top edge (y=784), R1 overlapping its own pads (y=115)
  const badAudit = auditSilkscreens(
    [
      { designator: "U3", x: 700, y: 784, fontSize: 45 },
      { designator: "R1", x: 350, y: 115, fontSize: 45 },
    ],
    comps.map((c) => ({ label: c.designator, ...c.bbox })),
    boardBox
  );
  assert.equal(badAudit.issueCount, 2);
  assert.ok(badAudit.issues[0].reasons.includes("outside_board_margin"));
  assert.ok(badAudit.issues[1].reasons.some((r) => r.startsWith("overlaps_")));

  // Planned clean silkscreens: ALL 3 must be clean, horizontal, inside board, zero overlap!
  const planned = planCleanSilkscreens(comps, [], boardBox, { fontSizeMil: 30, lineWidthMil: 5 });
  assert.equal(planned.cleanCount, 3);
  const reAudit = auditSilkscreens(
    planned.placements,
    comps.map((c) => ({ label: c.designator, ...c.bbox })),
    boardBox
  );
  assert.equal(reAudit.issueCount, 0);

  const applyCode = buildApplySilkscreenCode(planned.placements);
  assert.match(applyCode, /pcb_PrimitiveAttribute\.modify/);
});
