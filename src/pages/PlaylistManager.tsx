import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AlertCircle, Check, Plus, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ApiError, managerApi, type ManagerItemRef, type ManagerPlaylist, type ManagerTrack } from "../lib/api";
import {
  boardsByTrack,
  describeTransfer,
  incoming,
  insertAt,
  isNoopMove,
  landingIndex,
  moveWithin,
  songs,
  withoutIndices,
} from "../lib/managerModel";
import { Board, type BoardFilter, type BoardState } from "../components/manager/Board";
import { ConfirmDialog, Cover, PlaylistPicker } from "../components/manager/Dialogs";
import SpotifyPlaylistManager from "./SpotifyPlaylistManager";

const MAX_BOARDS = 8;
const STORAGE_KEY = "audiora.manager";
const NO_FILTER: BoardFilter = { query: "", unsorted: false };
const NONE = new Set<string>();

interface Snack {
  id: number;
  kind: "info" | "error";
  text: string;
}
interface Selection {
  boardId: string;
  uids: Set<string>;
  anchor: string | null;
}
interface Drop {
  boardId: string;
  /** Position in the playlist the songs would be put before. */
  index: number;
  /** Where to draw the line, as a row position in what is shown. */
  line: number;
}
type PickerMode = { mode: "pin" } | { mode: "send"; copy: boolean };
type Confirm = { kind: "delete"; boardId: string } | { kind: "remove"; boardId: string; uids: string[] };

function readSaved(): { pinned: string[]; vault: string[] } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const strings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
    return { pinned: strings(saved.pinned), vault: strings(saved.vault) };
  } catch {
    return { pinned: [], vault: [] };
  }
}

/** The songs with those uids, as the server wants them named: by position and id. */
function refsFor(board: BoardState, uids: string[]) {
  const wanted = new Set(uids);
  const items: ManagerItemRef[] = [];
  const tracks: ManagerTrack[] = [];
  board.tracks.forEach((track, index) => {
    if (!wanted.has(track.uid)) return;
    items.push({ index, id: track.id });
    tracks.push(track);
  });
  return { items, tracks };
}

const reason = (error: unknown) => (error instanceof ApiError ? error.detail ?? error.message : "Check your connection.");

/** The Manager works on the Tidal account; the Spotify version is kept for accounts that
 *  only have Spotify connected. */
export default function PlaylistManager() {
  const { isLoading, isTidalConnected, isSpotifyConnected } = useAuth();
  if (isLoading) {
    return (
      <div className="h-full p-4 sm:p-6" aria-busy="true" aria-label="Loading">
        <div className="mgr-skel" style={{ width: 220, height: 28 }} />
      </div>
    );
  }
  if (isTidalConnected) return <TidalPlaylistManager />;
  if (isSpotifyConnected) return <SpotifyPlaylistManager />;
  return (
    <div className="h-full grid place-items-center p-6 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl font-semibold mb-2" style={{ color: "var(--text-dark)" }}>Playlist Manager</h1>
        <p className="text-sm mb-5" style={{ color: "var(--text-medium)" }}>Connect Tidal to organise your playlists here.</p>
        <Link to="/settings" className="mgr-btn" data-variant="primary">Connect Tidal</Link>
      </div>
    </div>
  );
}

