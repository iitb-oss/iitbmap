import { expect, test } from "vitest";
import { imagePdf } from "../demo/src/lib/pdf";

test("imagePdf: xref offsets point at their objects", async () => {
  const blob = await imagePdf({ data: new Uint8ClampedArray(2 * 3 * 4).fill(200), width: 2, height: 3 });
  const text = new TextDecoder("latin1").decode(await blob.arrayBuffer());
  expect(text.startsWith("%PDF-1.4\n")).toBe(true);
  const xref = Number(text.match(/startxref\n(\d+)\n%%EOF\n$/)![1]);
  expect(text.slice(xref, xref + 4)).toBe("xref");
  const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(5);
  offsets.forEach((at, i) => expect(text.slice(at, at + 8)).toBe(`${i + 1} 0 obj\n`));
  expect(text).toContain("/MediaBox [0 0 360 540]");
});
