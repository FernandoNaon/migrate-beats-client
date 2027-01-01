import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2, Music, Plus, Search, X } from "lucide-react";
import type { ManagerPlaylist } from "../../lib/api";
import { songs } from "../../lib/managerModel";

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

/** Dialog behaviour: Escape closes, Tab stays inside, and focus returns to where it was. */
function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = ref.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    (node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0])?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  return ref;
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Cover({ src, size }: { src: string | null; size: number }) {
  const style = { width: size, height: size, borderRadius: size > 40 ? 10 : 6 };
  if (src) {
    return <img src={src} alt="" loading="lazy" decoding="async" className="object-cover flex-none" style={style} />;
  }
  return (
    <div className="flex-none grid place-items-center" style={{ ...style, background: "var(--bg-cream)", color: "var(--text-medium)" }}>
      <Music style={{ width: size / 2.2, height: size / 2.2 }} aria-hidden="true" />
    </div>
  );
}

interface PickerProps {
  title: string;
  /** One line under the title saying what picking does. */
  hint?: string;
  playlists: ManagerPlaylist[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Playlists that cannot be picked here (already pinned, or the source of the songs). */
  excludeIds: string[];
  pinnedIds: string[];
  onPick: (playlist: ManagerPlaylist) => void;
  /** Creates a playlist with that name and uses it as if it had been picked. */
  onCreate: (name: string) => Promise<void>;
  onClose: () => void;
}

export function PlaylistPicker({
  title, hint, playlists, loading, error, onRetry, excludeIds, pinnedIds, onPick, onCreate, onClose,
}: PickerProps) {
  const ref = useDialog(onClose);
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const name = query.trim();
  const shown = useMemo(() => {
    const q = fold(name);
    return playlists.filter((p) => !excludeIds.includes(p.id) && (!q || fold(p.name).includes(q)));
  }, [playlists, excludeIds, name]);
  const canCreate = name.length > 0 && !playlists.some((p) => fold(p.name) === fold(name));

  async function create() {
    if (!canCreate || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      await onCreate(name);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Could not create the playlist.");
      setCreating(false);
    }
  }

  return (
    <div className="mgr-dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="mgr-dialog" style={{ height: "min(80vh, 36rem)" }} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="flex items-start gap-3 px-4 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-lg font-semibold leading-tight">{title}</h2>
            {hint && <p className="text-sm mt-0.5" style={{ color: "var(--text-medium)" }}>{hint}</p>}
          </div>
          <button type="button" className="mgr-icon-btn -mr-1 -mt-1" onClick={onClose} aria-label="Close">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-medium)" }} aria-hidden="true" />
            <input
              data-autofocus
              type="text"
              className="mgr-input"
              style={{ paddingLeft: "2rem" }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                if (shown.length > 0) onPick(shown[0]);
                else create();
              }}
              placeholder="Search, or name a new playlist"
              aria-label="Search playlists, or type a name to create one"
              autoComplete="off"
            />
          </div>
          {createError && <p role="alert" className="text-sm mt-2" style={{ color: "var(--danger)" }}>{createError}</p>}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2" style={{ borderTop: "1px solid var(--border-light)" }}>
          {loading ? (
            <ul aria-busy="true" aria-label="Loading playlists" className="py-2">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 px-2 py-2">
                  <div className="mgr-skel" style={{ width: 40, height: 40, borderRadius: 10 }} />
                  <div className="flex-1">
                    <div className="mgr-skel" style={{ width: `${55 - i * 5}%`, height: 12 }} />
                    <div className="mgr-skel mt-2" style={{ width: 56, height: 10 }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : error ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm mb-3" style={{ color: "var(--text-medium)" }}>Could not load your playlists. {error}</p>
              <button type="button" className="mgr-btn" onClick={onRetry}>Try again</button>
            </div>
          ) : (
            <ul className="py-2">
              {shown.map((playlist) => (
                <li key={playlist.id}>
                  <button
                    type="button"
                    onClick={() => onPick(playlist)}
                    className="w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left hover:bg-[var(--bg-warm)]"
                  >
                    <Cover src={playlist.image} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium truncate">{playlist.name}</span>
                      <span className="block text-xs" style={{ color: "var(--text-medium)" }}>{songs(playlist.tracks_total)}</span>
                    </span>
                    {pinnedIds.includes(playlist.id) && <span className="mgr-tag">Pinned</span>}
                  </button>
                </li>
              ))}
              {canCreate && (
                <li>
                  <button
                    type="button"
                    onClick={create}
                    disabled={creating}
                    className="w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left hover:bg-[var(--bg-warm)] disabled:opacity-60"
                  >
                    <span className="grid place-items-center flex-none" style={{ width: 40, height: 40, borderRadius: 10, border: "1px dashed var(--border-light)", color: "var(--green-primary)" }}>
                      {creating ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-medium truncate">Create “{name}”</span>
                  </button>
                </li>
              )}
              {shown.length === 0 && !canCreate && (
                <li className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-medium)" }}>
                  {playlists.length === 0
                    ? "You have no playlists in Tidal yet. Type a name to create one."
                    : name
                      ? "That playlist is already here."
                      : "Every playlist is already pinned. Type a name to create a new one."}
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

interface ConfirmProps {
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, body, confirmLabel, busy, onConfirm, onCancel }: ConfirmProps) {
  const ref = useDialog(onCancel);
  const titleId = useId();
  const bodyId = useId();
  return (
    <div className="mgr-dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={ref} className="mgr-dialog p-5" style={{ maxWidth: "24rem" }} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId}>
        <h2 id={titleId} className="font-display text-lg font-semibold leading-tight">{title}</h2>
        <p id={bodyId} className="text-sm mt-2" style={{ color: "var(--text-medium)" }}>{body}</p>
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" className="mgr-btn" data-autofocus onClick={onCancel}>Cancel</button>
          <button type="button" className="mgr-btn" data-variant="danger-solid" onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
