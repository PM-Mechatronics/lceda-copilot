"use strict";

/**
 * Schematic Part Search & BOM Candidate Selector for JLCEDA Pro (V4.1.140+)
 *
 * Provides pure ranking/validation helpers for unit testing plus a generator
 * for `lceda-pro invoke` scripts that ALWAYS attach `sysLibUuid` (preventing
 * silent `create()` failures when using raw LCSC search results).
 */

function validateBomItem(item) {
  const errors = [];
  if (!item || typeof item !== "object") {
    return { valid: false, errors: ["BOM item must be an object"] };
  }
  if (!item.designator || typeof item.designator !== "string") {
    errors.push("Missing string `designator`");
  }
  if (!item.supplierId && !item.keyword) {
    errors.push("Must specify either `supplierId` (e.g. C1523) or `keyword`");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Ranks LCSC/system-library search candidates by exact supplierId match,
 * footprint presence, and optional preferred package substring.
 */
function rankSearchCandidates(candidates, query = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const targetSupplier = query.supplierId ? String(query.supplierId).trim().toUpperCase() : "";
  const targetPackage = query.preferredPackage ? String(query.preferredPackage).trim().toUpperCase() : "";

  return candidates
    .filter((c) => c && c.uuid)
    .map((c) => {
      let score = 0;
      const sup = String(c.supplierId || "").trim().toUpperCase();
      const fp = String(c.footprintName || c.footprint?.name || "").trim().toUpperCase();
      const name = String(c.name || "").trim().toUpperCase();

      if (targetSupplier && sup === targetSupplier) score += 100;
      if (fp) score += 20;
      if (targetPackage && fp.includes(targetPackage)) score += 30;
      if (query.keyword && name.includes(String(query.keyword).trim().toUpperCase())) score += 10;

      return { candidate: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.candidate);
}

/**
 * Generates an async JLCEDA Pro `invoke` JS body that resolves a batch of BOM queries
 * against the official system library and returns placement-ready `{ libraryUuid, uuid }` refs.
 */
function buildPartSearchCode(queries) {
  const serialized = JSON.stringify(queries, null, 2);
  return `
const queries = ${serialized};
const sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
const resolved = [];

for (const q of queries) {
  let items = [];
  if (q.supplierId) {
    items = await eda.lib_Device.searchByProperties({ supplierId: q.supplierId }, sysLibUuid, undefined, undefined, 5, 1);
  }
  if ((!items || items.length === 0) && q.keyword) {
    items = await eda.lib_Device.search(q.keyword, sysLibUuid, undefined, undefined, 10, 1);
  }
  const best = (items || []).find(it => it && it.uuid && (it.footprintName || it.footprint?.uuid)) || (items || [])[0] || null;
  resolved.push({
    designator: q.designator,
    query: q,
    found: !!best,
    ref: best ? { libraryUuid: sysLibUuid, uuid: best.uuid } : null,
    name: best?.name || null,
    supplierId: best?.supplierId || null,
    footprintName: best?.footprintName || best?.footprint?.name || null
  });
}

return { sysLibUuid, total: resolved.length, missing: resolved.filter(r => !r.found).map(r => r.designator), resolved };
`.trim();
}

module.exports = {
  validateBomItem,
  rankSearchCandidates,
  buildPartSearchCode,
};
