const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");
const name = (column) => clean(column).toLowerCase();

/** The first column that names every row on both sides. Plain numbers such as ranks do not identify anything. */
function keyColumn(columns, before, after) {
  const identifies = (rows, i) => {
    const values = rows.map((r) => r[i]);
    return values.every(Boolean) && new Set(values).size === values.length;
  };
  return columns.findIndex((_, i) =>
    identifies(before, i) && identifies(after, i) && ![...before, ...after].every((r) => /^[\d.,#]+$/.test(r[i])));
}

/**
 * Compares the collected data of two runs. Returns null when they have different columns, so a comparison would mean nothing.
 * The Source column is ignored: the same fact can come from another page.
 */
export function compareResults(previous, current) {
  const columns = current.columns.filter((c) => name(c) !== "source");
  const wanted = columns.map(name);
  const old = previous.columns.map(name).filter((c) => c !== "source");
  if (!previous.rows.length || !current.rows.length || new Set(wanted).size !== wanted.length) return null;
  if ([...wanted].sort().join("\n") !== [...old].sort().join("\n")) return null;

  const pick = ({ columns: from, rows }) => {
    const places = wanted.map((c) => from.map(name).indexOf(c));
    return rows.map((row) => places.map((p) => clean(row[p])));
  };
  const before = pick(previous);
  const after = pick(current);
  const key = keyColumn(columns, before, after);
  const idOf = (row) => (key < 0 ? JSON.stringify(row) : row[key]);

  const left = new Map();
  for (const row of before) left.set(idOf(row), [...(left.get(idOf(row)) ?? []), row]);
  const added = [];
  const changed = [];
  for (const row of after) {
    const match = left.get(idOf(row))?.shift();
    if (!match) added.push(row);
    else {
      const cells = columns.flatMap((column, i) => (match[i] === row[i] ? [] : [{ column, before: match[i], after: row[i] }]));
      if (cells.length) changed.push({ name: row[key], cells });
    }
  }
  return { columns, added, removed: [...left.values()].flat(), changed };
}

export function summarizeChanges({ added, removed, changed }) {
  const parts = [[added, "new"], [changed, "changed"], [removed, "gone"]].filter(([list]) => list.length).map(([list, word]) => `${list.length} ${word}`);
  return parts.length ? parts.join(", ") : "no changes";
}
