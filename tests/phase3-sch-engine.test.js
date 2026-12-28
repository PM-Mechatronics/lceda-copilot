"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  validateBomItem,
  rankSearchCandidates,
  buildPartSearchCode,
} = require("../engine/sch/part-search");
const {
  matchPinExact,
  computeSafeStub,
  planSheetWiring,
  buildApplyWiringCode,
} = require("../engine/sch/ortho-wirer");
const {
  findDuplicateNameWires,
  simplifyBacktrackLine,
  findInconsistentMultiPartAttrs,
  buildErcAutofixCode,
} = require("../engine/sch/erc-autofix");

const REPO_ROOT = path.resolve(__dirname, "..");

test("part-search validates BOM items, ranks exact supplierId first, and injects sysLibUuid", () => {
  assert.equal(validateBomItem({ designator: "U2", supplierId: "C2977777" }).valid, true);
  assert.equal(validateBomItem({ designator: "U2" }).valid, false);

  const ranked = rankSearchCandidates(
    [
      { uuid: "u-generic", name: "CH340N", supplierId: "C9999", footprintName: "DIP-8" },
      { uuid: "u-exact", name: "CH340N", supplierId: "C2977777", footprintName: "SOP-8" },
    ],
    { supplierId: "C2977777", preferredPackage: "SOP-8" }
  );
  assert.equal(ranked[0].uuid, "u-exact");

  const code = buildPartSearchCode([{ designator: "U2", supplierId: "C2977777" }]);
  assert.match(code, /getSystemLibraryUuid/);
  assert.match(code, /C2977777/);
});

test("matchPinExact prevents PA1 from matching PA10 and TX from matching TXD1", () => {
  assert.equal(matchPinExact("PA1/TIM2_CH2/USART2_RTS", "PA1"), true);
  assert.equal(matchPinExact("PA10/USART1_RX", "PA1"), false);
  assert.equal(matchPinExact("PA11/OTG_FS_DM", "PA1"), false);
  assert.equal(matchPinExact("TXD/PA9", "TXD"), true);
  assert.equal(matchPinExact("TXD1/PA9", "TXD"), false);
});

test("ortho-wirer exits perpendicular on single-column headers so adjacent pins never short", () => {
  // 1x6P vertical header at x=500, y=100,110,120,130,140,150
  const headerPins = [1, 2, 3, 4, 5, 6].map((n) => ({
    pinNumber: String(n),
    pinName: String(n),
    x: 500,
    y: 90 + n * 10,
  }));

  for (const pin of headerPins) {
    const stub = computeSafeStub(pin, headerPins, headerPins, 20);
    assert.equal(stub.collisionFree, true);
    // Horizontal exit only (y1 === y2), never vertical across neighboring pins!
    assert.equal(stub.line[1], stub.line[3]);
    assert.notEqual(stub.line[0], stub.line[2]);
  }

  const plan = planSheetWiring(
    [
      { designator: "J2", pins: headerPins },
      {
        designator: "U2",
        pins: [
          { pinNumber: "1", pinName: "PA1/ADC1", x: 200, y: 200 },
          { pinNumber: "2", pinName: "PA10/RX", x: 200, y: 190 },
          { pinNumber: "3", pinName: "VDD", x: 300, y: 200 },
        ],
      },
    ],
    {
      "J2.1": "5V_USB",
      "J2.2": "3V3",
      "J2.3": "GND",
      "U2:PA1": "ADC_IN",
      "U2:PA10": "UART_RX",
    }
  );

  assert.equal(plan.unmatched.length, 0);
  assert.equal(plan.wires.length, 5);
  assert.equal(plan.wires.find((w) => w.net === "ADC_IN").pinNumber, "1");
  assert.equal(plan.wires.find((w) => w.net === "UART_RX").pinNumber, "2");

  const applyCode = buildApplyWiringCode(plan);
  assert.match(applyCode, /sch_PrimitiveWire\.create/);
});

test("erc-autofix detects duplicate Name wire attributes, folded backtracks, and multi-part name mismatch", () => {
  const wires = [
    { primitiveId: "w1", net: "M1_PWM1", line: [485, 1070, 510, 1070, 510, 1085, 510, 1070] },
    { primitiveId: "w2", net: "3V3", line: [400, 1100, 420, 1100] },
  ];
  const attrs = [
    { primitiveId: "a1", parentPrimitiveId: "w1", key: "Name", value: "M1_PWM1" },
    { primitiveId: "a2", parentPrimitiveId: "w1", key: "Name", value: "M1_PWM1" },
    { primitiveId: "a3", parentPrimitiveId: "w2", key: "Name", value: "3V3" },
  ];

  const dupes = findDuplicateNameWires(wires, attrs);
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].primitiveId, "w1");

  assert.deepEqual(simplifyBacktrackLine(wires[0].line), [485, 1070, 510, 1070]);
  assert.deepEqual(simplifyBacktrackLine(wires[1].line), [400, 1100, 420, 1100]);

  const partFixes = findInconsistentMultiPartAttrs([
    { primitiveId: "u5a", designator: "U5", name: "STM32F405RGT6" },
    { primitiveId: "u5b", designator: "U5", name: "={Manufacturer Part}" },
  ]);
  assert.equal(partFixes.length, 1);
  assert.equal(partFixes[0].primitiveId, "u5b");
  assert.equal(partFixes[0].newName, "STM32F405RGT6");

  const code = buildErcAutofixCode({ schematicUuid: "sch-uuid-01", removeDanglingNets: ["RSV_PIN"] });
  assert.match(code, /waitForAllDocsConsistent/);
  assert.match(code, /sch_SourcePin\.setNoConnect/);
});

test("L1 original benchmark spec and eval prompt exist and contain acceptance criteria", () => {
  const specPath = path.join(REPO_ROOT, "benchmarks", "L1-usb-uart-debugger", "spec.md");
  const promptPath = path.join(REPO_ROOT, "benchmarks", "L1-usb-uart-debugger", "eval-prompt.txt");
  assert.ok(fs.existsSync(specPath));
  assert.ok(fs.existsSync(promptPath));
  assert.match(fs.readFileSync(specPath, "utf8"), /CH340N/);
  assert.match(fs.readFileSync(promptPath, "utf8"), /setNoConnect/);
});
