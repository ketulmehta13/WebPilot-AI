import { describe, expect, it } from "vitest";
import { compareResults, summarizeChanges } from "@/lib/diff";

const data = (columns, ...rows) => ({ columns, rows });

describe("comparing two runs", () => {
  it("finds new, gone and changed rows by name, whatever the order", () => {
    const before = data(["Name", "Price", "Source"], ["Alpha", "499", "a"], ["Beta", "899", "a"], ["Gamma", "5", "a"]);
    const after = data(["price", "name", "source"], ["5", "Gamma", "b"], ["449", " Alpha ", "b"], ["7", "Delta", "b"]);
    const changes = compareResults(before, after);
    expect(changes).toEqual({
      columns: ["price", "name"], added: [["7", "Delta"]], removed: [["899", "Beta"]],
      changed: [{ name: "Alpha", cells: [{ column: "price", before: "499", after: "449" }] }],
    });
    expect(summarizeChanges(changes)).toBe("1 new, 1 changed, 1 gone");
  });

  it("does not take a rank for a name", () => {
    const changes = compareResults(data(["rank", "title"], ["1", "A"], ["2", "B"]), data(["rank", "title"], ["1", "B"], ["2", "C"]));
    expect(changes.added).toEqual([["2", "C"]]);
    expect(changes.removed).toEqual([["1", "A"]]);
    expect(changes.changed.map((c) => c.name)).toEqual(["B"]);
  });

  it("compares whole rows when no column is unique, counting repeats", () => {
    const changes = compareResults(data(["city"], ["Surat"], ["Surat"]), data(["city"], ["Surat"], ["Pune"]));
    expect(changes).toMatchObject({ added: [["Pune"]], removed: [["Surat"]], changed: [] });
  });

  it("says so when nothing changed, and stays silent when the columns differ", () => {
    const same = data(["name"], ["A"]);
    expect(summarizeChanges(compareResults(same, same))).toBe("no changes");
    expect(compareResults(same, data(["title"], ["A"]))).toBeNull();
    expect(compareResults(data([]), same)).toBeNull();
  });
});
