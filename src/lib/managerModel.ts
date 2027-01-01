// Pure list logic for the Playlist Manager. No React, no network: what the screen shows
// right after an action, before Tidal has confirmed it. The server applies the same
// rules (manager/tidal.py), so the two stay in step.
import type { ManagerTrack } from "./api";

export const ROW_HEIGHT = 56;

/** The list after moving the entries at `indices` so they sit, in their current order,
 *  before the entry now at `toIndex` (`toIndex === list.length` puts them last). */
export function moveWithin<T>(list: T[], indices: number[], toIndex: number): T[] {
  const picked = new Set(indices);
  const moving = list.filter((_, i) => picked.has(i));
  const before = list.filter((_, i) => i < toIndex && !picked.has(i));
  const after = list.filter((_, i) => i >= toIndex && !picked.has(i));
  return [...before, ...moving, ...after];
}

/** True when that move would leave the list exactly as it is. */
export function isNoopMove(indices: number[], toIndex: number): boolean {
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const target = toIndex - sorted.filter((i) => i < toIndex).length;
  return sorted.every((index, k) => index === target + k);
}

/** Where the first moved entry ends up. */
export function landingIndex(indices: number[], toIndex: number): number {
  return toIndex - new Set(indices.filter((i) => i < toIndex)).size;
}

/** What a copy or move adds to the target: each song once, and only songs it lacks. */
export function incoming(tracks: ManagerTrack[], targetIds: Set<string>): ManagerTrack[] {
  const seen = new Set(targetIds);
  return tracks.filter((track) => {
    if (seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

export function insertAt<T>(list: T[], items: T[], position: number): T[] {
  const at = Math.max(0, Math.min(position, list.length));
  return [...list.slice(0, at), ...items, ...list.slice(at)];
}

export function withoutIndices<T>(list: T[], indices: number[]): T[] {
  const gone = new Set(indices);
  return list.filter((_, i) => !gone.has(i));
}

/** Rows worth drawing for a scroll position: [start, end). */
export function visibleRange(scrollTop: number, viewportHeight: number, count: number, overscan = 6) {
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - overscan);
  const end = Math.min(count, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + overscan);
  return { start: Math.min(start, end), end };
}

/** Song id -> the boards that hold it, in board order. */
export function boardsByTrack(boards: { id: string; tracks: ManagerTrack[] }[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const board of boards) {
    for (const id of new Set(board.tracks.map((track) => track.id))) {
      const list = map.get(id);
      if (list) list.push(board.id);
      else map.set(id, [board.id]);
    }
  }
  return map;
}

/** How many times each song id appears in one playlist. */
export function countsById(tracks: ManagerTrack[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const track of tracks) counts.set(track.id, (counts.get(track.id) ?? 0) + 1);
  return counts;
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Every word of the query appears in the title, artist or album; accents and case ignored. */
export function matchesFilter(track: ManagerTrack, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(`${track.name} ${track.artist} ${track.album}`);
  return words.every((word) => haystack.includes(word));
}

/** Inclusive run of positions between two rows, in ascending order. */
export function rangeBetween(a: number, b: number): number[] {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return Array.from({ length: to - from + 1 }, (_, k) => from + k);
}

export function songs(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? "song" : "songs"}`;
}

/** The sentence shown after a copy or move, from what Tidal reported. */
export function describeTransfer(
  result: { added: number; already: number; failed: number; removeFailed: boolean },
  opts: { copy: boolean; source: string; target: string; firstName: string }
): { kind: "info" | "error"; text: string } {
  const { added, already, failed, removeFailed } = result;
  const landed = added + already;
  const what = landed === 1 && added + already + failed === 1 ? `“${opts.firstName}”` : songs(landed);
  if (removeFailed) {
    return { kind: "error", text: `Copied ${what} to “${opts.target}”, but could not take ${landed === 1 ? "it" : "them"} out of “${opts.source}”.` };
  }
  if (landed === 0) {
    return { kind: "error", text: `Tidal could not add ${failed === 1 ? "that song" : "those songs"} to “${opts.target}”. Nothing was changed.` };
  }
  const parts: string[] = [];
  if (opts.copy && added === 0) {
    parts.push(`${landed === 1 ? what + " is" : "All " + songs(landed) + " are"} already in “${opts.target}”`);
  } else {
    parts.push(`${opts.copy ? "Copied" : "Moved"} ${opts.copy ? (added === 1 && landed === 1 ? what : songs(added)) : what} to “${opts.target}”`);
    if (already > 0) parts.push(`${already} ${already === 1 ? "was" : "were"} already there`);
  }
  if (failed > 0) parts.push(`${failed} could not be added${opts.copy ? "" : " and stayed in “" + opts.source + "”"}`);
  return { kind: failed > 0 ? "error" : "info", text: parts.join(" · ") };
}
