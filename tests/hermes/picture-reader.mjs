// For the stand-in of Hermes only: reads back the number models.mjs drew (its own font, its own cells), as a model
// that sees would read it. Not a reader of any other picture.
import { inflateSync } from "node:zlib";
import { CELL, FONT, MARGIN } from "../../skills/brain/hermes/models.mjs";

export function readDigits(png) {
  let at = 8;
  let w = 0;
  const idat = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const type = png.toString("ascii", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + len);
    if (type === "IHDR") w = data.readUInt32BE(0);
    if (type === "IDAT") idat.push(data);
    at += 12 + len;
  }
  const pixels = inflateSync(Buffer.concat(idat));
  const dark = (x, y) => pixels[y * (w + 1) + 1 + x] < 128;
  const count = Math.floor((w / CELL - MARGIN) / (5 + MARGIN));
  let out = "";
  for (let i = 0; i < count; i++) {
    const glyph = Array.from({ length: 7 }, (_, cy) => Array.from({ length: 5 }, (_, col) => (dark((MARGIN + i * (5 + MARGIN) + col) * CELL + CELL / 2, (MARGIN + cy) * CELL + CELL / 2) ? "1" : "0")).join(""));
    out += Object.entries(FONT).find(([, g]) => g.join() === glyph.join())?.[0] ?? "?";
  }
  return out;
}
