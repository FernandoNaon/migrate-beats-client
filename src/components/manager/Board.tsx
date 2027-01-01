import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { GripVertical, Lock, MoreHorizontal, RefreshCw, Search, Trash2, X } from "lucide-react";
import type { ManagerTrack } from "../../lib/api";
import { ROW_HEIGHT, countsById, matchesFilter, rangeBetween, songs, visibleRange } from "../../lib/managerModel";
import { Cover } from "./Dialogs";

export interface BoardState {
  id: string;
  name: string;
  image: string | null;
  editable: boolean;
  tracks_total: number;
  truncated: boolean;
  tracks: ManagerTrack[];
  status: "loading" | "ready" | "error";
  error?: string;
}

export interface BoardFilter {
  query: string;
  /** Hide songs that are already in another pinned playlist. */
  unsorted: boolean;
}

interface VisibleRow {
  track: ManagerTrack;
  /** Position in the playlist. */
  index: number;
  /** Names of the other pinned playlists that hold this song. */
  others: string[];
}

interface BoardProps {
  board: BoardState;
  isVault: boolean;
  onToggleVault: (boardId: string) => void;
  filter: BoardFilter;
  onFilter: (boardId: string, next: BoardFilter) => void;
  /** Song id -> ids of the pinned playlists holding it. */
  elsewhere: Map<string, string[]>;
  boardNames: Record<string, string>;
  /** Pinned playlists that are vaults. A song being in a vault is the normal case, so
   *  vaults are not listed as "also in" and do not count as having sorted a song. */
  vaults: Record<string, boolean>;
  hasOtherBoards: boolean;
  /** uids selected in this playlist. */
  selected: Set<string>;
  anchorUid: string | null;
  onSelect: (boardId: string, uids: Set<string>, anchorUid: string | null) => void;
  /** uids being dragged out of this playlist right now. */
  dragging: Set<string>;
  /** Where a drop would land, as a row position in the visible list; null if not here. */
  dropLine: number | null;
  isDropTarget: boolean;
  onUnpin: (boardId: string) => void;
  onDelete: (boardId: string) => void;
  onReload: (boardId: string) => void;
  onNudge: (boardId: string, uid: string, direction: -1 | 1) => void;
  /** Leave room under the list for the selection bar. */
  padBottom: boolean;
}

const EMPTY: string[] = [];

