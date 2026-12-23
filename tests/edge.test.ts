import "./helpers";
import { describe, expect, it } from "vitest";
import { degrees, PDFDocument } from "pdf-lib";
import { fillPlaceholders } from "@/engine/text";
import { rowLabel } from "@/engine/naming";
import { decodeList, parseList } from "@/lib/list-file";
import { safeNext } from "@/components/auth-form";
import { dayParam } from "@/server/dates";
import { visiblePage } from "@/server/print";

const bytes = (...n: number[]) => new Uint8Array(n), utf8 = (s: string) => new TextEncoder().encode(s);

describe("list files", () => {
  it("reads every encoding Excel saves", () => {
    expect(decodeList(utf8("name\nJosé"))).toBe("name\nJosé");
    expect(decodeList(bytes(0x4a, 0x6f, 0x73, 0xe9))).toBe("José"); // Windows-1252, the plain "CSV" choice
    expect(decodeList(bytes(0xff, 0xfe, 0x4a, 0, 0xe9, 0))).toBe("Jé"); // UTF-16, the "Unicode Text" choice
  });
  it("keeps quoted commas, skips blank rows and accepts semicolons and tabs", () => {
    expect(parseList('\ufeffname,no\n"Smith, John",1\n\n , \nAnn,2\n', 500).rows).toEqual([["Smith, John", "1"], ["Ann", "2"]]);
    expect(parseList("name;no\nAnn;2", 500).rows).toEqual([["Ann", "2"]]);
    expect(parseList("name\tno\n\t7", 500).rows).toEqual([["", "7"]]);
  });
  it("refuses lists that would print something wrong", () => {
    expect(() => parseList("name,no\nSmith, John,1", 500)).toThrow(/Row 1 has more values/);
    expect(() => parseList('name\n"Ann\nBob', 500)).toThrow(/quotation mark/);
    expect(() => parseList("PK\u0003\u0004junk", 500)).toThrow(/Excel workbook/);
    expect(() => parseList("name", 500)).toThrow(/heading row/);
    expect(() => parseList("n\n1\n2\n3", 2)).toThrow(/3 rows/);
  });
});

it("makes pasted text printable", () => {
  expect(fillPlaceholders("Zoe\u0308\u200b\ta\u00a0b\r\nc")).toBe("Zoë a b\nc");
  expect(fillPlaceholders("{{constructor}} {{name}}", { name: "Ann" })).toBe("{{constructor}} Ann");
});

it("only follows same-site paths after login", () => {
  expect(safeNext("/checkout/1?a=b")).toBe("/checkout/1?a=b");
  for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "", null]) expect(safeNext(bad)).toBeNull();
});

it("accepts only real calendar days", () => {
  expect(dayParam("2026-12-23")?.toISOString()).toBe("2026-12-23T00:00:00.000Z");
  for (const bad of ["2026-02-31", "2026-13-45", "9999-99-99", "275760-09-13", "junk", "", null]) expect(dayParam(bad)).toBeNull();
});

it("names rows without stray dashes, whatever the name", () => {
  expect(rowLabel(0, "José Núñez")).toBe("Row-0001-Jose-Nunez");
  expect(rowLabel(1, "日本")).toBe("Row-0002");
  expect(rowLabel(2, "a / b -")).toBe("Row-0003-a-b");
});

it("sees a PDF page the way a viewer does", async () => {
  const pdf = await PDFDocument.create(), p = pdf.addPage([300, 200]);
  p.setCropBox(50, 20, 200, 100);
  const at = (v: ReturnType<typeof visiblePage>, x: number, y: number) => { const [a, b, c, d, e, f] = v.matrix as unknown as number[]; return [a * x + c * y + e, b * x + d * y + f].map((n) => Math.round(n) + 0); };
  // Where the visible page's bottom-left corner lands inside the 200 by 100 box, for each quarter turn.
  for (const [turn, size, corner] of [[0, [200, 100], [0, 0]], [90, [100, 200], [0, 100]], [180, [200, 100], [200, 100]], [270, [100, 200], [200, 0]]] as const) {
    p.setRotation(degrees(turn)); const v = visiblePage(p);
    expect([v.width, v.height]).toEqual(size); expect(at(v, 50, 20)).toEqual(corner);
  }
});
