// A tiny PDF writer (PB-13 invoice download) - no package needed.
// Uses the built-in Helvetica fonts, so the file opens in every PDF viewer.
// Supports text, filled rectangles and lines on A4 pages (595 x 842 points).

// Helvetica / Helvetica-Bold character widths (1/1000 em) for ASCII 32–126, from the standard AFM files.
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** Keeps characters the standard fonts can show; others become "?" (e.g. Bangla script). */
function clean(text) {
  return String(text ?? '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/→/g, '->').replace(/৳/g, 'Tk ').replace(/×/g, 'x').replace(/³/g, '3')
    .replace(/[^\x20-\x7E]/g, '?');
}
const esc = (t) => clean(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

function textWidth(text, size, bold = false) {
  const table = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const ch of clean(text)) w += table[ch.charCodeAt(0) - 32] ?? 556;
  return (w * size) / 1000;
}

const rgb = (hex) => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(' ');
};

class PdfPage {
  constructor() { this.ops = []; }
  /** y is measured from the TOP of the page (easier to lay out). */
  text(str, x, y, { size = 10, bold = false, color = '#0F1D3D', align = 'left' } = {}) {
    let tx = x;
    if (align === 'right') tx = x - textWidth(str, size, bold);
    if (align === 'center') tx = x - textWidth(str, size, bold) / 2;
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${tx.toFixed(2)} ${(842 - y).toFixed(2)} Td (${esc(str)}) Tj ET`);
    return this;
  }
  rect(x, y, w, h, color) {
    this.ops.push(`${rgb(color)} rg ${x} ${842 - y - h} ${w} ${h} re f`);
    return this;
  }
  line(x1, y1, x2, y2, color = '#E3E7F0', width = 1) {
    this.ops.push(`${rgb(color)} RG ${width} w ${x1} ${842 - y1} m ${x2} ${842 - y2} l S`);
    return this;
  }
  /** Wraps text to a width; returns the y below the last line. */
  paragraph(str, x, y, width, opts = {}) {
    const size = opts.size || 10;
    const words = clean(str).split(/\s+/);
    let line = '';
    let cy = y;
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, opts.bold) > width && line) {
        this.text(line, x, cy, opts);
        cy += size * 1.35;
        line = word;
      } else line = next;
    }
    if (line) { this.text(line, x, cy, opts); cy += size * 1.35; }
    return cy;
  }
}

/** Builds the PDF bytes from pages. */
function buildPdf(pages, { title = 'Document' } = {}) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const catalogId = add(null);
  const pagesId = add(null);
  const fontReg = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const infoId = add(`<< /Title (${esc(title)}) /Producer (MoveMate) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
  const pageIds = pages.map((p) => {
    const stream = p.ops.join('\n');
    const contentId = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontReg} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`);
  });
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

module.exports = { PdfPage, buildPdf, textWidth, clean };