export const Board = memo(function Board(props: BoardProps) {
  const {
    board, isVault, filter, elsewhere, boardNames, vaults, hasOtherBoards, selected, anchorUid, dragging, dropLine,
    isDropTarget, padBottom,
  } = props;

  const rows = useMemo<VisibleRow[]>(() => {
    const out: VisibleRow[] = [];
    board.tracks.forEach((track, index) => {
      const otherIds = (elsewhere.get(track.id) ?? EMPTY).filter((id) => id !== board.id && !vaults[id]);
      if (filter.unsorted && otherIds.length > 0) return;
      if (!matchesFilter(track, filter.query)) return;
      out.push({ track, index, others: otherIds.map((id) => boardNames[id] ?? "another playlist") });
    });
    return out;
  }, [board.tracks, board.id, elsewhere, boardNames, vaults, filter.query, filter.unsorted]);

  const counts = useMemo(() => countsById(board.tracks), [board.tracks]);
  const unsortedCount = useMemo(
    () => board.tracks.filter((t) => !(elsewhere.get(t.id) ?? EMPTY).some((id) => id !== board.id && !vaults[id])).length,
    [board.tracks, board.id, elsewhere, vaults]
  );
  const filtered = filter.query.trim() !== "" || filter.unsorted;

  // ---- draw only the rows in view ----
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const measure = () => setViewport(node.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // A shorter list (after filtering) must not leave the view scrolled past its end.
  useEffect(() => {
    const node = scrollRef.current;
    if (node && node.scrollTop > node.scrollHeight - node.clientHeight) {
      node.scrollTop = Math.max(0, node.scrollHeight - node.clientHeight);
    }
  }, [rows.length]);

  const { start, end } = visibleRange(scrollTop, viewport, rows.length);
  const positions = useMemo(() => {
    const inView = Array.from({ length: end - start }, (_, k) => start + k);
    if (dragging.size === 0) return inView;
    // Keep the rows being dragged mounted even when scrolled away, so the drag survives.
    const extra: number[] = [];
    rows.forEach((row, pos) => {
      if ((pos < start || pos >= end) && dragging.has(row.track.uid)) extra.push(pos);
    });
    return [...inView, ...extra];
  }, [start, end, rows, dragging]);

  const { setNodeRef: setDropRef } = useDroppable({ id: `board:${board.id}` });

  function toggle(uid: string, pos: number, range: boolean) {
    const next = new Set(selected);
    const anchorPos = range && anchorUid ? rows.findIndex((row) => row.track.uid === anchorUid) : -1;
    if (anchorPos >= 0) {
      for (const p of rangeBetween(anchorPos, pos)) next.add(rows[p].track.uid);
    } else if (next.has(uid)) {
      next.delete(uid);
    } else {
      next.add(uid);
    }
    props.onSelect(board.id, next, uid);
  }

  const listHeight = rows.length * ROW_HEIGHT + (padBottom ? 76 : 0);

  return (
    <section
      className="mgr-board"
      data-board-id={board.id}
      data-board-count={board.tracks.length}
      data-board-rows={rows.length}
      data-drop={isDropTarget}
      aria-label={board.name}
    >
      <header className="flex items-center gap-2.5 pl-3 pr-1.5 pt-2.5 pb-2">
        <Cover src={board.image} size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold leading-tight truncate" style={{ color: "var(--text-dark)" }} title={board.name}>
            {board.name}
          </h2>
          <p className="text-xs leading-tight mt-0.5 truncate" style={{ color: "var(--text-medium)" }}>
            {board.status === "loading" && board.tracks.length === 0
              ? songs(board.tracks_total)
              : filtered
                ? `${rows.length.toLocaleString()} of ${songs(board.tracks.length)}`
                : songs(board.tracks.length)}
            {isVault && hasOtherBoards && !filtered && board.status === "ready" && ` · ${unsortedCount.toLocaleString()} unsorted`}
            {!board.editable && board.status === "ready" && " · read-only"}
          </p>
        </div>
        <BoardMenu
          name={board.name}
          canDelete={board.editable && board.status === "ready" && !isVault}
          onReload={() => props.onReload(board.id)}
          onDelete={() => props.onDelete(board.id)}
        />
        <button type="button" className="mgr-icon-btn" onClick={() => props.onUnpin(board.id)} aria-label={`Unpin ${board.name}`} title="Unpin">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>

      <div className="flex items-center gap-1.5 px-3 pb-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-medium)" }} aria-hidden="true" />
          <input
            type="text"
            className="mgr-input"
            style={{ paddingLeft: "1.875rem" }}
            value={filter.query}
            onChange={(e) => props.onFilter(board.id, { ...filter, query: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && filter.query && props.onFilter(board.id, { ...filter, query: "" })}
            placeholder="Filter songs"
            aria-label={`Filter songs in ${board.name}`}
            autoComplete="off"
          />
        </div>
        {isVault && hasOtherBoards && (
          <button
            type="button"
            className="mgr-btn"
            aria-pressed={filter.unsorted}
            onClick={() => props.onFilter(board.id, { ...filter, unsorted: !filter.unsorted })}
            title="Show only the songs that are not in another pinned playlist yet"
          >
            Unsorted
          </button>
        )}
        <button
          type="button"
          className="mgr-btn"
          aria-pressed={isVault}
          onClick={() => props.onToggleVault(board.id)}
          title={isVault ? "Vault is on: songs taken from here are copied, never removed" : "Make this a vault: songs taken from here are copied, never removed"}
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          Vault
        </button>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto"
        style={{ borderTop: "1px solid var(--border-light)" }}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        {board.status === "loading" && board.tracks.length === 0 ? (
          <SkeletonRows />
        ) : board.status === "error" ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm mb-3" style={{ color: "var(--text-medium)" }}>
              Could not load this playlist. {board.error}
            </p>
            <button type="button" className="mgr-btn" onClick={() => props.onReload(board.id)}>Try again</button>
          </div>
        ) : (
          <ul
            ref={setDropRef}
            className="mgr-list"
            data-selecting={selected.size > 0}
            style={{ height: listHeight, minHeight: "100%" }}
            aria-label={`Songs in ${board.name}`}
          >
            {rows.length === 0 && (
              <li className="px-4 py-10 text-center text-sm" style={{ color: "var(--text-medium)" }}>
                {board.tracks.length === 0 ? (
                  board.editable ? "No songs yet. Drop songs here." : "No songs."
                ) : (
                  <>
                    <span className="block mb-3">
                      {filter.query.trim() ? `No songs match “${filter.query.trim()}”.` : "Every song here is already in another pinned playlist."}
                    </span>
                    <button type="button" className="mgr-btn" onClick={() => props.onFilter(board.id, { query: "", unsorted: false })}>
                      Show all songs
                    </button>
                  </>
                )}
              </li>
            )}
            {positions.map((pos) => {
              const row = rows[pos];
              return (
                <Row
                  key={row.track.uid}
                  boardId={board.id}
                  row={row}
                  pos={pos}
                  repeats={counts.get(row.track.id) ?? 1}
                  selected={selected.has(row.track.uid)}
                  dragging={dragging.has(row.track.uid)}
                  canNudge={board.editable && !filtered}
                  onToggle={toggle}
                  onNudge={props.onNudge}
                />
              );
            })}
            {dropLine !== null && <li className="mgr-dropline" style={{ top: dropLine * ROW_HEIGHT }} aria-hidden="true" />}
          </ul>
        )}
      </div>
      {board.truncated && board.status === "ready" && (
        <p className="px-3 py-2 text-xs" style={{ color: "var(--text-medium)", borderTop: "1px solid var(--border-light)" }}>
          Showing the first {songs(board.tracks.length)} of {board.tracks_total.toLocaleString()}.
        </p>
      )}
    </section>
  );
});

