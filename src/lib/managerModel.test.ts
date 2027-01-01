import { describe, expect, it } from "vitest";
import type { ManagerTrack } from "./api";
import {
  boardsByTrack, countsById, describeTransfer, incoming, insertAt, isNoopMove, landingIndex,
  matchesFilter, moveWithin, rangeBetween, visibleRange, withoutIndices, ROW_HEIGHT,
} from "./managerModel";

const track = (id: string, name = `Song ${id}`, artist = "Artist"): ManagerTrack => ({
  uid: `u-${id}-${Math.random()}`, id, kind: "track", name, artist, album: "Album",
  duration_ms: 1000, image: null, explicit: false, available: true,
});
const letters = (s: string) => s.split("");

describe("moving songs within a playlist", () => {
  // Same cases as the server tests (tests/test_manager_tidal.py), so both sides agree.
  it.each([
    ["one song down", [0], 4, "BCDAEF"],
    ["one song up", [4], 1, "AEBCDF"],
    ["one song to the end", [0], 6, "BCDEFA"],
    ["several songs to the top, in order", [1, 3], 0, "BDACEF"],
    ["several songs down, in order", [0, 3], 5, "BCEADF"],
    ["indices given out of order", [3, 0], 5, "BCEADF"],
  ])("%s", (_name, indices, toIndex, expected) => {
    expect(moveWithin(letters("ABCDEF"), indices, toIndex).join("")).toBe(expected);
  });

  it("knows when a drop changes nothing", () => {
    expect(isNoopMove([2], 2)).toBe(true);
    expect(isNoopMove([2], 3)).toBe(true);
    expect(isNoopMove([2, 3], 4)).toBe(true);
    expect(isNoopMove([2], 4)).toBe(false);
    expect(isNoopMove([1, 3], 2)).toBe(false);
  });

  it("reports where the first moved song lands", () => {
    expect(landingIndex([0], 4)).toBe(3);
    expect(landingIndex([4], 1)).toBe(1);
    expect(landingIndex([0, 3], 5)).toBe(3);
  });
});

describe("adding songs to a playlist", () => {
  it("skips songs the target has and adds each new song once", () => {
    const added = incoming([track("1"), track("2"), track("2"), track("3")], new Set(["3"]));
    expect(added.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("inserts at a position and clamps past the end", () => {
    expect(insertAt(letters("ABC"), ["X", "Y"], 1).join("")).toBe("AXYBC");
    expect(insertAt(letters("ABC"), ["X"], 99).join("")).toBe("ABCX");
  });

  it("removes exactly the named positions", () => {
    expect(withoutIndices(letters("ABCDE"), [0, 3]).join("")).toBe("BCE");
  });
});

describe("drawing only the visible rows", () => {
  it("covers the viewport plus a margin", () => {
    expect(visibleRange(0, 10 * ROW_HEIGHT, 1000, 5)).toEqual({ start: 0, end: 15 });
    expect(visibleRange(100 * ROW_HEIGHT, 10 * ROW_HEIGHT, 1000, 5)).toEqual({ start: 95, end: 115 });
  });

  it("never runs past a short list", () => {
    expect(visibleRange(0, 600, 3)).toEqual({ start: 0, end: 3 });
    expect(visibleRange(5000, 600, 3)).toEqual({ start: 3, end: 3 });
    expect(visibleRange(0, 600, 0)).toEqual({ start: 0, end: 0 });
  });
});

describe("knowing where a song already is", () => {
  it("lists the boards that hold each song, counting a board once", () => {
    const map = boardsByTrack([
      { id: "vault", tracks: [track("1"), track("2"), track("2")] },
      { id: "small", tracks: [track("2")] },
    ]);
    expect(map.get("1")).toEqual(["vault"]);
    expect(map.get("2")).toEqual(["vault", "small"]);
  });

  it("counts repeats inside one playlist", () => {
    expect(countsById([track("1"), track("2"), track("2")]).get("2")).toBe(2);
  });
});

describe("filtering a long playlist", () => {
  const song = track("1", "Canción Última", "Los Saicos");
  it("matches title, artist or album, ignoring case and accents", () => {
    expect(matchesFilter(song, "cancion")).toBe(true);
    expect(matchesFilter(song, "SAICOS ultima")).toBe(true);
    expect(matchesFilter(song, "album")).toBe(true);
    expect(matchesFilter(song, "  ")).toBe(true);
    expect(matchesFilter(song, "saicos nope")).toBe(false);
  });

  it("selects a run of rows in either direction", () => {
    expect(rangeBetween(5, 2)).toEqual([2, 3, 4, 5]);
    expect(rangeBetween(3, 3)).toEqual([3]);
  });
});

describe("telling the user what happened", () => {
  const names = { source: "Vault", target: "Small", firstName: "DTV" };
  it("names a single song", () => {
    expect(describeTransfer({ added: 1, already: 0, failed: 0, removeFailed: false }, { ...names, copy: true }))
      .toEqual({ kind: "info", text: "Copied “DTV” to “Small”" });
    expect(describeTransfer({ added: 1, already: 0, failed: 0, removeFailed: false }, { ...names, copy: false }).text)
      .toBe("Moved “DTV” to “Small”");
  });

  it("says what was already there", () => {
    expect(describeTransfer({ added: 2, already: 1, failed: 0, removeFailed: false }, { ...names, copy: true }).text)
      .toBe("Copied 2 songs to “Small” · 1 was already there");
    expect(describeTransfer({ added: 0, already: 3, failed: 0, removeFailed: false }, { ...names, copy: true }).text)
      .toBe("All 3 songs are already in “Small”");
  });

  it("is an error when a song could not be added, and says it stayed", () => {
    const moved = describeTransfer({ added: 2, already: 0, failed: 1, removeFailed: false }, { ...names, copy: false });
    expect(moved.kind).toBe("error");
    expect(moved.text).toBe("Moved 2 songs to “Small” · 1 could not be added and stayed in “Vault”");
    expect(describeTransfer({ added: 0, already: 0, failed: 1, removeFailed: false }, { ...names, copy: true }).kind).toBe("error");
  });

  it("is an error when the songs could not be taken out of the source", () => {
    const result = describeTransfer({ added: 1, already: 0, failed: 0, removeFailed: true }, { ...names, copy: false });
    expect(result.kind).toBe("error");
    expect(result.text).toContain("could not take it out of “Vault”");
  });
});
