import { useId, useMemo, useState } from "react";
import { ExternalLink, Loader2, X } from "lucide-react";
import { shelfApi, type ShelfRecord } from "../../lib/api";
import { changedFields, countryName, draftOf, draftProblem, reasonOf, recordLine, type RecordDraft } from "../../lib/shelfModel";
import { useDialog } from "../../lib/useDialog";
import { RecordCover, RecordFields } from "./RecordParts";

interface Props {
  record: ShelfRecord;
  onSaved: (record: ShelfRecord) => void;
  onRemoved: (record: ShelfRecord) => void;
  onClose: () => void;
}

const addedOn = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : null;

/** One record: its details, editable, and the way to take it off the shelf. */
export default function RecordDialog({ record, onSaved, onRemoved, onClose }: Props) {
  const ref = useDialog(onClose);
  const titleId = useId();
  const initial = useMemo(() => draftOf(record), [record]);
  const [draft, setDraft] = useState<RecordDraft>(initial);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const changes = changedFields(initial, draft);
  const dirty = Object.keys(changes).length > 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = draftProblem(draft);
    setError(problem);
    if (problem || !dirty) return;
    setBusy("save");
    try {
      onSaved(await shelfApi.update(record.id, changes));
    } catch (err) {
      setError(reasonOf(err));
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    setError(null);
    try {
      await shelfApi.remove(record.id);
      onRemoved(record);
    } catch (err) {
      setError(reasonOf(err));
      setBusy(null);
      setConfirmingRemove(false);
    }
  }

  const facts = [
    countryName(record.country) && `Released in ${countryName(record.country)}`,
    record.barcode && `Barcode ${record.barcode}`,
    addedOn(record.added_at) && `Added ${addedOn(record.added_at)}`,
  ].filter(Boolean);

  return (
    // A click outside closes only when there is nothing to lose.
    <div className="mgr-dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}>
      <div ref={ref} className="mgr-dialog shelf-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <form onSubmit={save} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex items-start gap-3 px-4 pt-4 pb-3">
            <div className="w-20 flex-none">
              <RecordCover cover={record.cover} coverAlt={record.cover_alt} title={record.title} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="font-display text-lg font-semibold leading-tight">{record.title}</h2>
              <p className="text-sm" style={{ color: "var(--text-medium)" }}>{record.artist}</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-medium)" }}>{recordLine(record)}</p>
            </div>
            <button type="button" className="mgr-icon-btn -mr-1 -mt-1" onClick={onClose} aria-label="Close">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3">
            <RecordFields draft={draft} onChange={(next) => { setDraft(next); setError(null); }} disabled={busy !== null} />
            {facts.length > 0 && (
              <p className="text-xs mt-3" style={{ color: "var(--text-medium)" }}>{facts.join(" · ")}</p>
            )}
            {record.source === "musicbrainz" && record.source_id && (
              <a
                className="text-xs mt-1 inline-flex items-center gap-1 underline"
                style={{ color: "var(--text-medium)" }}
                href={`https://musicbrainz.org/release/${record.source_id}`}
                target="_blank"
                rel="noreferrer"
              >
                See this pressing on MusicBrainz
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            {error && <p role="alert" className="text-sm mt-3" style={{ color: "var(--danger)" }}>{error}</p>}
          </div>

          <div className="flex items-center gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border-light)" }}>
            {confirmingRemove ? (
              <>
                <p className="text-sm flex-1 min-w-0">Take it off your shelf?</p>
                {/* Takes focus when the question appears, so Enter keeps the record. */}
                <button type="button" className="mgr-btn" autoFocus onClick={() => setConfirmingRemove(false)} disabled={busy !== null}>Keep</button>
                <button type="button" className="mgr-btn" data-variant="danger-solid" onClick={remove} disabled={busy !== null}>
                  {busy === "remove" && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Remove
                </button>
              </>
            ) : (
              <>
                <button type="button" className="mgr-btn" data-variant="danger" onClick={() => setConfirmingRemove(true)} disabled={busy !== null}>
                  Remove
                </button>
                <span className="flex-1" />
                <button type="submit" className="mgr-btn" data-variant="primary" disabled={!dirty || busy !== null}>
                  {busy === "save" && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Save changes
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
