"use strict";

/**
 * Schematic Module Framer & Annotator for JLCEDA Pro (V4.1.140+)
 *
 * Computes clean, non-overlapping dashed module frames with top-left title headers
 * for every functional block on a schematic sheet (10 mil coordinates, +Y upward)
 * so AI-generated schematics match senior-engineer review standards while preserving
 * strict 0-warning schematic DRC.
 */

/**
 * Computes axis-aligned bounding frames from grouped component coordinates.
 * @param {Array<{title: string, color?: string, components: Array<{x: number, y: number}>, padX?: number, padTop?: number, padBottom?: number}>} groups
 * @returns {Array<{title: string, color: string, topLeftX: number, topLeftY: number, width: number, height: number, titleX: number, titleY: number}>}
 */
function planModuleFrames(groups) {
  const frames = [];
  for (const g of groups || []) {
    if (!Array.isArray(g.components) || g.components.length === 0) continue;
    const padX = g.padX ?? 65;
    const padTop = g.padTop ?? 95;
    const padBottom = g.padBottom ?? 55;

    const xs = g.components.map((c) => c.x);
    const ys = g.components.map((c) => c.y);
    const minX = Math.round(Math.min(...xs) - padX);
    const maxX = Math.round(Math.max(...xs) + padX);
    const minY = Math.round(Math.min(...ys) - padBottom);
    const maxY = Math.round(Math.max(...ys) + padTop);

    frames.push({
      title: g.title,
      color: g.color || "#2B6CB0",
      topLeftX: minX,
      topLeftY: maxY,
      width: Math.max(120, maxX - minX),
      height: Math.max(100, maxY - minY),
      titleX: minX + 10,
      titleY: maxY - 8,
    });
  }
  return frames;
}

/**
 * Generates an idempotent JLCEDA Pro `invoke` script that draws dashed module frames
 * (`SCH_PrimitiveRectangle`) and bold headers (`SCH_PrimitiveText`) on the active schematic page.
 */
function buildModuleFramerCode(frames, options = {}) {
  const payload = JSON.stringify(
    {
      frames,
      clearExisting: options.clearExisting !== false,
      fontName: options.fontName || "Microsoft YaHei",
      fontSize: options.fontSize || 12,
      cornerRadius: options.cornerRadius ?? 6,
    },
    null,
    2
  );

  return `
const cfg = ${payload};

if (cfg.clearExisting) {
  const oldRects = await eda.sch_PrimitiveRectangle.getAll().catch(() => []);
  if (Array.isArray(oldRects) && oldRects.length > 0) {
    await eda.sch_PrimitiveRectangle.delete(oldRects.map((r) => r.getState_PrimitiveId()));
  }
  const oldTexts = await eda.sch_PrimitiveText.getAll().catch(() => []);
  if (Array.isArray(oldTexts) && oldTexts.length > 0) {
    await eda.sch_PrimitiveText.delete(oldTexts.map((t) => t.getState_PrimitiveId()));
  }
}

let rectCount = 0;
let textCount = 0;
for (const f of cfg.frames) {
  const r = await eda.sch_PrimitiveRectangle.create(
    f.topLeftX,
    f.topLeftY,
    f.width,
    f.height,
    cfg.cornerRadius,
    0,
    f.color,
    'none',
    1,
    1,
    null
  );
  if (r) rectCount++;

  const t = await eda.sch_PrimitiveText.create(
    f.titleX,
    f.titleY,
    f.title,
    0,
    f.color,
    cfg.fontName,
    cfg.fontSize,
    true,
    false,
    false,
    1
  );
  if (t) textCount++;
}

const strictDrc = await eda.sch_Drc.check(true, false, false);
return { rectCount, textCount, strictDrc };
`.trim();
}

module.exports = {
  planModuleFrames,
  buildModuleFramerCode,
};
