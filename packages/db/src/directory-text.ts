// cspell:ignore schs cmty twnshp cnty
/** Abbreviations in Census unit names, also accepted in the search box. */
const equivalents = new Map(
  Object.entries({
    sch: "school",
    dist: "district",
    schs: "schools",
    cmty: "community",
    twp: "township",
    twnshp: "township",
    co: "county",
    cnty: "county",
    dept: "department",
    st: "saint",
    mt: "mount",
    ft: "fort",
    usd: "unified school district",
    isd: "independent school district",
  }),
);

const generic = new Set([
  "the",
  "of",
  "city",
  "county",
  "town",
  "council",
  "commission",
  "board",
  "village",
]);

/**
 * Shared by the offline loader and finder. Keep generic words if they are
 * all we have, so even a name like Oregon City remains searchable.
 * @param name Official name or visitor's query.
 * @returns Plain words safe to pass to the FTS phrase builder.
 */
export function directoryWords(name: string): string {
  const words =
    name
      .toLowerCase()
      .normalize("NFD")
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/['’]/gu, "")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const expanded = words.map((word) => equivalents.get(word) ?? word);
  const specific = expanded.filter((word) => !generic.has(word));
  return (specific.length > 0 ? specific : expanded).join(" ");
}
