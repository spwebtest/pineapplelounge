// A deliberately small canvas for the shared weekly-event-lists.js layout.
// No browser, remote fonts or native dependencies are needed in the worker.
import atlas from './poster-font.mjs';

const bytes = Uint8Array.from(atob(atlas), c => c.charCodeAt(0));
const fonts = await new Response(new Blob([bytes]).stream()
  .pipeThrough(new DecompressionStream('deflate'))).json();

function glyphs(font, text) {
  return Array.from(text.normalize('NFC'), ch => {
    const glyph = fonts[font]?.[ch];
    // A missing character could change a price or event title. Require review.
    if (!glyph) throw Error('Poster needs a manual preview for this font or character.');
    return glyph;
  });
}

const crcTable = Uint32Array.from({length:256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n & 1) ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

function chunk(name, data = new Uint8Array()) {
  const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(name), 4);
  out.set(data, 8);
  let crc = -1;
  for (let i = 4; i < out.length - 4; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ out[i]) & 255];
  view.setUint32(out.length - 4, ~crc);
  return out;
}

async function png(w, h, palette, rows) {
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0, w);
  view.setUint32(4, h);
  header.set([8, 3], 8); // 8-bit indexed colour, no interlacing
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return new Blob([
    Uint8Array.of(137,80,78,71,13,10,26,10),
    chunk('IHDR', header), chunk('PLTE', Uint8Array.from(palette.flat())),
    chunk('IDAT', compressed), chunk('IEND')
  ], {type:'image/png'});
}

// Each row includes a zero prefix (PNG filter None). Colours are allocated
// lazily per page, including the 14 intermediate shades for antialiasing.
export function makeCanvas() {
  let rows, stride;
  const palette = [], colours = new Map(), blends = new Map();
  function colour(value) {
    if (!colours.has(value)) {
      if (palette.length >= 256) throw Error('Poster palette exceeded.');
      const hex = value.length === 4 ? value.slice(1).replace(/./g, '$&$&') : value.slice(1);
      colours.set(value, palette.length);
      palette.push(hex.match(/../g).map(pair => parseInt(pair, 16)));
    }
    return colours.get(value);
  }
  function blend(bg, fg, alpha) {
    if (alpha === 15 || bg === fg) return fg;
    const key = (bg << 12) | (fg << 4) | alpha;
    if (!blends.has(key)) {
      const rgb = palette[bg].map((c,i) => Math.round(c + (palette[fg][i] - c) * alpha / 15));
      blends.set(key, colour('#' + rgb.map(n => n.toString(16).padStart(2,'0')).join('')));
    }
    return blends.get(key);
  }
  const ctx = {
    measureText(text) {
      const width = glyphs(this.font, text).reduce((sum,g) => sum + g[0], 0);
      return {width};
    },
    fillRect(x, y, w, h) {
      const ink = colour(this.fillStyle);
      for (let i = y; i < y + h; i++) {
        const start = i * stride + 1 + x;
        rows.fill(ink, start, start + w);
      }
    },
    fillText(text, x, y) {
      const ink = colour(this.fillStyle);
      if (this.textAlign === 'center') x -= this.measureText(text).width / 2;
      for (const [advance, left, top, width, mask] of glyphs(this.font, text)) {
        const start = Math.round(x) + left;
        if (start < 0 || start + width >= stride || y + top < 0 ||
            (width && y + top + mask.length / width > canvas.height)) throw Error('Poster text overflow.');
        let pos = (y + top) * stride + 1 + start;
        for (let i = 0; i < mask.length; pos += stride) {
          for (let j = 0; j < width; j++) {
            const n = mask.charCodeAt(i++);
            if (n !== 48) rows[pos+j] = blend(rows[pos+j], ink, n < 58 ? n - 48 : n - 87);
          }
        }
        x += advance;
      }
    }
  };
  const canvas = {
    getContext: kind => kind === '2d' ? ctx : null,
    get height() { return rows ? rows.length / stride : 0; },
    set height(h) {
      if (this.width !== 1080 || !Number.isInteger(h) || h < 1 || h + this.width > 10000)
        throw Error('Invalid poster size.');
      stride = this.width + 1;
      rows = new Uint8Array(stride * h);
    },
    toBlob(callback) {
      png(this.width, this.height, palette, rows).then(callback, () => callback(null));
    }
  };
  return canvas;
}
