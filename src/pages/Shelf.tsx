import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Check, Library, Plus, Search, X } from "lucide-react";
import AddRecordDialog from "../components/shelf/AddRecordDialog";
import RecordDialog from "../components/shelf/RecordDialog";
import { RecordCover } from "../components/shelf/RecordParts";
import { useAuth } from "../context/AuthContext";
import { shelfApi, type ShelfRecord } from "../lib/api";
import { SORTS, filterRecords, reasonOf, recordLine, recordsLabel, sortRecords, type ShelfSort } from "../lib/shelfModel";

const STORAGE_KEY = "audiora.shelf";

function storedSort(): ShelfSort {
  try {
    const sort = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}").sort;
    return SORTS.some((s) => s.value === sort) ? sort : "added";
  } catch {
    return "added";
  }
}

interface Snack {
  id: number;
  text: string;
  kind: "info" | "error";
}

/** The user's physical records: a grid to browse, and the way to add, edit and remove. */
export default function Shelf() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [records, setRecords] = useState<ShelfRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ShelfSort>(storedSort);
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<ShelfRecord | null>(null);
  const [snack, setSnack] = useState<Snack | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/");
  }, [authLoading, isAuthenticated, navigate]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setRecords((await shelfApi.records()).records);
    } catch (e) {
      setLoadError(reasonOf(e));
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated, load]);

  useEffect(() => {
    if (!snack || snack.kind === "error") return;
    const timer = window.setTimeout(() => setSnack(null), 3200);
    return () => window.clearTimeout(timer);
  }, [snack]);

  function chooseSort(next: ShelfSort) {
    setSort(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sort: next }));
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }

  const shown = useMemo(() => sortRecords(filterRecords(records ?? [], query), sort), [records, query, sort]);
  const total = records?.length ?? 0;

  return (
    <div className="min-h-full min-w-0 p-4 sm:p-6" style={{ background: "var(--bg-cream)" }}>
      <header className="flex items-center gap-3 mb-4">
        <h1 className="font-display text-2xl font-semibold leading-tight flex-1 min-w-0 truncate" style={{ color: "var(--text-dark)" }}>
          Shelf
        </h1>
        {total > 0 && (
          <>
            <span className="text-sm" style={{ color: "var(--text-medium)" }}>
              {query.trim() ? `${shown.length} of ${recordsLabel(total)}` : recordsLabel(total)}
            </span>
            <button type="button" className="mgr-btn" data-variant="primary" onClick={() => setAdding(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add record
            </button>
          </>
        )}
      </header>

      {loadError ? (
        <div className="py-16 text-center">
          <p className="text-sm mb-3" style={{ color: "var(--text-medium)" }}>Could not load your shelf. {loadError}</p>
          <button type="button" className="mgr-btn" onClick={load}>Try again</button>
        </div>
      ) : records === null ? (
        <ul className="shelf-grid" aria-busy="true" aria-label="Loading your shelf">
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i}>
              <div className="mgr-skel" style={{ aspectRatio: "1", borderRadius: 10 }} />
              <div className="mgr-skel mt-2" style={{ width: "80%", height: 12 }} />
              <div className="mgr-skel mt-2" style={{ width: "55%", height: 10 }} />
            </li>
          ))}
        </ul>
      ) : total === 0 ? (
        <div className="py-16 text-center max-w-sm mx-auto">
          <Library className="w-8 h-8 mx-auto mb-3" style={{ color: "var(--text-medium)" }} aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold mb-1">Your shelf is empty</h2>
          <p className="text-sm mb-5" style={{ color: "var(--text-medium)" }}>
            Add the records you own: scan the barcode on the sleeve, search by name, or type one in.
          </p>
          <button type="button" className="mgr-btn" data-variant="primary" onClick={() => setAdding(true)}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add record
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-2 mb-4">
            <div className="relative flex-1 min-w-0 sm:max-w-xs">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-medium)" }} aria-hidden="true" />
              <input
                type="search"
                className="mgr-input"
                style={{ paddingLeft: "2rem" }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter"
                aria-label="Filter your shelf"
                autoComplete="off"
              />
            </div>
            <select
              className="mgr-input flex-none"
              style={{ width: "auto" }}
              value={sort}
              onChange={(e) => chooseSort(e.target.value as ShelfSort)}
              aria-label="Sort by"
            >
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>

          {shown.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm mb-3" style={{ color: "var(--text-medium)" }}>Nothing on your shelf matches “{query.trim()}”.</p>
              <button type="button" className="mgr-btn" onClick={() => setQuery("")}>Clear filter</button>
            </div>
          ) : (
            <ul className="shelf-grid">
              {shown.map((record) => (
                <li key={record.id}>
                  <button type="button" className="shelf-card" onClick={() => setOpened(record)}>
                    <RecordCover cover={record.cover} coverAlt={record.cover_alt} title={record.title} />
                    <span className="block text-sm font-medium truncate mt-2">{record.title}</span>
                    <span className="block text-sm truncate" style={{ color: "var(--text-medium)" }}>{record.artist}</span>
                    <span className="block text-xs truncate" style={{ color: "var(--text-medium)" }}>{recordLine(record)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {adding && (
        <AddRecordDialog
          onAdded={(record) => setRecords((prev) => [record, ...(prev ?? [])])}
          onClose={() => setAdding(false)}
        />
      )}

      {opened && (
        <RecordDialog
          key={opened.id}
          record={opened}
          onClose={() => setOpened(null)}
          onSaved={(saved) => {
            setRecords((prev) => (prev ?? []).map((r) => (r.id === saved.id ? saved : r)));
            setOpened(null);
            setSnack({ id: Date.now(), text: `Saved “${saved.title}”.`, kind: "info" });
          }}
          onRemoved={(removed) => {
            setRecords((prev) => (prev ?? []).filter((r) => r.id !== removed.id));
            setOpened(null);
            setSnack({ id: Date.now(), text: `Removed “${removed.title}” from your shelf.`, kind: "info" });
          }}
        />
      )}

      {snack && (
        <div key={snack.id} className="mgr-snack" data-kind={snack.kind} role={snack.kind === "error" ? "alert" : "status"} style={{ bottom: "1.25rem" }}>
          {snack.kind === "error" ? <AlertCircle className="w-4 h-4 flex-none" aria-hidden="true" /> : <Check className="w-4 h-4 flex-none" aria-hidden="true" />}
          <span className="min-w-0">{snack.text}</span>
          {snack.kind === "error" && (
            <button type="button" className="flex-none p-1 -mr-1 rounded" onClick={() => setSnack(null)} aria-label="Dismiss" style={{ color: "inherit" }}>
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
