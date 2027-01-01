import { useId, useState } from "react";
import { Check, Disc3, Loader2 } from "lucide-react";
import type { ShelfMatch } from "../../lib/api";
import { MEDIUMS, pressingLine, type RecordDraft } from "../../lib/shelfModel";

/** A record's cover: this pressing's, else any pressing's, else a placeholder. The image
 *  addresses are guesses (the cover archive has no art for many pressings), so a missing
 *  one is normal. */
export function RecordCover({ cover, coverAlt, title }: { cover: string | null; coverAlt: string | null; title: string }) {
  const sources = [cover, coverAlt].filter((src): src is string => Boolean(src));
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  return (
    <div className="shelf-cover">
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed((n) => n + 1)}
        />
      ) : (
        <Disc3 className="w-1/3 h-1/3 opacity-50" aria-label={`No cover for ${title}`} />
      )}
    </div>
  );
}

interface FormProps {
  draft: RecordDraft;
  onChange: (draft: RecordDraft) => void;
  disabled?: boolean;
}

/** The fields of a record, for adding by hand and for editing. */
export function RecordFields({ draft, onChange, disabled }: FormProps) {
  const id = useId();
  const set = <K extends keyof RecordDraft>(key: K) => (e: { target: { value: string } }) =>
    onChange({ ...draft, [key]: e.target.value });
  return (
    <fieldset disabled={disabled} className="grid grid-cols-2 gap-x-3 gap-y-3 min-w-0">
      <div className="col-span-2">
        <label htmlFor={`${id}-title`} className="shelf-label">Title</label>
        <input id={`${id}-title`} className="mgr-input" value={draft.title} onChange={set("title")} required autoComplete="off" />
      </div>
      <div className="col-span-2">
        <label htmlFor={`${id}-artist`} className="shelf-label">Artist</label>
        <input id={`${id}-artist`} className="mgr-input" value={draft.artist} onChange={set("artist")} required autoComplete="off" />
      </div>
      <div>
        <label htmlFor={`${id}-year`} className="shelf-label">Year</label>
        <input id={`${id}-year`} className="mgr-input" value={draft.year} onChange={set("year")} inputMode="numeric" maxLength={4} autoComplete="off" />
      </div>
      <div>
        <label htmlFor={`${id}-medium`} className="shelf-label">Format</label>
        <select id={`${id}-medium`} className="mgr-input" value={draft.medium} onChange={set("medium")}>
          <option value="">Not set</option>
          {MEDIUMS.map((medium) => <option key={medium.value} value={medium.value}>{medium.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-label`} className="shelf-label">Label</label>
        <input id={`${id}-label`} className="mgr-input" value={draft.label} onChange={set("label")} autoComplete="off" />
      </div>
      <div>
        <label htmlFor={`${id}-cat`} className="shelf-label">Catalog number</label>
        <input id={`${id}-cat`} className="mgr-input" value={draft.catalog_number} onChange={set("catalog_number")} autoComplete="off" />
      </div>
      <div className="col-span-2">
        <label htmlFor={`${id}-notes`} className="shelf-label">Notes</label>
        <textarea id={`${id}-notes`} className="mgr-input shelf-textarea" rows={3} value={draft.notes} onChange={set("notes")} maxLength={2000} />
      </div>
    </fieldset>
  );
}

interface MatchListProps {
  matches: ShelfMatch[];
  /** `source_id`s already on the shelf. */
  owned: Set<string>;
  /** The `source_id` being added right now. */
  adding: string | null;
  onAdd: (match: ShelfMatch, anotherCopy: boolean) => void;
}

/** The pressings a lookup found, each with its own Add button. */
export function MatchList({ matches, owned, adding, onAdd }: MatchListProps) {
  return (
    <ul className="flex flex-col">
      {matches.map((match) => {
        const have = owned.has(match.source_id);
        const busy = adding === match.source_id;
        return (
          <li key={match.source_id} className="shelf-match">
            <div className="w-12 flex-none">
              <RecordCover cover={match.cover} coverAlt={match.cover_alt} title={match.title} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{match.title}</p>
              <p className="text-sm truncate" style={{ color: "var(--text-medium)" }}>{match.artist}</p>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-medium)" }}>{pressingLine(match) || "No details"}</p>
              {have && (
                <p className="text-xs mt-1 flex items-center gap-1 font-medium">
                  <Check className="w-3.5 h-3.5" style={{ color: "var(--green-primary)" }} aria-hidden="true" />
                  On your shelf
                </p>
              )}
            </div>
            <button
              type="button"
              className="mgr-btn flex-none"
              data-variant={have ? undefined : "primary"}
              disabled={adding !== null}
              onClick={() => onAdd(match, have)}
              aria-label={`${have ? "Add another copy of" : "Add"} ${match.title}, ${pressingLine(match)}`}
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {have ? "Add a copy" : "Add"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
