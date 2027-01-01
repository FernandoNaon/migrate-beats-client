// The Shelf's rules, free of React and the network so they can be tested on their own.
import { ApiError, type ShelfFields, type ShelfMatch, type ShelfMedium, type ShelfRecord } from "./api";

// ---- barcodes ---------------------------------------------------------------------------

/** The digits of a barcode as typed or printed: spaces and dashes removed. */
export function barcodeDigits(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

/** EAN-8, UPC-A or EAN-13 with a correct check digit. Same rule as the server's, so a
 *  typo is caught before anything is sent. */
export function isBarcode(raw: string): boolean {
  const digits = barcodeDigits(raw);
  if (!/^\d+$/.test(digits) || ![8, 12, 13].includes(digits.length)) return false;
  const body = digits.slice(0, -1).split("").reverse();
  const total = body.reduce((sum, digit, i) => sum + Number(digit) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (total % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** One spelling per barcode: a scanner may read a US record's 12-digit UPC as the same
 *  number with a leading zero. */
export function canonicalBarcode(raw: string): string {
  const digits = barcodeDigits(raw);
  return digits.length === 12 ? `0${digits}` : digits;
}

// ---- errors, in words -------------------------------------------------------------------

export function reasonOf(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session ended. Sign in again.";
    if (error.detail) return error.detail;
    if (error.status === 503) return "The server is not ready yet. Try again in a moment.";
    return "Something went wrong. Try again.";
  }
  return "Could not reach the server. Check your connection.";
}

// ---- words ------------------------------------------------------------------------------

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const MEDIUMS: { value: ShelfMedium; label: string }[] = [
  { value: "vinyl", label: "Vinyl" },
  { value: "cd", label: "CD" },
  { value: "cassette", label: "Cassette" },
  { value: "other", label: "Other" },
];

export function mediumLabel(medium: string | null): string | null {
  return MEDIUMS.find((m) => m.value === medium)?.label ?? null;
}

export function recordsLabel(count: number): string {
  return count === 1 ? "1 record" : `${count} records`;
}

/** The line under a record's artist: "1970 · 12" Vinyl · Elektra". */
export function recordLine(record: Pick<ShelfRecord, "year" | "format" | "medium" | "label">): string {
  return [record.year, record.format ?? mediumLabel(record.medium), record.label].filter(Boolean).join(" · ");
}

// The record database's own codes for releases that belong to no single country.
const REGIONS: Record<string, string | null> = { XE: "Europe", XW: "Worldwide", XU: null };

/** "US", "JP", and "Europe" or "Worldwide" for the database's regional codes. */
export function countryLabel(code: string | null): string | null {
  if (!code) return null;
  return code in REGIONS ? REGIONS[code] : code;
}

/** The country in full ("Argentina"), for where there is room. */
export function countryName(code: string | null): string | null {
  const label = countryLabel(code);
  if (!label || label !== code) return label;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code; // a code this browser does not know
  }
}

/** What tells two pressings of the same album apart. */
export function pressingLine(match: ShelfMatch): string {
  return [match.year, countryLabel(match.country), match.format, match.label, match.catalog_number, match.note]
    .filter(Boolean)
    .join(" · ");
}

// ---- the shelf --------------------------------------------------------------------------

export type ShelfSort = "added" | "artist" | "year";
export const SORTS: { value: ShelfSort; label: string }[] = [
  { value: "added", label: "Recently added" },
  { value: "artist", label: "Artist" },
  { value: "year", label: "Year" },
];

/** "The Stooges" is filed under S. */
const filedUnder = (artist: string) => fold(artist).replace(/^the\s+/, "");
const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A new array in that order. "Year" is oldest first; records without a year go last. */
export function sortRecords(records: ShelfRecord[], sort: ShelfSort): ShelfRecord[] {
  const byArtist = (a: ShelfRecord, b: ShelfRecord) =>
    byText(filedUnder(a.artist), filedUnder(b.artist)) || (a.year ?? 9999) - (b.year ?? 9999) || byText(a.title, b.title);
  const sorted = [...records];
  if (sort === "artist") sorted.sort(byArtist);
  else if (sort === "year") sorted.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byArtist(a, b));
  else sorted.sort((a, b) => (b.added_at ?? "").localeCompare(a.added_at ?? ""));
  return sorted;
}

/** Every word of the query has to appear somewhere in the record (case and accents ignored). */
export function filterRecords(records: ShelfRecord[], query: string): ShelfRecord[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return records;
  return records.filter((record) => {
    const text = fold(
      [record.title, record.artist, record.label, record.catalog_number, record.year, record.format, record.barcode, record.notes]
        .filter(Boolean)
        .join(" ")
    );
    return words.every((word) => text.includes(word));
  });
}

// ---- the form ---------------------------------------------------------------------------

/** The add/edit form: every field as the text in its input. */
export interface RecordDraft {
  title: string;
  artist: string;
  year: string;
  medium: ShelfMedium | "";
  label: string;
  catalog_number: string;
  notes: string;
}

export const EMPTY_DRAFT: RecordDraft = { title: "", artist: "", year: "", medium: "", label: "", catalog_number: "", notes: "" };

export function draftOf(record: ShelfRecord): RecordDraft {
  return {
    title: record.title,
    artist: record.artist,
    year: record.year === null ? "" : String(record.year),
    medium: record.medium ?? "",
    label: record.label ?? "",
    catalog_number: record.catalog_number ?? "",
    notes: record.notes ?? "",
  };
}

/** What is wrong with the draft, in words for the user; null when it can be saved. */
export function draftProblem(draft: RecordDraft, thisYear = new Date().getFullYear()): string | null {
  if (!draft.title.trim()) return "Give the record a title.";
  if (!draft.artist.trim()) return "Say who the record is by.";
  const year = draft.year.trim();
  if (year && (!/^\d{4}$/.test(year) || Number(year) < 1860 || Number(year) > thisYear + 1)) {
    return "The year is four digits, like 1973.";
  }
  return null;
}

export function fieldsOf(draft: RecordDraft): ShelfFields {
  const text = (value: string) => value.trim() || null;
  return {
    title: draft.title.trim(),
    artist: draft.artist.trim(),
    year: draft.year.trim() ? Number(draft.year.trim()) : null,
    medium: draft.medium || null,
    label: text(draft.label),
    catalog_number: text(draft.catalog_number),
    notes: text(draft.notes),
  };
}

/** Only the fields the user changed, so an edit never rewrites the rest. */
export function changedFields(before: RecordDraft, after: RecordDraft): Partial<ShelfFields> {
  const was = fieldsOf(before);
  const now = fieldsOf(after);
  const changed: Partial<ShelfFields> = {};
  for (const key of Object.keys(now) as (keyof ShelfFields)[]) {
    if (was[key] !== now[key]) Object.assign(changed, { [key]: now[key] });
  }
  return changed;
}
