import { describe, expect, it } from "vitest";
import { ApiError, type ShelfMatch, type ShelfRecord } from "./api";
import {
  EMPTY_DRAFT, barcodeDigits, canonicalBarcode, changedFields, countryName, draftOf, draftProblem, fieldsOf, filterRecords,
  isBarcode, pressingLine, reasonOf, recordLine, recordsLabel, sortRecords,
} from "./shelfModel";

let n = 0;
const record = (over: Partial<ShelfRecord>): ShelfRecord => ({
  id: `r${++n}`, source: "manual", source_id: null, barcode: null, title: "Title", artist: "Artist", year: null,
  label: null, catalog_number: null, format: null, medium: null, country: null, cover: null, cover_alt: null,
  notes: null, added_at: "2027-01-01T10:00:00Z", ...over,
});
const titles = (records: ShelfRecord[]) => records.map((r) => r.title);

describe("barcodes", () => {
  // Same cases as the server tests (tests/test_shelf_catalog.py), so both sides agree.
  it.each(["081227908775", "0081227908775", "4943674095568", "0 8122-79087 7 5", "96385074"])("accepts %s", (code) => {
    expect(isBarcode(code)).toBe(true);
  });

  it.each(["081227908776", "4943674095569", "", "abc", "12345", "12345678901234567", "R1 624972"])("refuses %s", (code) => {
    expect(isBarcode(code)).toBe(false);
  });

  it("reads the digits as printed on a sleeve", () => {
    expect(barcodeDigits(" 0 8122-79087 7 5 ")).toBe("081227908775");
  });

  it("a 12-digit UPC and its 13-digit EAN are the same barcode", () => {
    expect(canonicalBarcode("081227908775")).toBe("0081227908775");
    expect(canonicalBarcode("0081227908775")).toBe("0081227908775");
    expect(canonicalBarcode("4943674095568")).toBe("4943674095568");
  });
});

describe("saying what went wrong", () => {
  it("uses the server's own sentence when it sent one", () => {
    expect(reasonOf(new ApiError("catalog_unavailable", 503, "The record database is not answering right now. Try again in a moment.")))
      .toBe("The record database is not answering right now. Try again in a moment.");
  });

  it("an ended session says to sign in again, whatever else the answer says", () => {
    expect(reasonOf(new ApiError("Not authenticated", 401, "ignored"))).toBe("Your session ended. Sign in again.");
  });

  it("no answer at all is a connection problem", () => {
    expect(reasonOf(new TypeError("Failed to fetch"))).toBe("Could not reach the server. Check your connection.");
  });

  it("never shows a bare error code", () => {
    expect(reasonOf(new ApiError("bad_record", 400))).toBe("Something went wrong. Try again.");
  });
});

describe("sorting the shelf", () => {
  const shelf = [
    record({ title: "Fun House", artist: "The Stooges", year: 1970, added_at: "2027-01-01T10:00:00Z" }),
    record({ title: "Artaud", artist: "Pescado Rabioso", year: 1973, added_at: "2027-01-03T10:00:00Z" }),
    record({ title: "Demo", artist: "los vecinos", year: null, added_at: "2027-01-02T10:00:00Z" }),
    record({ title: "Raw Power", artist: "the stooges", year: 1973, added_at: "2026-12-30T10:00:00Z" }),
    record({ title: "Ágætis byrjun", artist: "Sigur Rós", year: 1999, added_at: "2026-12-31T10:00:00Z" }),
  ];

  it("recently added: newest first", () => {
    expect(titles(sortRecords(shelf, "added"))).toEqual(["Artaud", "Demo", "Fun House", "Ágætis byrjun", "Raw Power"]);
  });

  it("artist: The Stooges are filed under S, and one artist's records go oldest first", () => {
    expect(titles(sortRecords(shelf, "artist"))).toEqual(["Demo", "Artaud", "Ágætis byrjun", "Fun House", "Raw Power"]);
  });

  it("year: oldest first, records without a year last", () => {
    expect(titles(sortRecords(shelf, "year"))).toEqual(["Fun House", "Artaud", "Raw Power", "Ágætis byrjun", "Demo"]);
  });

  it("does not reorder the list it was given", () => {
    const before = titles(shelf);
    sortRecords(shelf, "artist");
    expect(titles(shelf)).toEqual(before);
  });
});

