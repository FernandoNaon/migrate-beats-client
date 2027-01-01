import { useId, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { ApiError, shelfApi, type ShelfMatch, type ShelfRecord } from "../../lib/api";
import { EMPTY_DRAFT, canonicalBarcode, draftProblem, fieldsOf, reasonOf, type RecordDraft } from "../../lib/shelfModel";
import { useDialog } from "../../lib/useDialog";
import { MatchList, RecordFields } from "./RecordParts";
import Scanner from "./Scanner";

type Tab = "scan" | "search" | "manual";
const TABS: { id: Tab; label: string }[] = [
  { id: "scan", label: "Scan" },
  { id: "search", label: "Search" },
  { id: "manual", label: "By hand" },
];

type Lookup =
  | { phase: "idle" }
  | { phase: "looking"; what: string }
  | { phase: "found"; what: string; matches: ShelfMatch[] }
  | { phase: "failed"; what: string; message: string };

const IDLE: Lookup = { phase: "idle" };

interface Props {
  onAdded: (record: ShelfRecord) => void;
  onClose: () => void;
}

/** Adds records to the shelf: scan a barcode, search by name, or type one in. It stays
 *  open after each record, because a collection is added one sleeve after another. */
export default function AddRecordDialog({ onAdded, onClose }: Props) {
  const ref = useDialog(onClose);
  const titleId = useId();
  const tabsId = useId();

  const [tab, setTab] = useState<Tab>("scan");
  const [notice, setNotice] = useState<string | null>(null);
  const [owned, setOwned] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  const [scan, setScan] = useState<Lookup>(IDLE);
  const scanRef = useRef(scan);
  scanRef.current = scan;
  // The sleeve is still in front of the camera right after its record was handled: that
  // barcode is ignored until it has been out of view for a moment.
  const ignore = useRef<{ code: string; until: number } | null>(null);

  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState<Lookup>(IDLE);

  const [draft, setDraft] = useState<RecordDraft>(EMPTY_DRAFT);
  const [carriedBarcode, setCarriedBarcode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualDuplicate, setManualDuplicate] = useState(false);

  const remember = (ids: string[]) => setOwned((prev) => new Set([...prev, ...ids]));

  function show(next: Tab) {
    setTab(next);
    setAddError(null);
  }

  // ---- scan

  async function lookUp(code: string) {
    setNotice(null);
    setAddError(null);
    setScan({ phase: "looking", what: code });
    try {
      const found = await shelfApi.lookup(code);
      remember(found.owned);
      setScan({ phase: "found", what: found.barcode, matches: found.matches });
    } catch (e) {
      setScan({ phase: "failed", what: code, message: reasonOf(e) });
    }
  }

  function onCode(code: string) {
    if (scanRef.current.phase !== "idle") return;
    const seen = ignore.current;
    if (seen && seen.code === canonicalBarcode(code) && Date.now() < seen.until) {
      seen.until = Date.now() + 1500;
      return;
    }
    lookUp(code);
  }

  function scanAgain() {
    const current = scanRef.current;
    ignore.current = current.phase === "idle" ? null : { code: canonicalBarcode(current.what), until: Date.now() + 4000 };
    setAddError(null);
    setScan(IDLE);
  }

  // ---- search

  async function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const what = [artist.trim(), title.trim()].filter(Boolean).join(" – ");
    if (!what) return;
    setNotice(null);
    setAddError(null);
    setSearch({ phase: "looking", what });
    try {
      const found = await shelfApi.search(artist, title);
      remember(found.owned);
      setSearch({ phase: "found", what, matches: found.matches });
    } catch (e) {
      setSearch({ phase: "failed", what, message: reasonOf(e) });
    }
  }

  // ---- adding

  async function add(match: ShelfMatch, anotherCopy: boolean) {
    setAdding(match.source_id);
    setAddError(null);
    try {
      const record = await shelfApi.add(match, anotherCopy);
      remember([match.source_id]);
      onAdded(record);
      if (tab === "scan") {
        setNotice(`Added “${record.title}”. Scan the next one.`);
        scanAgain();
      } else {
        setNotice(`Added “${record.title}”.`);
      }
    } catch (e) {
      if (e instanceof ApiError && e.message === "duplicate") {
        remember([match.source_id]);
        setAddError("That pressing is already on your shelf. Use “Add a copy” to keep both.");
      } else {
        setAddError(reasonOf(e));
      }
    } finally {
      setAdding(null);
    }
  }

  async function saveByHand(anotherCopy: boolean, e?: React.FormEvent) {
    e?.preventDefault();
    const problem = draftProblem(draft);
    setManualDuplicate(false);
    setManualError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const record = await shelfApi.add({ ...fieldsOf(draft), barcode: carriedBarcode }, anotherCopy);
      onAdded(record);
      setNotice(`Added “${record.title}”.`);
      setDraft(EMPTY_DRAFT);
      setCarriedBarcode(null);
    } catch (e) {
      if (e instanceof ApiError && e.message === "duplicate") setManualDuplicate(true);
      else setManualError(reasonOf(e));
    } finally {
      setSaving(false);
    }
  }

  function byHandWith(barcode: string) {
    setCarriedBarcode(barcode);
    show("manual");
  }

  function onTabKey(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id;
    show(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  }

  const results = (lookup: Extract<Lookup, { phase: "found" }>) => (
    <>
      {addError && <p role="alert" className="text-sm mb-2" style={{ color: "var(--danger)" }}>{addError}</p>}
      <MatchList matches={lookup.matches} owned={owned} adding={adding} onAdd={add} />
    </>
  );

  return (
    <div className="mgr-dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="mgr-dialog shelf-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <h2 id={titleId} className="font-display text-lg font-semibold leading-tight flex-1">Add a record</h2>
          <button type="button" className="mgr-icon-btn -mr-1" onClick={onClose} aria-label="Close">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4">
          <div role="tablist" aria-label="How to add it" className="shelf-tabs" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`${tabsId}-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`${tabsId}-panel`}
                tabIndex={tab === t.id ? 0 : -1}
                {...(t.id === "scan" ? { "data-autofocus": true } : {})}
                onClick={() => show(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${tab}`} className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          <p role="status" className="text-sm font-medium empty:hidden mb-3" style={{ color: "var(--green-primary)" }}>{notice}</p>

          {tab === "scan" && (
            <>
              {/* The scanner stays mounted (camera on) while a result is on screen. */}
              <div hidden={scan.phase !== "idle"}>
                <Scanner active={scan.phase === "idle"} onCode={onCode} />
              </div>
              {scan.phase === "looking" && (
                <div className="py-10 text-center" role="status">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-3" aria-hidden="true" />
                  <p className="text-sm font-medium">Looking up {scan.what}…</p>
                  <p className="text-sm mt-1" style={{ color: "var(--text-medium)" }}>This can take a few seconds.</p>
                </div>
              )}
              {scan.phase === "found" && scan.matches.length > 0 && (
                <>
                  <p className="text-sm mb-2" style={{ color: "var(--text-medium)" }}>
                    Barcode {scan.what}
                    {scan.matches.length > 1 && ` matches ${scan.matches.length} pressings. Pick yours.`}
                  </p>
                  {results(scan)}
                  <button type="button" className="mgr-btn w-full mt-3" onClick={scanAgain}>Scan another</button>
                </>
              )}
              {scan.phase === "found" && scan.matches.length === 0 && (
                <div className="py-6 text-center">
                  <p className="text-sm font-medium">No record found for barcode {scan.what}.</p>
                  <p className="text-sm mt-1 mb-4" style={{ color: "var(--text-medium)" }}>
                    The database does not know this pressing. Find the album by name, or type it in.
                  </p>
                  <div className="flex flex-col gap-2">
                    <button type="button" className="mgr-btn" data-variant="primary" onClick={() => show("search")}>Search by name</button>
                    <button type="button" className="mgr-btn" onClick={() => byHandWith(scan.what)}>Add by hand</button>
                    <button type="button" className="mgr-btn" data-variant="ghost" onClick={scanAgain}>Scan another</button>
                  </div>
                </div>
              )}
              {scan.phase === "failed" && (
                <div className="py-6 text-center">
                  <p role="alert" className="text-sm font-medium">Could not look up {scan.what}.</p>
                  <p className="text-sm mt-1 mb-4" style={{ color: "var(--text-medium)" }}>{scan.message}</p>
                  <div className="flex flex-col gap-2">
                    <button type="button" className="mgr-btn" data-variant="primary" onClick={() => lookUp(scan.what)}>Try again</button>
                    <button type="button" className="mgr-btn" data-variant="ghost" onClick={scanAgain}>Scan another</button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "search" && (
            <>
              <form onSubmit={runSearch} className="flex flex-col gap-2 mb-3">
                <input className="mgr-input" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist" aria-label="Artist" autoComplete="off" />
                <input className="mgr-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Album title" aria-label="Album title" autoComplete="off" />
                <button type="submit" className="mgr-btn" data-variant="primary" disabled={search.phase === "looking" || !(artist.trim() || title.trim())}>
                  {search.phase === "looking" && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {search.phase === "looking" ? "Searching…" : "Search"}
                </button>
              </form>
              {search.phase === "looking" && (
                <p role="status" className="text-sm text-center py-4" style={{ color: "var(--text-medium)" }}>This can take a few seconds.</p>
              )}
              {search.phase === "found" && search.matches.length > 0 && (
                <>
                  <p className="text-sm mb-2" style={{ color: "var(--text-medium)" }}>
                    {search.matches.length === 1 ? "1 pressing" : `${search.matches.length} pressings`}
                    {search.matches.length >= 25 && ", the first ones found. Add the other field to narrow it down"}.
                  </p>
                  {results(search)}
                </>
              )}
              {search.phase === "found" && search.matches.length === 0 && (
                <div className="py-6 text-center">
                  <p className="text-sm font-medium">Nothing found for “{search.what}”.</p>
                  <p className="text-sm mt-1 mb-4" style={{ color: "var(--text-medium)" }}>Check the spelling, try only the artist, or type the record in.</p>
                  <button type="button" className="mgr-btn" onClick={() => show("manual")}>Add by hand</button>
                </div>
              )}
              {search.phase === "failed" && (
                <div className="py-6 text-center">
                  <p role="alert" className="text-sm font-medium">The search did not go through.</p>
                  <p className="text-sm mt-1 mb-4" style={{ color: "var(--text-medium)" }}>{search.message}</p>
                  <button type="button" className="mgr-btn" data-variant="primary" onClick={() => runSearch()}>Try again</button>
                </div>
              )}
            </>
          )}

          {tab === "manual" && (
            <form onSubmit={(e) => saveByHand(false, e)} noValidate>
              <RecordFields draft={draft} onChange={(next) => { setDraft(next); setManualError(null); setManualDuplicate(false); }} disabled={saving} />
              {carriedBarcode && (
                <p className="text-sm mt-3" style={{ color: "var(--text-medium)" }}>Barcode {carriedBarcode} will be saved with it.</p>
              )}
              {manualError && <p role="alert" className="text-sm mt-3" style={{ color: "var(--danger)" }}>{manualError}</p>}
              {manualDuplicate ? (
                <div className="mt-3">
                  <p role="alert" className="text-sm mb-2">This record is already on your shelf.</p>
                  <button type="button" className="mgr-btn w-full" onClick={() => saveByHand(true)} disabled={saving}>
                    {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    Add another copy
                  </button>
                </div>
              ) : (
                <button type="submit" className="mgr-btn w-full mt-4" data-variant="primary" disabled={saving}>
                  {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Add to shelf
                </button>
              )}
            </form>
          )}
        </div>

        <div className="px-4 py-3" style={{ borderTop: "1px solid var(--border-light)" }}>
          <button type="button" className="mgr-btn w-full" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
