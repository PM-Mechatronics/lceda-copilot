"use strict";

/**
 * DFM Manufacturing Exporter & On-Disk Artifact Verifier for JLCEDA Pro (V4.1.140+)
 *
 * Exports production-ready Gerber (.zip), BOM (.csv / .xlsx), and Pick-and-Place CPL (.csv / .xlsx)
 * via `eda.pcb_ManufactureData.*` + `eda.sys_FileSystem.saveFileToFileSystem(...)`, then verifies
 * every file on disk:
 * - Gerber ZIP: non-empty & valid PK (`0x50 0x4B`) ZIP archive header
 * - BOM / CPL CSV: decodes JLCEDA Pro's UTF-16LE (`FF FE`) tab-separated format and verifies
 *   header columns & expected component row counts
 */

const fs = require("node:fs");
const path = require("node:path");
const { normalizeProjectPath } = require("../../bridge/binary-locator");

/**
 * Decodes a JLCEDA Pro exported `.csv` buffer (UTF-16LE with `FF FE` BOM or UTF-8 fallback)
 * into structured `{ headers, rows }` objects.
 */
function parseLcedaCsvBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { encoding: "empty", delimiter: "\t", headers: [], rows: [] };
  }

  let encoding = "utf8";
  let text;
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    encoding = "utf16le";
    text = buffer.slice(2).toString("utf16le");
  } else if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    encoding = "utf8-bom";
    text = buffer.slice(3).toString("utf8");
  } else {
    text = buffer.toString("utf8");
  }

  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (rawLines.length === 0) {
    return { encoding, delimiter: "\t", headers: [], rows: [] };
  }

  const delimiter = rawLines[0].includes("\t") ? "\t" : ",";
  const splitLine = (line) =>
    line.split(delimiter).map((cell) => cell.trim().replace(/^"(.*)"$/, "$1"));

  const headers = splitLine(rawLines[0]);
  const rows = rawLines.slice(1).map((line) => {
    const cells = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    return obj;
  });

  return { encoding, delimiter, headers, rows };
}

/**
 * Verifies exported DFM files on disk (Gerber ZIP magic bytes, BOM & CPL non-empty rows).
 */
function verifyExportedDfmFiles(fileMap) {
  const results = {};
  let allPassed = true;

  if (fileMap.gerberZip) {
    const p = fileMap.gerberZip;
    const exists = fs.existsSync(p);
    const buf = exists ? fs.readFileSync(p) : Buffer.alloc(0);
    const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
    const ok = exists && buf.length > 100 && isZip;
    if (!ok) allPassed = false;
    results.gerberZip = { path: p, exists, bytes: buf.length, isZip, ok };
  }

  for (const key of ["bomCsv", "cplCsv"]) {
    if (!fileMap[key]) continue;
    const p = fileMap[key];
    const exists = fs.existsSync(p);
    const buf = exists ? fs.readFileSync(p) : Buffer.alloc(0);
    const parsed = exists ? parseLcedaCsvBuffer(buf) : { encoding: "missing", headers: [], rows: [] };
    const ok = exists && buf.length > 20 && parsed.headers.length >= 2 && parsed.rows.length >= 1;
    if (!ok) allPassed = false;
    results[key] = {
      path: p,
      exists,
      bytes: buf.length,
      encoding: parsed.encoding,
      headerCount: parsed.headers.length,
      rowCount: parsed.rows.length,
      ok,
    };
  }

  for (const key of ["bomXlsx", "cplXlsx"]) {
    if (!fileMap[key]) continue;
    const p = fileMap[key];
    const exists = fs.existsSync(p);
    const buf = exists ? fs.readFileSync(p) : Buffer.alloc(0);
    const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
    const ok = exists && buf.length > 500 && isZip;
    if (!ok) allPassed = false;
    results[key] = { path: p, exists, bytes: buf.length, isZip, ok };
  }

  return { allPassed, results };
}

/**
 * Generates an executable JLCEDA Pro `invoke` script that exports Gerber (.zip),
 * BOM (.csv + .xlsx), and Pick-and-Place CPL (.csv + .xlsx) directly to `outputDir`.
 */