describe("filtering the shelf", () => {
  const shelf = [
    record({ title: "Fun House", artist: "The Stooges", year: 1970, label: "Elektra", catalog_number: "EKS-74071" }),
    record({ title: "Ágætis byrjun", artist: "Sigur Rós", year: 1999, notes: "Gift from Ana" }),
    record({ title: "Raw Power", artist: "Iggy and The Stooges", year: 1973, barcode: "5099749423923" }),
  ];

  it("an empty filter shows everything", () => {
    expect(filterRecords(shelf, "  ")).toBe(shelf);
  });

  it("matches title, artist, label, year, catalog number, barcode and notes", () => {
    expect(titles(filterRecords(shelf, "stooges"))).toEqual(["Fun House", "Raw Power"]);
    expect(titles(filterRecords(shelf, "elektra"))).toEqual(["Fun House"]);
    expect(titles(filterRecords(shelf, "1973"))).toEqual(["Raw Power"]);
    expect(titles(filterRecords(shelf, "eks-74071"))).toEqual(["Fun House"]);
    expect(titles(filterRecords(shelf, "5099749423923"))).toEqual(["Raw Power"]);
    expect(titles(filterRecords(shelf, "ana"))).toEqual(["Ágætis byrjun"]);
  });

  it("ignores case and accents, and every word has to match", () => {
    expect(titles(filterRecords(shelf, "SIGUR ROS"))).toEqual(["Ágætis byrjun"]);
    expect(titles(filterRecords(shelf, "agætis"))).toEqual(["Ágætis byrjun"]);
    expect(titles(filterRecords(shelf, "stooges 1970"))).toEqual(["Fun House"]);
    expect(titles(filterRecords(shelf, "stooges 1999"))).toEqual([]);
  });
});

describe("describing a record", () => {
  it("year, format and label, skipping what is missing", () => {
    expect(recordLine({ year: 1970, format: '12" Vinyl', medium: "vinyl", label: "Elektra" })).toBe('1970 · 12" Vinyl · Elektra');
    expect(recordLine({ year: null, format: null, medium: "cassette", label: null })).toBe("Cassette");
    expect(recordLine({ year: null, format: null, medium: null, label: null })).toBe("");
  });

  it("a pressing shows what tells it apart from the others", () => {
    const match = { year: 2020, country: "US", format: '12" Vinyl', label: "Elektra", catalog_number: "R1 624972", note: null } as ShelfMatch;
    expect(pressingLine(match)).toBe('2020 · US · 12" Vinyl · Elektra · R1 624972');
  });

  it("names the database's regional codes", () => {
    const pressing = (country: string | null) => pressingLine({ year: 2011, country, format: "CD", label: null, catalog_number: null, note: null } as ShelfMatch);
    expect(pressing("XE")).toBe("2011 · Europe · CD");
    expect(pressing("XW")).toBe("2011 · Worldwide · CD");
    expect(pressing("XU")).toBe("2011 · CD");
    expect(pressing(null)).toBe("2011 · CD");
  });

  it("spells a country out where there is room, and survives an odd code", () => {
    expect(countryName("AR")).toBe("Argentina");
    expect(countryName("XE")).toBe("Europe");
    expect(countryName("XU")).toBeNull();
    expect(countryName(null)).toBeNull();
    expect(countryName("not a code")).toBe("not a code");
  });

  it("counts records in words", () => {
    expect([recordsLabel(0), recordsLabel(1), recordsLabel(2)]).toEqual(["0 records", "1 record", "2 records"]);
  });
});

describe("the add and edit form", () => {
  const filled = { ...EMPTY_DRAFT, title: " Fun House ", artist: "The Stooges", year: "1970", medium: "vinyl" as const, notes: " " };

  it("needs a title and an artist", () => {
    expect(draftProblem(EMPTY_DRAFT)).toBe("Give the record a title.");
    expect(draftProblem({ ...EMPTY_DRAFT, title: "T" })).toBe("Say who the record is by.");
    expect(draftProblem(filled)).toBeNull();
  });

  it.each(["73", "197o", "1200", "2099"])("refuses the year %s", (year) => {
    expect(draftProblem({ ...filled, year }, 2027)).toBe("The year is four digits, like 1973.");
  });

  it("accepts no year, and next year's releases", () => {
    expect(draftProblem({ ...filled, year: "" }, 2027)).toBeNull();
    expect(draftProblem({ ...filled, year: "2028" }, 2027)).toBeNull();
  });

  it("sends trimmed values and nothing for empty fields", () => {
    expect(fieldsOf(filled)).toEqual({
      title: "Fun House", artist: "The Stooges", year: 1970, medium: "vinyl", label: null, catalog_number: null, notes: null,
    });
  });

  it("an edit sends only what changed", () => {
    const before = draftOf(record({ title: "Fun House", artist: "The Stooges", year: 1970, label: "Elektra" }));
    expect(changedFields(before, before)).toEqual({});
    expect(changedFields(before, { ...before, notes: "Gatefold", year: "" })).toEqual({ notes: "Gatefold", year: null });
    expect(changedFields(before, { ...before, title: "Fun House " })).toEqual({});
  });
});
