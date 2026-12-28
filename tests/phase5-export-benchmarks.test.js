"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  parseLcedaCsvBuffer,
  verifyExportedDfmFiles,
  buildDfmExportCode,
} = require("../engine/export/dfm-exporter");

const REPO_ROOT = path.resolve(__dirname, "..");

test("parseLcedaCsvBuffer decodes UTF-16LE TSV (JLCEDA Pro default) and UTF-8 CSV", () => {
  // UTF-16LE with FF FE BOM and tab delimiters
  const tsvText = '"Designator"\t"Footprint"\t"Supplier Part"\r\n"U1"\t"SOP-8"\t"C2977777"\r\n"R1"\t"R0603"\t"C22975"\r\n';
  const utf16Buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(tsvText, "utf16le")]);
  const parsed16 = parseLcedaCsvBuffer(utf16Buf);

  assert.equal(parsed16.encoding, "utf16le");
  assert.equal(parsed16.delimiter, "\t");
  assert.deepEqual(parsed16.headers, ["Designator", "Footprint", "Supplier Part"]);
  assert.equal(parsed16.rows.length, 2);
  assert.equal(parsed16.rows[0].Designator, "U1");
  assert.equal(parsed16.rows[0]["Supplier Part"], "C2977777");

  // UTF-8 with BOM and comma delimiters
  const csvText = "Designator,Layer,Mid X,Mid Y\nJ1,TopLayer,3.94,10.00\n";
  const utf8BomBuf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csvText, "utf8")]);
  const parsed8 = parseLcedaCsvBuffer(utf8BomBuf);

  assert.equal(parsed8.encoding, "utf8-bom");
  assert.equal(parsed8.delimiter, ",");
  assert.equal(parsed8.rows.length, 1);
  assert.equal(parsed8.rows[0].Designator, "J1");

  // Empty buffer edge case
  const parsedEmpty = parseLcedaCsvBuffer(Buffer.alloc(0));
  assert.equal(parsedEmpty.encoding, "empty");
  assert.equal(parsedEmpty.rows.length, 0);
});

test("verifyExportedDfmFiles passes on live-exported L1_USB_UART_DBG Gerber/BOM/CPL outputs", () => {
  const outDir = path.join(REPO_ROOT, "benchmarks", "L1-usb-uart-debugger", "outputs");
  const report = verifyExportedDfmFiles({
    gerberZip: path.join(outDir, "L1_USB_UART_DBG_Gerber.zip"),
    bomCsv: path.join(outDir, "L1_USB_UART_DBG_BOM.csv"),
    bomXlsx: path.join(outDir, "L1_USB_UART_DBG_BOM.xlsx"),
    cplCsv: path.join(outDir, "L1_USB_UART_DBG_CPL.csv"),
    cplXlsx: path.join(outDir, "L1_USB_UART_DBG_CPL.xlsx"),
  });

  assert.equal(report.allPassed, true);
  assert.equal(report.results.gerberZip.isZip, true);
  assert.ok(report.results.gerberZip.bytes > 10000);
  assert.equal(report.results.bomCsv.encoding, "utf16le");
  assert.ok(report.results.bomCsv.headerCount >= 8);
  assert.ok(report.results.bomCsv.rowCount >= 10);
  assert.equal(report.results.bomXlsx.isZip, true);
  assert.equal(report.results.cplCsv.encoding, "utf16le");
  assert.equal(report.results.cplCsv.rowCount, 19);
  assert.equal(report.results.cplXlsx.isZip, true);

  // Missing file must fail verification cleanly
  const badReport = verifyExportedDfmFiles({
    gerberZip: path.join(outDir, "NON_EXISTENT_Gerber.zip"),
  });
  assert.equal(badReport.allPassed, false);
  assert.equal(badReport.results.gerberZip.exists, false);
  assert.equal(badReport.results.gerberZip.ok, false);
});

test("buildDfmExportCode emits strict DRC gate and verified JLCEDA Pro export API calls", () => {
  const code = buildDfmExportCode({
    outputDir: path.join(REPO_ROOT, "benchmarks", "L1-usb-uart-debugger", "outputs"),
    boardPrefix: "L1_USB_UART_DBG",
    requireZeroDrc: true,
    includeXlsx: true,
  });

  assert.match(code, /"requireZeroDrc": true/);
  assert.match(code, /eda\.pcb_Drc\.checkDetailed/);
  assert.match(code, /eda\.pcb_Document\.getRatlines/);
  assert.match(code, /eda\.pcb_ManufactureData\.getGerberFile/);
  assert.match(code, /eda\.pcb_ManufactureData\.getBomFile/);
  assert.match(code, /eda\.pcb_ManufactureData\.getPickAndPlaceFile/);
  assert.match(code, /eda\.sys_FileSystem\.saveFileToFileSystem/);
  assert.ok(!code.includes("\\\\benchmarks"), "Output paths must be normalized to forward slashes");
});

test("3-tier original benchmark suite (L1/L2/L3) has complete specs, eval prompts, and zero third-party IP markers", () => {
  const tiers = [
    { dir: "L1-usb-uart-debugger", minSpecLen: 800, expectLayer: /2\s*层|2-layer/i, expectKeyPart: /CH340N/i, requireLcsc: true },
    { dir: "L2-esp32s3-iot-node", minSpecLen: 1200, expectLayer: /4\s*层|4-layer/i, expectKeyPart: /ESP32-S3-WROOM-1/i, requireLcsc: false },
    { dir: "L3-ros2-robot-controller", minSpecLen: 1500, expectLayer: /4\s*层|4-layer/i, expectKeyPart: /STM32F405RGT6/i, requireLcsc: false },
  ];

  const forbiddenMarkers = [
    "创源启明",
    "CHUANG YUAN QI MING",
    "CY601",
  ];

  for (const tier of tiers) {
    const base = path.join(REPO_ROOT, "benchmarks", tier.dir);
    const specPath = path.join(base, "spec.md");
    const promptPath = path.join(base, "eval-prompt.txt");

    assert.equal(fs.existsSync(specPath), true, `${tier.dir}/spec.md must exist`);
    assert.equal(fs.existsSync(promptPath), true, `${tier.dir}/eval-prompt.txt must exist`);

    const spec = fs.readFileSync(specPath, "utf8");
    const prompt = fs.readFileSync(promptPath, "utf8");

    assert.ok(spec.length >= tier.minSpecLen, `${tier.dir}/spec.md should be detailed`);
    assert.ok(prompt.trim().length >= 120, `${tier.dir}/eval-prompt.txt should be actionable`);
    assert.match(spec, tier.expectLayer, `${tier.dir}/spec.md must specify layer stackup`);
    assert.match(spec, /\d+\s*mm\s*[×x]\s*\d+\s*mm/i, `${tier.dir}/spec.md must specify board dimensions`);
    assert.match(spec, tier.expectKeyPart, `${tier.dir}/spec.md must specify key IC MPN`);
    if (tier.requireLcsc) {
      assert.match(spec, /\bC\d{4,8}\b/, `${tier.dir}/spec.md must include verified LCSC part numbers`);
    }

    for (const marker of forbiddenMarkers) {
      assert.equal(
        spec.toUpperCase().includes(marker.toUpperCase()),
        false,
        `${tier.dir}/spec.md must not reference third-party commercial marker: ${marker}`
      );
      assert.equal(
        prompt.toUpperCase().includes(marker.toUpperCase()),
        false,
        `${tier.dir}/eval-prompt.txt must not reference third-party commercial marker: ${marker}`
      );
    }
  }
});