function buildDfmExportCode(options) {
  const outDir = normalizeProjectPath(path.resolve(options.outputDir));
  const prefix = options.boardPrefix || "Board";
  const requireZeroDrc = options.requireZeroDrc === true;

  const payload = JSON.stringify(
    {
      outDir,
      prefix,
      requireZeroDrc,
      includeXlsx: options.includeXlsx !== false,
    },
    null,
    2
  );

  return `
const cfg = ${payload};

// Optional pre-export DRC gate
const drc = await eda.pcb_Drc.checkDetailed({ includeGroups: false });
const rl = await eda.pcb_Document.getRatlines(1, 200);
const rlArr = Array.isArray(rl) ? rl : (rl?.ratlines || rl?.items || []);
if (cfg.requireZeroDrc && ((drc?.violations?.length || 0) > 0 || rlArr.length > 0)) {
  throw new Error('DFM export blocked by DRC gate: violations=' + (drc?.violations?.length || 0) + ', ratlines=' + rlArr.length);
}

// Ensure output directory exists
const dirExists = await eda.sys_FileSystem.existsPathInFileSystem(cfg.outDir);
if (!dirExists) {
  await eda.sys_FileSystem.createDirectoryInFileSystem(cfg.outDir);
}

const exported = {};

// 1. Gerber ZIP (JLCPCB default MM 4:5 + PTH/NPTH drills)
const gerberFile = await eda.pcb_ManufactureData.getGerberFile(cfg.prefix + '_Gerber');
if (!gerberFile) throw new Error('getGerberFile returned undefined');
const gerberPath = cfg.outDir + '/' + cfg.prefix + '_Gerber.zip';
exported.gerberZip = {
  path: gerberPath,
  size: gerberFile.size,
  saved: await eda.sys_FileSystem.saveFileToFileSystem(gerberPath, gerberFile)
};

// 2. BOM CSV (UTF-16LE TSV) & optional XLSX
const bomCsvFile = await eda.pcb_ManufactureData.getBomFile(cfg.prefix + '_BOM', 'csv');
if (!bomCsvFile) throw new Error('getBomFile(csv) returned undefined');
const bomCsvPath = cfg.outDir + '/' + cfg.prefix + '_BOM.csv';
exported.bomCsv = {
  path: bomCsvPath,
  size: bomCsvFile.size,
  saved: await eda.sys_FileSystem.saveFileToFileSystem(bomCsvPath, bomCsvFile)
};

if (cfg.includeXlsx) {
  const bomXlsxFile = await eda.pcb_ManufactureData.getBomFile(cfg.prefix + '_BOM', 'xlsx');
  if (bomXlsxFile) {
    const bomXlsxPath = cfg.outDir + '/' + cfg.prefix + '_BOM.xlsx';
    exported.bomXlsx = {
      path: bomXlsxPath,
      size: bomXlsxFile.size,
      saved: await eda.sys_FileSystem.saveFileToFileSystem(bomXlsxPath, bomXlsxFile)
    };
  }
}

// 3. Pick-and-Place CPL CSV (MM) & optional XLSX
const cplCsvFile = await eda.pcb_ManufactureData.getPickAndPlaceFile(cfg.prefix + '_CPL.csv', 'csv', 'mm');
if (!cplCsvFile) throw new Error('getPickAndPlaceFile(csv) returned undefined');
const cplCsvPath = cfg.outDir + '/' + cfg.prefix + '_CPL.csv';
exported.cplCsv = {
  path: cplCsvPath,
  size: cplCsvFile.size,
  saved: await eda.sys_FileSystem.saveFileToFileSystem(cplCsvPath, cplCsvFile)
};

if (cfg.includeXlsx) {
  const cplXlsxFile = await eda.pcb_ManufactureData.getPickAndPlaceFile(cfg.prefix + '_CPL.xlsx', 'xlsx', 'mm');
  if (cplXlsxFile) {
    const cplXlsxPath = cfg.outDir + '/' + cfg.prefix + '_CPL.xlsx';
    exported.cplXlsx = {
      path: cplXlsxPath,
      size: cplXlsxFile.size,
      saved: await eda.sys_FileSystem.saveFileToFileSystem(cplXlsxPath, cplXlsxFile)
    };
  }
}

return {
  drcViolations: drc?.violations?.length || 0,
  ratlines: rlArr.length,
  exported
};
`.trim();
}

module.exports = {
  parseLcedaCsvBuffer,
  verifyExportedDfmFiles,
  buildDfmExportCode,
};