function TidalPlaylistManager() {
  const [playlists, setPlaylists] = useState<ManagerPlaylist[]>([]);
  const [list, setList] = useState<{ status: "loading" | "ready" | "error"; error?: string }>({ status: "loading" });
  const [boards, setBoards] = useState<Record<string, BoardState>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [vault, setVault] = useState<Record<string, boolean>>(() => Object.fromEntries(readSaved().vault.map((id) => [id, true])));
  const [filters, setFilters] = useState<Record<string, BoardFilter>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [drag, setDrag] = useState<{ boardId: string; uids: string[] } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [altDown, setAltDown] = useState(false);
  const [picker, setPicker] = useState<PickerMode | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [snacks, setSnacks] = useState<Snack[]>([]);
  const [activeBoard, setActiveBoard] = useState<string | null>(null);

  // The latest values, for handlers that run later (queued changes, drag callbacks).
  const boardsRef = useRef(boards);
  boardsRef.current = boards;
  const orderRef = useRef(order);
  orderRef.current = order;
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  const dropRef = useRef<Drop | null>(null);
  const altRef = useRef(false);
  const pointer = useRef({ x: 0, y: 0 });
  const queue = useRef<Record<string, Promise<unknown>>>({});
  const nextId = useRef(0);
  const restored = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);

  // ---- messages ----
  const say = useCallback((kind: Snack["kind"], text: string) => {
    setSnacks((q) => {
      const item = { id: ++nextId.current, kind, text };
      // Errors are never dropped and are shown at once: a plain message still waiting or
      // on screen ("Moved…") would be wrong by then. A newer plain message replaces an older one.
      if (kind === "error") return [...q.filter((s) => s.kind === "error"), item];
      if (q.length > 0 && q[q.length - 1].kind === "info") return [...q.slice(0, -1), item];
      return [...q, item];
    });
  }, []);
  const snack = snacks[0];
  useEffect(() => {
    if (!snack) return;
    const timer = setTimeout(() => setSnacks((q) => q.filter((s) => s.id !== snack.id)), snack.kind === "error" ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [snack]);

  // ---- every read and change of a playlist waits for the one before it ----
  const enqueue = useCallback(<T,>(ids: string[], run: () => Promise<T>): Promise<T> => {
    const before = ids.map((id) => queue.current[id] ?? Promise.resolve());
    const chain = Promise.allSettled(before).then(run);
    const settled = chain.catch(() => undefined);
    for (const id of ids) queue.current[id] = settled;
    return chain;
  }, []);

  // ---- loading ----
  const loadBoard = useCallback(async (id: string) => {
    try {
      const details = await managerApi.playlist(id);
      setBoards((b) => (b[id] ? { ...b, [id]: { ...details, status: "ready" } } : b));
      setPlaylists((ps) => ps.map((p) => (p.id === id ? { ...p, tracks_total: details.tracks_total, name: details.name } : p)));
    } catch (e) {
      const error = reason(e);
      setBoards((b) => (b[id] ? { ...b, [id]: { ...b[id], status: "error", error } } : b));
    }
  }, []);

  const reload = useCallback(
    (ids: string[]) => {
      for (const id of ids) enqueue([id], () => (boardsRef.current[id] ? loadBoard(id) : Promise.resolve()));
    },
    [enqueue, loadBoard]
  );

  const pin = useCallback(
    (playlist: ManagerPlaylist) => {
      if (boardsRef.current[playlist.id] || orderRef.current.includes(playlist.id)) return;
      if (orderRef.current.length >= MAX_BOARDS) {
        say("error", `${MAX_BOARDS} playlists are pinned. Unpin one to add another.`);
        return;
      }
      setBoards((b) => ({
        ...b,
        [playlist.id]: {
          id: playlist.id, name: playlist.name, image: playlist.image, editable: playlist.editable,
          tracks_total: playlist.tracks_total, truncated: false, tracks: [], status: "loading",
        },
      }));
      setOrder((o) => (o.includes(playlist.id) ? o : [...o, playlist.id]));
      enqueue([playlist.id], () => loadBoard(playlist.id));
    },
    [enqueue, loadBoard, say]
  );

  const loadPlaylists = useCallback(async () => {
    setList({ status: "loading" });
    try {
      const all = await managerApi.playlists();
      setPlaylists(all);
      setList({ status: "ready" });
      if (!restored.current) {
        restored.current = true;
        const byId = new Map(all.map((p) => [p.id, p]));
        for (const id of readSaved().pinned.slice(0, MAX_BOARDS)) {
          const saved = byId.get(id);
          if (saved) pin(saved);
        }
      }
    } catch (e) {
      setList({ status: "error", error: reason(e) });
    }
  }, [pin]);

  useEffect(() => {
    loadPlaylists();
  }, [loadPlaylists]);

  // Remember what was pinned and which playlists are vaults, once the first load is done.
  useEffect(() => {
    if (!restored.current) return;
    const vaults = Object.keys(vault).filter((id) => vault[id]);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ pinned: order, vault: vaults }));
  }, [order, vault]);

  // ---- derived ----
  const elsewhere = useMemo(() => boardsByTrack(order.map((id) => boards[id]).filter(Boolean)), [order, boards]);
  const boardNames = useMemo(() => Object.fromEntries(order.map((id) => [id, boards[id]?.name ?? ""])), [order, boards]);

  // ---- keys ----
  useEffect(() => {
    const sync = (e: KeyboardEvent) => {
      if (altRef.current !== e.altKey) {
        altRef.current = e.altKey;
        setAltDown(e.altKey);
      }
    };
    const blur = () => {
      altRef.current = false;
      setAltDown(false);
    };
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", sync);
      window.removeEventListener("keyup", sync);
      window.removeEventListener("blur", blur);
    };
  }, []);
  useEffect(() => {
    if (!selection || picker || confirm) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelection(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, picker, confirm]);

  // ---- changes: shown at once, then sent to Tidal ----
  const patchMeta = useCallback((summaries: (ManagerPlaylist | null)[]) => {
    const known = summaries.filter((s): s is ManagerPlaylist => s !== null);
    setBoards((b) => {
      const next = { ...b };
      for (const s of known) if (next[s.id]) next[s.id] = { ...next[s.id], tracks_total: s.tracks_total, name: s.name };
      return next;
    });
    setPlaylists((ps) => ps.map((p) => known.find((s) => s.id === p.id) ?? p));
  }, []);

  /** A change was refused or failed: show what Tidal really has, and say why. */
  const recover = useCallback(
    (ids: string[], error: unknown, action: string) => {
      const names = ids.map((id) => `“${boardsRef.current[id]?.name ?? "The playlist"}”`).join(" and ");
      if (error instanceof ApiError && error.message === "playlist_changed") {
        say("error", `${names} changed in Tidal, so nothing was ${action}. Showing the current version.`);
      } else {
        say("error", `Nothing was ${action}. ${reason(error)}`);
      }
      reload(ids);
    },
    [reload, say]
  );

  const reorder = useCallback(
    (boardId: string, uids: string[], toIndex: number) => {
      const board = boardsRef.current[boardId];
      if (!board || board.status !== "ready" || !board.editable) return;
      const { items, tracks } = refsFor(board, uids);
      const indices = items.map((item) => item.index);
      if (items.length === 0 || isNoopMove(indices, toIndex)) return;
      setBoards((b) => ({ ...b, [boardId]: { ...b[boardId], tracks: moveWithin(b[boardId].tracks, indices, toIndex) } }));
      const place = landingIndex(indices, toIndex) + 1;
      say("info", items.length === 1 ? `Moved “${tracks[0].name}” to #${place}` : `Moved ${songs(items.length)} to #${place}`);
      enqueue([boardId], () => managerApi.reorder(boardId, items, toIndex)).then(
        (result) => patchMeta([result.playlist]),
        (error) => recover([boardId], error, "moved")
      );
    },
    [enqueue, patchMeta, recover, say]
  );

  const transfer = useCallback(
    (sourceId: string, uids: string[], target: { id: string; name: string }, wantsCopy: boolean, toIndex?: number) => {
      const source = boardsRef.current[sourceId];
      if (!source || source.status !== "ready" || sourceId === target.id) return;
      const copy = wantsCopy || !source.editable;
      const { items, tracks } = refsFor(source, uids);
      if (items.length === 0) return;
      const targetBoard = boardsRef.current[target.id];
      const expected = targetBoard?.status === "ready" ? incoming(tracks, new Set(targetBoard.tracks.map((t) => t.id))) : null;

      setBoards((b) => {
        const next = { ...b };
        if (expected && next[target.id]) {
          const fresh = expected.map((track) => ({ ...track, uid: `local-${++nextId.current}` }));
          next[target.id] = { ...next[target.id], tracks: insertAt(next[target.id].tracks, fresh, toIndex ?? next[target.id].tracks.length) };
        }
        if (!copy) next[sourceId] = { ...next[sourceId], tracks: withoutIndices(next[sourceId].tracks, items.map((i) => i.index)) };
        return next;
      });
      setSelection((s) => (s?.boardId === sourceId ? null : s));

      enqueue([sourceId, target.id], () => managerApi.transfer({ sourceId, targetId: target.id, items, copy, toIndex })).then(
        (result) => {
          patchMeta([result.target, result.source]);
          const told = describeTransfer(
            { added: result.added.length, already: result.already_in_target.length, failed: result.failed.length, removeFailed: result.remove_failed },
            { copy, source: source.name, target: target.name, firstName: tracks[0].name }
          );
          say(told.kind, told.text);
          // If Tidal did something other than what was drawn, draw what Tidal has.
          const differs = result.remove_failed || result.failed.length > 0 || (expected !== null && expected.length !== result.added.length);
          if (differs) reload([sourceId, target.id]);
          else if (expected === null) reload([target.id]);
        },
        (error) => recover([sourceId, target.id], error, copy ? "copied" : "moved")
      );
    },
    [enqueue, patchMeta, recover, reload, say]
  );

  const removeSongs = useCallback(
    (boardId: string, uids: string[]) => {
      const board = boardsRef.current[boardId];
      if (!board || board.status !== "ready" || !board.editable || vaultRef.current[boardId]) return;
      const { items } = refsFor(board, uids);
      if (items.length === 0) return;
      setBoards((b) => ({ ...b, [boardId]: { ...b[boardId], tracks: withoutIndices(b[boardId].tracks, items.map((i) => i.index)) } }));
      setSelection((s) => (s?.boardId === boardId ? null : s));
      enqueue([boardId], () => managerApi.remove(boardId, items)).then(
        (result) => {
          patchMeta([result.playlist]);
          say("info", `Removed ${songs(items.length)} from “${board.name}”`);
        },
        (error) => recover([boardId], error, "removed")
      );
    },
    [enqueue, patchMeta, recover, say]
  );

  // ---- board actions (stable, so boards that did not change do not redraw) ----
  const unpin = useCallback((id: string) => {
    setOrder((o) => o.filter((x) => x !== id));
    setBoards((b) => {
      const next = { ...b };
      delete next[id];
      return next;
    });
    setSelection((s) => (s?.boardId === id ? null : s));
    setFilters((f) => {
      const next = { ...f };
      delete next[id];
      return next;
    });
  }, []);

  const toggleVault = useCallback(
    (id: string) => {
      const on = !vaultRef.current[id];
      setVault((v) => ({ ...v, [id]: on }));
      if (!on) setFilters((f) => (f[id]?.unsorted ? { ...f, [id]: { ...f[id], unsorted: false } } : f));
      const name = boardsRef.current[id]?.name ?? "This playlist";
      say("info", on ? `“${name}” is a vault: songs you take from it are copied, and nothing is removed from it.` : `“${name}” is no longer a vault.`);
    },
    [say]
  );

  const setFilter = useCallback((id: string, next: BoardFilter) => setFilters((f) => ({ ...f, [id]: next })), []);
  const select = useCallback(
    (boardId: string, uids: Set<string>, anchor: string | null) => setSelection(uids.size === 0 ? null : { boardId, uids, anchor }),
    []
  );
  const askDelete = useCallback((boardId: string) => setConfirm({ kind: "delete", boardId }), []);
  const reloadOne = useCallback(
    (id: string) => {
      setBoards((b) => (b[id] ? { ...b, [id]: { ...b[id], status: "loading", error: undefined } } : b));
      reload([id]);
    },
    [reload]
  );
  const nudge = useCallback(
    (boardId: string, uid: string, direction: -1 | 1) => {
      const board = boardsRef.current[boardId];
      const index = board?.tracks.findIndex((t) => t.uid === uid) ?? -1;
      if (!board || index < 0) return;
      if (direction === -1 && index > 0) reorder(boardId, [uid], index - 1);
      if (direction === 1 && index < board.tracks.length - 1) reorder(boardId, [uid], index + 2);
    },
    [reorder]
  );

  // ---- dragging ----
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const findDrop = useCallback((): Drop | null => {
    const { x, y } = pointer.current;
    const under = document.elementFromPoint(x, y);
    const boardEl = under?.closest<HTMLElement>("[data-board-id]");
    if (!under || !boardEl) return null;
    const boardId = boardEl.dataset.boardId!;
    const board = boardsRef.current[boardId];
    if (!board || board.status !== "ready" || !board.editable) return null;
    const rowEl = under.closest<HTMLElement>("[data-row-index]");
    if (rowEl) {
      const rect = rowEl.getBoundingClientRect();
      const after = y > rect.top + rect.height / 2 ? 1 : 0;
      return { boardId, index: Number(rowEl.dataset.rowIndex) + after, line: Number(rowEl.dataset.rowPos) + after };
    }
    return { boardId, index: Number(boardEl.dataset.boardCount), line: Number(boardEl.dataset.boardRows) };
  }, []);

  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = findDrop();
      const prev = dropRef.current;
      if (prev?.boardId === next?.boardId && prev?.index === next?.index && prev?.line === next?.line) return;
      dropRef.current = next;
      setDrop(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      // The pointer also knows whether ⌥ is held, even if the key went down elsewhere.
      if (e.pointerType === "mouse" && altRef.current !== e.altKey) {
        altRef.current = e.altKey;
        setAltDown(e.altKey);
      }
      schedule();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("scroll", schedule, true);
    schedule();
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", schedule, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [drag, findDrop]);

  function onDragStart(e: DragStartEvent) {
    const data = e.active.data.current as { boardId: string; uid: string } | undefined;
    const board = data && boardsRef.current[data.boardId];
    if (!data || !board || board.status !== "ready") return;
    const start = e.activatorEvent as PointerEvent;
    pointer.current = { x: start.clientX, y: start.clientY };
    let uids = [data.uid];
    if (selection?.boardId === data.boardId && selection.uids.has(data.uid)) {
      uids = board.tracks.filter((t) => selection.uids.has(t.uid)).map((t) => t.uid);
    } else if (selection) {
      setSelection(null);
    }
    dropRef.current = null;
    setDrop(null);
    setDrag({ boardId: data.boardId, uids });
  }

  function endDrag(apply: boolean) {
    const from = drag;
    // The last pointer position decides, even if the line has not been redrawn yet.
    const to = apply ? findDrop() : null;
    dropRef.current = null;
    setDrag(null);
    setDrop(null);
    if (!from || !to) return;
    if (to.boardId === from.boardId) {
      reorder(from.boardId, from.uids, to.index);
    } else {
      const target = boardsRef.current[to.boardId];
      if (target) transfer(from.boardId, from.uids, target, altRef.current || !!vaultRef.current[from.boardId], to.index);
    }
  }

  // ---- the phone shows one playlist at a time; keep track of which ----
  useEffect(() => {
    const root = scroller.current;
    if (!root || order.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (shown) setActiveBoard((shown.target as HTMLElement).dataset.boardId ?? null);
      },
      { root, threshold: 0.6 }
    );
    root.querySelectorAll("[data-board-id]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [order]);

  const showBoard = useCallback((id: string) => {
    scroller.current
      ?.querySelector(`[data-board-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, []);

  // A playlist pinned by hand scrolls into view; the ones restored on load do not.
  const justPinned = useRef<string | null>(null);
  useEffect(() => {
    if (!justPinned.current || !order.includes(justPinned.current)) return;
    showBoard(justPinned.current);
    justPinned.current = null;
  }, [order, showBoard]);

  function pinByHand(playlist: ManagerPlaylist) {
    justPinned.current = playlist.id;
    pin(playlist);
  }

  // ---- dialogs ----
  async function createPlaylist(name: string): Promise<ManagerPlaylist> {
    try {
      const created = await managerApi.create(name);
      setPlaylists((ps) => [created, ...ps]);
      return created;
    } catch (e) {
      throw new Error(e instanceof ApiError ? e.detail ?? e.message : "Could not create the playlist.");
    }
  }

  function sendSelection(target: ManagerPlaylist, copy: boolean) {
    if (!selection) return;
    const uids = [...selection.uids];
    setPicker(null);
    transfer(selection.boardId, uids, target, copy || !!vault[selection.boardId]);
  }

  async function runConfirm() {
    if (!confirm) return;
    const { boardId } = confirm;
    if (confirm.kind === "remove") {
      removeSongs(boardId, confirm.uids);
      setConfirm(null);
      return;
    }
    const name = boards[boardId]?.name ?? "the playlist";
    setBusy(true);
    try {
      await enqueue([boardId], () => managerApi.delete(boardId));
      unpin(boardId);
      setPlaylists((ps) => ps.filter((p) => p.id !== boardId));
      setVault((v) => {
        const next = { ...v };
        delete next[boardId];
        return next;
      });
      say("info", `Deleted “${name}”`);
    } catch (e) {
      say("error", `“${name}” was not deleted. ${reason(e)}`);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  // ---- render ----
  const selBoard = selection ? boards[selection.boardId] : undefined;
  const selLocked = !selBoard?.editable || !!(selection && vault[selection.boardId]);
  const dragBoard = drag ? boards[drag.boardId] : undefined;
  const dragTrack = drag && dragBoard ? dragBoard.tracks.find((t) => t.uid === drag.uids[0]) : undefined;
  const dragForcedCopy = !!drag && (!!vault[drag.boardId] || !dragBoard?.editable);
  const overOther = !!drag && !!drop && drop.boardId !== drag.boardId;
  const dragging = useMemo(() => new Set(drag?.uids ?? []), [drag]);
  const full = order.length >= MAX_BOARDS;

  return (
    <div className="h-full min-w-0 flex flex-col p-4 sm:p-6" style={{ background: "var(--bg-cream)" }}>
      <header className="flex items-center gap-3 mb-3 sm:mb-4">
        <h1 className="font-display text-2xl font-semibold leading-tight flex-1 min-w-0 truncate" style={{ color: "var(--text-dark)" }}>
          Playlist Manager
        </h1>
        {order.length > 0 && (
          <>
            <span className="hidden sm:inline text-sm" style={{ color: "var(--text-medium)" }}>
              {order.length} of {MAX_BOARDS} pinned
            </span>
            <button
              type="button"
              className="mgr-btn"
              data-variant="primary"
              onClick={() => setPicker({ mode: "pin" })}
              disabled={full}
              title={full ? `${MAX_BOARDS} playlists are pinned. Unpin one to add another.` : undefined}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add playlist
            </button>
          </>
        )}
      </header>

      {order.length > 1 && (
        <nav className="sm:hidden flex gap-1.5 overflow-x-auto mb-2 -mx-4 px-4 py-0.5" aria-label="Pinned playlists" style={{ scrollbarWidth: "none" }}>
          {order.map((id) => (
            <button
              key={id}
              type="button"
              className="mgr-btn flex-none"
              style={{ maxWidth: "11rem" }}
              aria-pressed={activeBoard === id}
              onClick={() => showBoard(id)}
            >
              <span className="truncate">{boards[id]?.name}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="flex-1 min-h-0">
        {order.length === 0 ? (
          <div className="h-full grid place-items-center text-center px-2">
            {list.status === "loading" ? (
              <div className="w-full max-w-sm" aria-busy="true" aria-label="Loading your playlists">
                <div className="mgr-skel mx-auto" style={{ width: "70%", height: 20 }} />
                <div className="mgr-skel mx-auto mt-3" style={{ width: "90%", height: 12 }} />
                <div className="mgr-skel mx-auto mt-5" style={{ width: 132, height: 36, borderRadius: 10 }} />
              </div>
            ) : list.status === "error" ? (
              <div className="max-w-sm">
                <h2 className="font-display text-lg font-semibold mb-2" style={{ color: "var(--text-dark)" }}>Could not load your playlists</h2>
                <p className="text-sm mb-5" style={{ color: "var(--text-medium)" }}>{list.error}</p>
                <button type="button" className="mgr-btn" data-variant="primary" onClick={loadPlaylists}>Try again</button>
              </div>
            ) : (
              <div className="max-w-sm">
                <h2 className="font-display text-lg font-semibold mb-2" style={{ color: "var(--text-dark)" }}>Pin the playlists you want to organise</h2>
                <p className="text-sm mb-5" style={{ color: "var(--text-medium)" }}>
                  Put a long playlist next to the smaller ones. Drag songs across, or select several and send them together.
                </p>
                <button type="button" className="mgr-btn" data-variant="primary" onClick={() => setPicker({ mode: "pin" })}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add playlist
                </button>
              </div>
            )}
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragStart={onDragStart}
            onDragEnd={() => endDrag(true)}
            onDragCancel={() => endDrag(false)}
            accessibility={{
              screenReaderInstructions: {
                draggable:
                  "To move this song with the keyboard, hold Alt and press the up or down arrow. To send it to another playlist, select it and use the buttons at the bottom of the page.",
              },
              announcements: {
                onDragStart: () => "Picked up.",
                onDragOver: () => undefined,
                onDragEnd: () => undefined,
                onDragCancel: () => "Move cancelled.",
              },
            }}
          >
            <div ref={scroller} className="mgr-boards">
              {order.map((id) =>
                boards[id] ? (
                  <Board
                    key={id}
                    board={boards[id]}
                    isVault={!!vault[id]}
                    onToggleVault={toggleVault}
                    filter={filters[id] ?? NO_FILTER}
                    onFilter={setFilter}
                    elsewhere={elsewhere}
                    boardNames={boardNames}
                    vaults={vault}
                    hasOtherBoards={order.length > 1}
                    selected={selection?.boardId === id ? selection.uids : NONE}
                    anchorUid={selection?.boardId === id ? selection.anchor : null}
                    onSelect={select}
                    dragging={drag?.boardId === id ? dragging : NONE}
                    dropLine={drop?.boardId === id ? drop.line : null}
                    isDropTarget={overOther && drop?.boardId === id}
                    onUnpin={unpin}
                    onDelete={askDelete}
                    onReload={reloadOne}
                    onNudge={nudge}
                    padBottom={selection?.boardId === id}
                  />
                ) : null
              )}
            </div>
            <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
              {drag && dragTrack && (
                <div
                  className="flex items-center gap-2.5 px-2.5 rounded-xl"
                  style={{ width: 300, height: 52, background: "var(--bg-cream)", border: "1px solid var(--border-light)", boxShadow: "0 8px 24px rgba(0,0,0,0.16)" }}
                >
                  <Cover src={dragTrack.image} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-tight truncate" style={{ color: "var(--text-dark)" }}>
                      {drag.uids.length > 1 ? songs(drag.uids.length) : dragTrack.name}
                    </p>
                    <p className="text-xs leading-tight mt-0.5 truncate" style={{ color: "var(--text-medium)" }}>
                      {!overOther
                        ? drag.uids.length > 1 ? `${dragTrack.name} and ${drag.uids.length - 1} more` : dragTrack.artist
                        : dragForcedCopy || altDown ? "Copy here" : "Move here · hold ⌥ to copy"}
                    </p>
                  </div>
                </div>
              )}
            </DragOverlay>
          </DndContext>
        )}
      </div>

      {selection && selBoard && (
        <div className="mgr-bar" role="toolbar" aria-label="Selected songs">
          <span className="text-sm font-medium whitespace-nowrap" style={{ color: "var(--text-dark)" }}>
            {selection.uids.size} selected
          </span>
          <div className="flex items-center gap-1.5">
            {!selLocked && (
              <button type="button" className="mgr-btn" data-variant="danger" onClick={() => setConfirm({ kind: "remove", boardId: selection.boardId, uids: [...selection.uids] })}>
                Remove
              </button>
            )}
            {!selLocked && (
              <button type="button" className="mgr-btn" aria-label="Move to another playlist" onClick={() => setPicker({ mode: "send", copy: false })}>
                <span>Move<span className="hidden sm:inline"> to…</span></span>
              </button>
            )}
            <button type="button" className="mgr-btn" data-variant="primary" aria-label="Copy to another playlist" onClick={() => setPicker({ mode: "send", copy: true })}>
              <span>Copy<span className="hidden sm:inline"> to…</span></span>
            </button>
            <button type="button" className="mgr-icon-btn" onClick={() => setSelection(null)} aria-label="Clear selection">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {snack && (
        <div
          key={snack.id}
          className="mgr-snack"
          data-kind={snack.kind}
          role={snack.kind === "error" ? "alert" : "status"}
          style={{ bottom: selection ? "5.25rem" : "1.25rem" }}
        >
          {snack.kind === "error" ? <AlertCircle className="w-4 h-4 flex-none" aria-hidden="true" /> : <Check className="w-4 h-4 flex-none" aria-hidden="true" />}
          <span className="min-w-0">{snack.text}</span>
          {snack.kind === "error" && (
            <button type="button" className="flex-none p-1 -mr-1 rounded" onClick={() => setSnacks((q) => q.slice(1))} aria-label="Dismiss" style={{ color: "inherit" }}>
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {picker?.mode === "pin" && (
        <PlaylistPicker
          title="Add a playlist"
          playlists={playlists}
          loading={list.status === "loading"}
          error={list.status === "error" ? list.error ?? "" : null}
          onRetry={loadPlaylists}
          excludeIds={order}
          pinnedIds={order}
          onPick={(playlist) => {
            setPicker(null);
            pinByHand(playlist);
          }}
          onCreate={async (name) => {
            const created = await createPlaylist(name);
            setPicker(null);
            pinByHand(created);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker?.mode === "send" && selection && selBoard && (
        <PlaylistPicker
          title={`${picker.copy ? "Copy" : "Move"} ${songs(selection.uids.size)} to…`}
          hint={
            picker.copy
              ? `They stay in “${selBoard.name}”. Songs the playlist already has are skipped.`
              : `They leave “${selBoard.name}”. Songs the playlist already has are not added twice.`
          }
          playlists={playlists}
          loading={list.status === "loading"}
          error={list.status === "error" ? list.error ?? "" : null}
          onRetry={loadPlaylists}
          excludeIds={[selection.boardId]}
          pinnedIds={order}
          onPick={(playlist) => sendSelection(playlist, picker.copy)}
          onCreate={async (name) => {
            const created = await createPlaylist(name);
            if (orderRef.current.length < MAX_BOARDS) pin(created);
            sendSelection(created, picker.copy);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {confirm?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete “${boards[confirm.boardId]?.name}”?`}
          body={`The playlist and its ${songs(boards[confirm.boardId]?.tracks.length ?? 0)} are deleted from your Tidal account. This cannot be undone from here.`}
          confirmLabel="Delete playlist"
          busy={busy}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === "remove" && (
        <ConfirmDialog
          title={`Remove ${songs(confirm.uids.length)} from “${boards[confirm.boardId]?.name}”?`}
          body={
            confirm.uids.length === 1
              ? "It is only taken out of this playlist. Your other playlists keep it."
              : "They are only taken out of this playlist. Your other playlists keep them."
          }
          confirmLabel="Remove"
          busy={false}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