// ---------------------------------------------------------------------------------------

interface RowProps {
  boardId: string;
  row: VisibleRow;
  pos: number;
  repeats: number;
  selected: boolean;
  dragging: boolean;
  canNudge: boolean;
  onToggle: (uid: string, pos: number, range: boolean) => void;
  onNudge: (boardId: string, uid: string, direction: -1 | 1) => void;
}

function Row({ boardId, row, pos, repeats, selected, dragging, canNudge, onToggle, onNudge }: RowProps) {
  const { track, index, others } = row;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({
    id: `drag:${boardId}:${track.uid}`,
    data: { boardId, uid: track.uid },
  });
  const shift = useRef(false);

  return (
    <li
      ref={setNodeRef}
      className="mgr-row"
      style={{ top: pos * ROW_HEIGHT, height: ROW_HEIGHT }}
      data-row-index={index}
      data-row-pos={pos}
      data-selected={selected}
      data-dragging={dragging}
      data-unavailable={!track.available}
      onClick={(e) => onToggle(track.uid, pos, e.shiftKey)}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="mgr-handle"
        {...attributes}
        {...listeners}
        aria-label={`Move ${track.name}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          if (canNudge) onNudge(boardId, track.uid, e.key === "ArrowUp" ? -1 : 1);
        }}
      >
        <GripVertical className="w-4 h-4" aria-hidden="true" />
      </button>
      <label className="mgr-pick" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={selected}
          onClick={(e) => (shift.current = e.shiftKey)}
          onChange={() => onToggle(track.uid, pos, shift.current)}
          aria-label={`Select ${track.name} by ${track.artist}`}
        />
        <span aria-hidden="true">{index + 1}</span>
      </label>
      <Cover src={track.image} size={36} />
      <div className="mgr-row-text min-w-0 flex-1">
        <p className="text-sm font-medium leading-tight truncate" style={{ color: "var(--text-dark)" }}>{track.name}</p>
        <p className="text-xs leading-tight mt-0.5 truncate" style={{ color: "var(--text-medium)" }}>
          {track.available ? track.artist : `Not available on Tidal · ${track.artist}`}
        </p>
      </div>
      {repeats > 1 && (
        <span className="mgr-tag" data-tone="danger" title={`This song is ${repeats} times in this playlist`}>
          ×{repeats}
        </span>
      )}
      {others.length > 0 && (
        <span className="mgr-tag" title={`Also in: ${others.join(", ")}`}>
          {others.length === 1 ? others[0] : `${others.length} playlists`}
        </span>
      )}
    </li>
  );
}

function SkeletonRows() {
  return (
    <ul aria-busy="true" aria-label="Loading songs">
      {Array.from({ length: 9 }, (_, i) => (
        <li key={i} className="flex items-center gap-3 pl-9 pr-3" style={{ height: ROW_HEIGHT }}>
          <div className="mgr-skel flex-none" style={{ width: 36, height: 36 }} />
          <div className="flex-1 min-w-0">
            <div className="mgr-skel" style={{ width: `${70 - (i % 4) * 12}%`, height: 11 }} />
            <div className="mgr-skel mt-2" style={{ width: `${40 - (i % 3) * 8}%`, height: 9 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function BoardMenu({ name, canDelete, onReload, onDelete }: { name: string; canDelete: boolean; onReload: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function close(e: MouseEvent | KeyboardEvent) {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        button.current?.focus();
      } else if (wrap.current?.contains(e.target as Node)) {
        return;
      }
      setOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  function onMenuKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return (
    <div ref={wrap} className="relative flex-none">
      <button
        ref={button}
        type="button"
        className="mgr-icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${name}`}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && (
        <div className="mgr-menu" role="menu" aria-label={`Actions for ${name}`} onKeyDown={onMenuKey}>
          <button type="button" role="menuitem" onClick={() => run(onReload)}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Reload from Tidal
          </button>
          {canDelete && (
            <>
              <hr />
              <button type="button" role="menuitem" data-tone="danger" onClick={() => run(onDelete)}>
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Delete playlist…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
