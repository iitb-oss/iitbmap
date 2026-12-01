const PAGE_WIDTH_PT = 360;

/** A one-page PDF holding the image at full page size; alpha is dropped. */
export async function imagePdf({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): Promise<Blob> {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    rgb[j++] = data[i];
    rgb[j++] = data[i + 1];
    rgb[j++] = data[i + 2];
  }
  // "deflate" is zlib, PDF's FlateDecode
  const zipped = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const pageHeightPt = Math.round((PAGE_WIDTH_PT * height) / width);
  const draw = `q ${PAGE_WIDTH_PT} 0 0 ${pageHeightPt} 0 0 cm /I Do Q`;
  const objects: (string | Uint8Array<ArrayBuffer>)[][] = [
    ["<< /Type /Catalog /Pages 2 0 R >>"],
    ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${pageHeightPt}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`],
    [`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${zipped.length} >>\nstream\n`, zipped, "\nendstream"],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`],
  ];

  const parts: (string | Uint8Array<ArrayBuffer>)[] = [];
  let size = 0;
  // strings are ASCII: length is byte length
  const push = (part: string | Uint8Array<ArrayBuffer>) => (parts.push(part), (size += part.length));
  push("%PDF-1.4\n");
  const offsets = objects.map((body, i) => {
    const at = size;
    push(`${i + 1} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
    return at;
  });
  const xref = size;
  // xref entries are exactly 20 bytes each
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
