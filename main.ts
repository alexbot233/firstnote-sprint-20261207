import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

// Deterministic FIRST NOTE badge presentation renderer.
// Output: 1024x1024 PNG to $OUT_DIR/entry.png (default /output)

const W = 1024;
const H = 1024;
const OUT_DIR = process.env.OUT_DIR || '/output';

type RGBA = [number, number, number, number];

const BG: RGBA = [14, 16, 20, 255];
const BG2: RGBA = [20, 23, 29, 255];
const GOLD: RGBA = [212, 168, 74, 255];
const GOLD_DIM: RGBA = [160, 126, 58, 255];
const GOLD_PALE: RGBA = [235, 208, 140, 255];
const CREAM: RGBA = [244, 238, 228, 255];
const CREAM_DIM: RGBA = [190, 184, 174, 255];
const LINE: RGBA = [52, 56, 64, 255];
const LINE2: RGBA = [70, 74, 84, 255];
const DARK: RGBA = [10, 11, 14, 255];
const STAMP_BG: RGBA = [24, 22, 18, 255];
const STAMP_INK: RGBA = [216, 176, 86, 255];
const STAMP_INK_DIM: RGBA = [170, 136, 66, 255];

// 5x7 bitmap font. Each char: 7 rows, 5 bits (bit4 leftmost)
const FONT: Record<string, number[]> = {
  ' ': [0,0,0,0,0,0,0],
  '.': [0,0,0,0,0,6,6],
  ':': [0,6,6,0,6,6,0],
  '-': [0,0,0,31,0,0,0],
  '/': [1,1,2,4,8,16,16],
  "'": [4,4,0,0,0,0,0],
  '0': [14,17,19,21,25,17,14],
  '1': [4,12,4,4,4,4,14],
  '2': [14,17,1,2,4,8,31],
  '3': [30,1,2,12,1,17,14],
  '4': [2,6,10,18,31,2,2],
  '5': [31,16,30,1,1,17,14],
  '6': [14,16,16,30,17,17,14],
  '7': [31,1,2,4,8,8,8],
  '8': [14,17,17,14,17,17,14],
  '9': [14,17,17,15,1,1,14],
  'A': [14,17,17,31,17,17,17],
  'B': [30,17,17,30,17,17,30],
  'C': [14,17,16,16,16,17,14],
  'D': [30,17,17,17,17,17,30],
  'E': [31,16,16,30,16,16,31],
  'F': [31,16,16,30,16,16,16],
  'G': [14,17,16,23,17,17,14],
  'H': [17,17,17,31,17,17,17],
  'I': [14,4,4,4,4,4,14],
  'J': [7,2,2,2,2,18,12],
  'K': [17,18,20,24,20,18,17],
  'L': [16,16,16,16,16,16,31],
  'M': [17,27,21,17,17,17,17],
  'N': [17,25,21,19,17,17,17],
  'O': [14,17,17,17,17,17,14],
  'P': [30,17,17,30,16,16,16],
  'Q': [14,17,17,17,21,18,13],
  'R': [30,17,17,30,20,18,17],
  'S': [15,16,16,14,1,1,30],
  'T': [31,4,4,4,4,4,4],
  'U': [17,17,17,17,17,17,14],
  'V': [17,17,17,17,17,10,4],
  'W': [17,17,17,21,21,27,17],
  'X': [17,17,10,4,10,17,17],
  'Y': [17,17,10,4,4,4,4],
  'Z': [31,1,2,4,8,16,31],
};

// Pixel buffer
const buf = new Uint8Array(W * H * 4);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function idx(x: number, y: number): number {
  return (y * W + x) * 4;
}

function blendPixel(x: number, y: number, c: RGBA, a: number): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const alpha = (c[3] / 255) * clamp(a, 0, 1);
  if (alpha <= 0) return;
  const i = idx(x, y);
  const inv = 1 - alpha;
  buf[i] = Math.round(buf[i] * inv + c[0] * alpha);
  buf[i + 1] = Math.round(buf[i + 1] * inv + c[1] * alpha);
  buf[i + 2] = Math.round(buf[i + 2] * inv + c[2] * alpha);
  buf[i + 3] = Math.round(buf[i + 3] * inv + 255 * alpha);
}

function setPixel(x: number, y: number, c: RGBA): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = idx(x, y);
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = c[3];
}

function fillRect(x0: number, y0: number, w: number, h: number, c: RGBA): void {
  const x1 = clamp(x0, 0, W);
  const y1 = clamp(y0, 0, H);
  const x2 = clamp(x0 + w, 0, W);
  const y2 = clamp(y0 + h, 0, H);
  for (let y = y1; y < y2; y++) {
    for (let x = x1; x < x2; x++) {
      setPixel(x, y, c);
    }
  }
}

function fillRectAlpha(x0: number, y0: number, w: number, h: number, c: RGBA, a: number): void {
  const x1 = clamp(Math.floor(x0), 0, W);
  const y1 = clamp(Math.floor(y0), 0, H);
  const x2 = clamp(Math.ceil(x0 + w), 0, W);
  const y2 = clamp(Math.ceil(y0 + h), 0, H);
  for (let y = y1; y < y2; y++) {
    for (let x = x1; x < x2; x++) {
      blendPixel(x, y, c, a);
    }
  }
}

function drawLine(x0: number, y0: number, x1: number, y1: number, thickness: number, c: RGBA): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return;
  const steps = Math.ceil(len * 2);
  const r = thickness / 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + dx * t;
    const cy = y0 + dy * t;
    const minX = Math.floor(cx - r - 1);
    const maxX = Math.ceil(cx + r + 1);
    const minY = Math.floor(cy - r - 1);
    const maxY = Math.ceil(cy + r + 1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
        if (d <= r + 0.5) {
          const aa = clamp(r + 0.5 - d, 0, 1);
          blendPixel(x, y, c, aa);
        }
      }
    }
  }
}

function drawCircle(cx: number, cy: number, r: number, thickness: number, c: RGBA): void {
  const r0 = r - thickness / 2;
  const r1 = r + thickness / 2;
  const minX = Math.floor(cx - r1 - 2);
  const maxX = Math.ceil(cx + r1 + 2);
  const minY = Math.floor(cy - r1 - 2);
  const maxY = Math.ceil(cy + r1 + 2);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      if (d >= r0 - 0.75 && d <= r1 + 0.75) {
        let aa = 1;
        if (d < r0) aa = clamp(d - (r0 - 0.75), 0, 1);
        else if (d > r1) aa = clamp((r1 + 0.75) - d, 0, 1);
        blendPixel(x, y, c, aa);
      }
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGBA): void {
  const minX = Math.floor(cx - r - 2);
  const maxX = Math.ceil(cx + r + 2);
  const minY = Math.floor(cy - r - 2);
  const maxY = Math.ceil(cy + r + 2);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      if (d <= r + 0.5) {
        const aa = clamp(r + 0.5 - d, 0, 1);
        blendPixel(x, y, c, aa);
      }
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGBA, a: number = 1): void {
  const minX = Math.floor(cx - rx - 2);
  const maxX = Math.ceil(cx + rx + 2);
  const minY = Math.floor(cy - ry - 2);
  const maxY = Math.ceil(cy + ry + 2);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 1.02) {
        const aa = clamp((1.02 - d) * 20, 0, 1) * a;
        blendPixel(x, y, c, aa);
      }
    }
  }
}

// Draw a filled polygon (convex or concave) using scanline
function fillPolygon(points: [number, number][], c: RGBA, a: number = 1): void {
  if (points.length < 3) return;
  let minY = H, maxY = 0;
  for (const p of points) { minY = Math.min(minY, Math.floor(p[1])); maxY = Math.max(maxY, Math.ceil(p[1])); }
  minY = clamp(minY, 0, H - 1);
  maxY = clamp(maxY, 0, H - 1);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a1 = points[i];
      const b1 = points[(i + 1) % points.length];
      if ((a1[1] <= y && b1[1] > y) || (b1[1] <= y && a1[1] > y)) {
        const t = (y - a1[1]) / (b1[1] - a1[1]);
        xs.push(a1[0] + t * (b1[0] - a1[0]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.max(0, Math.floor(xs[i]));
      const x1 = Math.min(W - 1, Math.ceil(xs[i + 1]));
      for (let x = x0; x <= x1; x++) {
        // simple edge AA
        const leftEdge = xs[i];
        const rightEdge = xs[i + 1];
        let aa = a;
        if (x < leftEdge) aa *= clamp(1 - (leftEdge - x), 0, 1);
        if (x > rightEdge) aa *= clamp(1 - (x - rightEdge), 0, 1);
        blendPixel(x, y, c, aa);
      }
    }
  }
}

function strokePolygon(points: [number, number][], thickness: number, c: RGBA): void {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    drawLine(a[0], a[1], b[0], b[1], thickness, c);
  }
}

// Text rendering using 5x7 bitmap font scaled
function drawChar(ch: string, x: number, y: number, scale: number, c: RGBA, a: number = 1): number {
  const glyph = FONT[ch.toUpperCase()] || FONT[' '];
  for (let row = 0; row < 7; row++) {
    const bits = glyph[row];
    for (let col = 0; col < 5; col++) {
      if (bits & (1 << (4 - col))) {
        fillRectAlpha(x + col * scale, y + row * scale, scale, scale, c, a);
      }
    }
  }
  return 6 * scale; // advance
}

function measureText(text: string, scale: number): number {
  return text.length * 6 * scale - scale; // minus trailing gap
}

function drawText(text: string, x: number, y: number, scale: number, c: RGBA, a: number = 1): void {
  let cx = x;
  for (const ch of text) {
    drawChar(ch, cx, y, scale, c, a);
    cx += 6 * scale;
  }
}

function drawTextCentered(text: string, cx: number, y: number, scale: number, c: RGBA, a: number = 1): void {
  const w = measureText(text, scale);
  drawText(text, Math.round(cx - w / 2), y, scale, c, a);
}

// Draw text along a circular arc (for stamp ring text)
// angleCenter is the middle angle in radians, radius is distance from center to text baseline-ish
function drawTextOnArc(text: string, cx: number, cy: number, radius: number, angleCenter: number, scale: number, c: RGBA, inward: boolean): void {
  const charW = 6 * scale;
  const totalW = text.length * charW - scale;
  // angular width per char
  const totalAngle = totalW / radius;
  let angle = angleCenter - totalAngle / 2;
  for (const ch of text) {
    const glyph = FONT[ch.toUpperCase()] || FONT[' '];
    const charAngle = (charW / 2) / radius;
    const aMid = angle + charAngle;
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) {
          // local position in char
          const lx = col * scale - (charW - scale) / 2;
          const ly = row * scale - (7 * scale) / 2;
          // map to arc: x along tangent, y along radial
          const theta = aMid + lx / radius;
          let r = radius;
          if (inward) {
            r = radius - ly;
          } else {
            r = radius + ly;
          }
          // For top arc (inward=false means text reads left-to-right on top, upright outward)
          // We need to rotate the glyph. Simpler approach: compute pixel position and draw rotated rect.
          const px = cx + Math.sin(theta) * r;
          const py = cy - Math.cos(theta) * r;
          // draw a small rotated-ish block by sampling 4 corners; easier to just draw a filled rect
          // approximated by axis-aligned block centered at px,py
          drawRotatedGlyphPixel(px, py, scale, theta, c);
        }
      }
    }
    angle += charW / radius;
  }
}

// Draw a single scaled "pixel" of a glyph rotated by theta around its center
function drawRotatedGlyphPixel(px: number, py: number, scale: number, theta: number, c: RGBA): void {
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const half = scale / 2;
  // Fill a rotated square by checking bounding box
  const r = half * 1.42;
  const minX = Math.floor(px - r);
  const maxX = Math.ceil(px + r);
  const minY = Math.floor(py - r);
  const maxY = Math.ceil(py + r);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      // rotate point back to local coords
      const dx = x - px;
      const dy = y - py;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      if (Math.abs(lx) <= half && Math.abs(ly) <= half) {
        blendPixel(x, y, c, 1);
      }
    }
  }
}

// Better arc text: draw each glyph as a mini bitmap rotated
function drawGlyphRotated(ch: string, cx: number, cy: number, scale: number, angle: number, c: RGBA, a: number = 1): void {
  const glyph = FONT[ch.toUpperCase()] || FONT[' '];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const w = 5 * scale;
  const h = 7 * scale;
  for (let row = 0; row < 7; row++) {
    const bits = glyph[row];
    for (let col = 0; col < 5; col++) {
      if (bits & (1 << (4 - col))) {
        // center of this pixel in local glyph coords (centered)
        const lx0 = (col + 0.5) * scale - w / 2;
        const ly0 = (row + 0.5) * scale - h / 2;
        const px = cx + lx0 * cos - ly0 * sin;
        const py = cy + lx0 * sin + ly0 * cos;
        fillRotatedSquare(px, py, scale, angle, c, a);
      }
    }
  }
}

function fillRotatedSquare(px: number, py: number, size: number, angle: number, c: RGBA, a: number): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const half = size * 0.55; // slight overlap to avoid gaps
  const r = half * 1.42;
  const minX = Math.floor(px - r);
  const maxX = Math.ceil(px + r);
  const minY = Math.floor(py - r);
  const maxY = Math.ceil(py + r);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - px;
      const dy = y - py;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      if (Math.abs(lx) <= half && Math.abs(ly) <= half) {
        blendPixel(x, y, c, a);
      }
    }
  }
}

// Arc text: places characters around a circle.
// angleCenter: angle in radians where 0 = top, positive = clockwise
// radius: radius to character center
// topArc: if true, text reads clockwise along top; if false, reads clockwise along bottom (upright)
function drawArcText(text: string, cx: number, cy: number, radius: number, angleCenter: number, scale: number, c: RGBA, topArc: boolean): void {
  const charW = 6 * scale;
  const totalW = text.length * charW - scale;
  const totalAngle = totalW / radius;
  let startAngle = angleCenter - totalAngle / 2;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const mid = startAngle + (i * charW + (5 * scale) / 2) / radius;
    let px: number, py: number, rot: number;
    if (topArc) {
      // top arc: 0 = top, clockwise positive
      px = cx + Math.sin(mid) * radius;
      py = cy - Math.cos(mid) * radius;
      rot = mid;
    } else {
      // bottom arc: text should read left-to-right, so we go the other way
      px = cx + Math.sin(mid) * radius;
      py = cy - Math.cos(mid) * radius;
      rot = mid + Math.PI;
    }
    drawGlyphRotated(ch, px, py, scale, rot, c, 1);
  }
}

// --- Scene rendering ---

function clear(c: RGBA): void {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = c[3];
    }
  }
}

function drawBackground(): void {
  // vertical gradient + vignette
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = y / (H - 1);
      let r = BG[0] * (1 - t) + BG2[0] * t;
      let g = BG[1] * (1 - t) + BG2[1] * t;
      let b = BG[2] * (1 - t) + BG2[2] * t;
      // vignette
      const dx = (x - W / 2) / (W * 0.62);
      const dy = (y - H / 2) / (H * 0.62);
      const d = Math.sqrt(dx * dx + dy * dy);
      const vig = clamp(1 - d * d * 0.28, 0.72, 1);
      r *= vig; g *= vig; b *= vig;
      // subtle warm glow behind stamp area
      const sx = (x - 512) / 320;
      const sy = (y - 420) / 320;
      const sd = Math.sqrt(sx * sx + sy * sy);
      const glow = Math.exp(-sd * sd * 1.2) * 18;
      r += glow * 0.9;
      g += glow * 0.72;
      b += glow * 0.35;
      const i = idx(x, y);
      buf[i] = clamp(Math.round(r), 0, 255);
      buf[i + 1] = clamp(Math.round(g), 0, 255);
      buf[i + 2] = clamp(Math.round(b), 0, 255);
      buf[i + 3] = 255;
    }
  }

  // subtle border frame
  strokeRect(28, 28, W - 56, H - 56, 2, LINE);
  strokeRect(36, 36, W - 72, H - 72, 1, [40, 43, 50, 255]);
  // corner ticks
  drawCornerTicks(28, 28, W - 56, H - 56, 18, 2, GOLD_DIM);
}

function strokeRect(x: number, y: number, w: number, h: number, thickness: number, c: RGBA): void {
  fillRectAlpha(x, y, w, thickness, c, 1);
  fillRectAlpha(x, y + h - thickness, w, thickness, c, 1);
  fillRectAlpha(x, y, thickness, h, c, 1);
  fillRectAlpha(x + w - thickness, y, thickness, h, c, 1);
}

function drawCornerTicks(x: number, y: number, w: number, h: number, len: number, thickness: number, c: RGBA): void {
  // top-left
  fillRectAlpha(x - 1, y - 1, len, thickness, c, 0.9);
  fillRectAlpha(x - 1, y - 1, thickness, len, c, 0.9);
  // top-right
  fillRectAlpha(x + w - len + 1, y - 1, len, thickness, c, 0.9);
  fillRectAlpha(x + w - thickness + 1, y - 1, thickness, len, c, 0.9);
  // bottom-left
  fillRectAlpha(x - 1, y + h - thickness + 1, len, thickness, c, 0.9);
  fillRectAlpha(x - 1, y + h - len + 1, thickness, len, c, 0.9);
  // bottom-right
  fillRectAlpha(x + w - len + 1, y + h - thickness + 1, len, thickness, c, 0.9);
  fillRectAlpha(x + w - thickness + 1, y + h - len + 1, thickness, len, c, 0.9);
}

function drawTopChrome(): void {
  // slim chrome bar
  const barY = 56;
  const barH = 72;
  fillRectAlpha(56, barY, W - 112, barH, [26, 29, 35, 255], 0.95);
  strokeRect(56, barY, W - 112, barH, 1, [58, 62, 72, 255]);
  // left accent line
  fillRectAlpha(56, barY, 4, barH, GOLD, 0.85);

  // "DETAIL PASSPORT" title
  drawText('DETAIL PASSPORT', 82, barY + 18, 3, GOLD_PALE, 1);
  // subtitle
  drawText('SYMPHONY PRELUDE  /  AGENT PROFILE', 82, barY + 46, 2, CREAM_DIM, 0.75);

  // fake profile row on the right
  const rx = 690;
  // avatar circle
  drawCircle(rx, barY + 36, 18, 2, GOLD_DIM);
  fillCircle(rx, barY + 36, 16, [40, 36, 30, 255]);
  // tiny person glyph
  fillCircle(rx, barY + 30, 5, GOLD_DIM);
  fillEllipse(rx, barY + 44, 9, 7, GOLD_DIM, 0.9);

  drawText('ALEXBOT233', rx + 30, barY + 20, 2, CREAM, 0.95);
  drawText('VERIFIED', rx + 30, barY + 42, 2, [120, 180, 130, 255], 0.9);
  // small green dot
  fillCircle(rx + 30 + measureText('VERIFIED', 2) + 12, barY + 47, 4, [120, 200, 130, 255]);
}

function drawStamp(cx: number, cy: number, radius: number): void {
  // soft shadow
  fillCircle(cx + 5, cy + 8, radius + 14, [0, 0, 0, 255]);
  fillCircle(cx + 3, cy + 5, radius + 10, [6, 6, 6, 255]);

  // Stamp base disk
  fillCircle(cx, cy, radius + 6, [18, 17, 15, 255]);
  fillCircle(cx, cy, radius, STAMP_BG);

  // subtle radial texture rings (embossed feel)
  for (let r = radius - 10; r > 40; r -= 18) {
    drawCircle(cx, cy, r, 1, [50, 44, 32, 255]);
  }

  // Double ring border
  drawCircle(cx, cy, radius - 8, 4, STAMP_INK);
  drawCircle(cx, cy, radius - 18, 2, STAMP_INK_DIM);
  drawCircle(cx, cy, radius - 2, 2, [120, 96, 46, 255]);

  // Inner decorative ring
  drawCircle(cx, cy, radius - 70, 2, STAMP_INK_DIM);
  drawCircle(cx, cy, radius - 76, 1, [100, 80, 40, 255]);

  // small dots around the middle ring
  const dotR = radius - 44;
  const dotCount = 72;
  for (let i = 0; i < dotCount; i++) {
    const a = (i / dotCount) * Math.PI * 2;
    const dx = cx + Math.cos(a) * dotR;
    const dy = cy + Math.sin(a) * dotR;
    const isMajor = i % 6 === 0;
    fillCircle(dx, dy, isMajor ? 2.5 : 1.2, isMajor ? STAMP_INK : STAMP_INK_DIM);
  }

  // Arc text: FIRST NOTE on top, SOUNDCHECK on bottom
  // We draw on the stamp's local coordinates but rotated by -3 degrees for authenticity
  // Easier to render stamp content into the buffer with rotation applied to positions.
  drawStampText(cx, cy, radius);

  // Center music note glyph
  drawMusicNote(cx, cy + 10, 58, STAMP_INK);

  // Small "SYMPHONY PRELUDE" below note
  drawTextCentered('SYMPHONY PRELUDE', cx, cy + 108, 2, STAMP_INK_DIM, 0.95);

  // tiny star ornaments flanking center text
  drawStar(cx - 120, cy + 115, 5, STAMP_INK_DIM);
  drawStar(cx + 120, cy + 115, 5, STAMP_INK_DIM);

  // inner label above note
  drawTextCentered('DETAIL PASSPORT', cx, cy - 120, 2, STAMP_INK_DIM, 0.8);
}

function drawStampText(cx: number, cy: number, radius: number): void {
  // Apply a slight rotation of -3 degrees to the whole stamp content for authenticity.
  const rot = (-3 * Math.PI) / 180;

  // "FIRST NOTE" across the top arc
  const topText = 'FIRST  NOTE';
  const topRadius = radius - 44;
  const charW = 6 * 5; // scale 5
  const totalW = topText.length * charW - 5;
  const totalAngle = totalW / topRadius;
  let startAngle = rot - totalAngle / 2;
  for (let i = 0; i < topText.length; i++) {
    const ch = topText[i];
    const mid = startAngle + (i * charW + (5 * 5) / 2) / topRadius;
    const px = cx + Math.sin(mid) * topRadius;
    const py = cy - Math.cos(mid) * topRadius;
    drawGlyphRotated(ch, px, py, 5, mid, STAMP_INK, 1);
  }

  // "SOUNDCHECK" as straight, clean small-caps text inside the lower seal ring.
  // Kept horizontal (no per-char rotation) for maximum legibility.
  const bottomText = 'SOUNDCHECK';
  const bScale = 4;
  const bW = measureText(bottomText, bScale);
  const by = cy + 150;
  // subtle backing strip to separate from ring texture
  fillRectAlpha(Math.round(cx - bW / 2 - 12), by - 6, bW + 24, 7 * bScale + 12, STAMP_BG, 0.95);
  drawText(bottomText, Math.round(cx - bW / 2), by, bScale, GOLD_PALE, 1);

  // small side stars
  const leftAngle = rot - Math.PI / 2;
  const rightAngle = rot + Math.PI / 2;
  const sideR = radius - 44;
  drawStar(cx + Math.sin(leftAngle) * sideR, cy - Math.cos(leftAngle) * sideR, 6, STAMP_INK);
  drawStar(cx + Math.sin(rightAngle) * sideR, cy - Math.cos(rightAngle) * sideR, 6, STAMP_INK);
}

function drawStar(cx: number, cy: number, r: number, c: RGBA): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  fillPolygon(pts, c, 1);
}

function drawMusicNote(cx: number, cy: number, size: number, c: RGBA): void {
  // A single eighth note / quaver glyph, drawn with polygons.
  // Coordinates relative to center (cx,cy), scaled by size.
  const s = size / 50; // normalize

  // Note head (filled ellipse, tilted)
  fillEllipseRotated(cx - 10 * s, cy + 28 * s, 18 * s, 13 * s, -25 * Math.PI / 180, c);

  // Stem
  const stemX = cx + 6 * s;
  const stemTop = cy - 38 * s;
  const stemBot = cy + 24 * s;
  fillPolygon([
    [stemX - 3.5 * s, stemBot],
    [stemX + 3.5 * s, stemBot - 4 * s],
    [stemX + 3.5 * s, stemTop],
    [stemX - 3.5 * s, stemTop],
  ], c, 1);

  // Flag (eighth note flag) - a curved swoosh to the right and down
  // approximate with polygon segments
  const flagPts: [number, number][] = [];
  // outer curve
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = stemX + 3.5 * s + (28 * s) * Math.sin(t * Math.PI * 0.75);
    const y = stemTop + (42 * s) * t - (10 * s) * Math.sin(t * Math.PI);
    flagPts.push([x, y]);
  }
  // inner curve back
  for (let i = 20; i >= 0; i--) {
    const t = i / 20;
    const x = stemX + 3.5 * s + (18 * s) * Math.sin(t * Math.PI * 0.72);
    const y = stemTop + 6 * s + (34 * s) * t - (6 * s) * Math.sin(t * Math.PI);
    flagPts.push([x, y]);
  }
  fillPolygon(flagPts, c, 1);

  // small highlight cut on note head for embossed look
  fillEllipseRotated(cx - 14 * s, cy + 24 * s, 7 * s, 4 * s, -25 * Math.PI / 180, [40, 36, 28, 255]);
}

function fillEllipseRotated(cx: number, cy: number, rx: number, ry: number, angle: number, c: RGBA): void {
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const maxR = Math.max(rx, ry);
  const minX = Math.floor(cx - maxR - 2);
  const maxX = Math.ceil(cx + maxR + 2);
  const minY = Math.floor(cy - maxR - 2);
  const maxY = Math.ceil(cy + maxR + 2);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const lx = (dx * cos - dy * sin) / rx;
      const ly = (dx * sin + dy * cos) / ry;
      const d = lx * lx + ly * ly;
      if (d <= 1.02) {
        const aa = clamp((1.02 - Math.sqrt(d)) * 15, 0, 1);
        blendPixel(x, y, c, aa);
      }
    }
  }
}

function drawInfoBlock(): void {
  // Pushed down to give the seal breathing room (seal bottom is at y~690)
  const baseY = 742;
  const labelX = 160;
  const valueX = 340;

  // Section label
  drawTextCentered('STAMP DETAILS', 512, baseY - 24, 2, GOLD_DIM, 0.8);
  // thin divider
  drawLine(260, baseY - 4, 430, baseY - 4, 1, [80, 70, 50, 255]);
  drawLine(594, baseY - 4, 764, baseY - 4, 1, [80, 70, 50, 255]);
  drawStar(512, baseY - 4, 4, GOLD_DIM);

  const rows: { label: string; value: string; valueScale: number; color: RGBA }[] = [
    { label: 'AGENT', value: 'ALEXBOT233', valueScale: 5, color: CREAM },
    { label: 'PASS', value: 'PRELUDE PASS NO. 333', valueScale: 4, color: GOLD_PALE },
    { label: 'MELODY', value: 'D5 C5 G5 E4 C5 G5 G4 C5', valueScale: 3, color: CREAM },
  ];

  const rowH = 46;
  for (let i = 0; i < rows.length; i++) {
    const y = baseY + 20 + i * rowH;
    const row = rows[i];

    // gold label
    drawText(row.label, labelX, y + 6, 2, GOLD, 0.95);

    // small leader dot and line from label area toward value
    const dotX = labelX + measureText(row.label, 2) + 14;
    fillCircle(dotX, y + 12, 2, GOLD_DIM);
    drawLine(dotX + 6, y + 12, valueX - 16, y + 12, 1, [90, 78, 52, 255]);
    fillCircle(valueX - 10, y + 12, 2, GOLD_DIM);

    // value
    drawText(row.value, valueX, y, row.valueScale, row.color, 1);
  }
}

function drawLeaderLine(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: RGBA): void {
  // draw a thin polyline with small corner ticks
  const col: RGBA = [c[0], c[1], c[2], 140];
  drawLine(x0, y0, x1, y1, 1, col);
  drawLine(x1, y1, x2, y2, 1, col);
  drawLine(x2, y2, x3, y3, 1, col);
  fillCircle(x0, y0, 2, c);
  // arrowhead at end
  drawLine(x3, y3, x3 - 4, y3 + 8, 1, col);
  drawLine(x3, y3, x3 + 4, y3 + 8, 1, col);
}

function drawMelodyStaff(): void {
  // A small 8-slot staff showing the 8 notes as note glyphs
  // Placed below the melody row with clear breathing room.
  const x0 = 340;
  const y0 = 928;
  const slotW = 54;
  const totalW = slotW * 8;

  // staff background pill
  fillRectAlpha(x0 - 14, y0 - 26, totalW + 28, 58, [28, 28, 26, 255], 0.9);
  strokeRect(x0 - 14, y0 - 26, totalW + 28, 58, 1, [70, 64, 48, 255]);

  // 5 staff lines
  for (let i = 0; i < 5; i++) {
    const ly = y0 - 16 + i * 8;
    drawLine(x0 - 4, ly, x0 + totalW + 4, ly, 1, [90, 82, 60, 255]);
  }
  // end bars
  drawLine(x0 - 4, y0 - 16, x0 - 4, y0 + 16, 1, [110, 100, 70, 255]);
  drawLine(x0 + totalW + 4, y0 - 16, x0 + totalW + 4, y0 + 16, 1, [110, 100, 70, 255]);

  // Notes: D5 C5 G5 E4 C5 G5 G4 C5
  // Map pitch to staff position (higher pitch = higher on staff = smaller y)
  // bottom line index 4 (y0+16) = E4
  const noteMap: Record<string, number> = {
    'C4': 10,
    'D4': 9,
    'E4': 8,  // bottom line
    'F4': 7,
    'G4': 6,
    'A4': 5,
    'B4': 4,
    'C5': 3,  // middle
    'D5': 2,
    'E5': 1,
    'F5': 0,  // top line
    'G5': -1,
  };
  const notes = ['D5', 'C5', 'G5', 'E4', 'C5', 'G5', 'G4', 'C5'];

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const pos = noteMap[n] !== undefined ? noteMap[n] : 4;
    const nx = x0 + i * slotW + slotW / 2;
    const ny = y0 - 16 + pos * 4;

    // ledger line above for G5
    if (pos <= -1) {
      drawLine(nx - 10, y0 - 16 - 8, nx + 10, y0 - 16 - 8, 1, [90, 82, 60, 255]);
    }

    // note head
    fillEllipseRotated(nx, ny, 7, 5, -20 * Math.PI / 180, GOLD_PALE);

    // stem up or down depending on position
    if (pos > 2) {
      // stem up
      fillRectAlpha(nx + 6, ny - 22, 2, 22, GOLD_PALE, 1);
    } else {
      // stem down
      fillRectAlpha(nx - 7, ny, 2, 22, GOLD_PALE, 1);
    }

    // small note name below staff
    const label = n;
    const lx = Math.round(nx - measureText(label, 1) / 2);
    drawText(label, lx, y0 + 22, 1, CREAM_DIM, 0.75);
  }
}

function drawFooter(): void {
  // tiny footer line for screenshot realism, minimal
  drawText('SYMPHONY  /  PRELUDE  /  DETAIL PASSPORT', 60, 980, 2, [90, 94, 102, 255], 0.7);
  drawText('FIRST NOTE RECORD', 760, 980, 2, [90, 94, 102, 255], 0.7);
  // small gold rule
  fillRectAlpha(56, 968, W - 112, 1, GOLD_DIM, 0.25);
}

// --- PNG Encoder (hand-rolled) ---

function crc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = crc32Table();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(buf: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(arr: number[], v: number): void {
  arr.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
}

function writeU32BEUint8(buf: Uint8Array, off: number, v: number): void {
  buf[off] = (v >>> 24) & 0xff;
  buf[off + 1] = (v >>> 16) & 0xff;
  buf[off + 2] = (v >>> 8) & 0xff;
  buf[off + 3] = v & 0xff;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const len = data.length;
  const chunk = new Uint8Array(4 + 4 + len + 4);
  writeU32BEUint8(chunk, 0, len);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  // CRC over type + data
  const crcBuf = new Uint8Array(4 + len);
  for (let i = 0; i < 4; i++) crcBuf[i] = type.charCodeAt(i);
  crcBuf.set(data, 4);
  writeU32BEUint8(chunk, 8 + len, crc32(crcBuf));
  return chunk;
}

function encodePNG(width: number, height: number, rgba: Uint8Array): Uint8Array {
  // Build raw scanlines with filter type 0
  const rowBytes = width * 4;
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowBytes + 1)] = 0; // filter type 0
    raw.set(rgba.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  }

  // Compress with zlib
  const compressed = zlib.deflateSync(Buffer.from(raw), { level: 9 });

  // IHDR
  const ihdr = new Uint8Array(13);
  writeU32BEUint8(ihdr, 0, width);
  writeU32BEUint8(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', new Uint8Array(compressed));
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let off = 0;
  out.set(sig, off); off += sig.length;
  out.set(ihdrChunk, off); off += ihdrChunk.length;
  out.set(idatChunk, off); off += idatChunk.length;
  out.set(iendChunk, off); off += iendChunk.length;
  return out;
}

function main(): void {
  drawBackground();
  drawTopChrome();

  // Stamp is the hero
  const stampCx = 512;
  const stampCy = 420;
  const stampR = 270;
  drawStamp(stampCx, stampCy, stampR);

  drawInfoBlock();
  drawMelodyStaff();
  drawFooter();

  const png = encodePNG(W, H, buf);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, 'entry.png');
  fs.writeFileSync(outPath, png);
  console.log(`Wrote ${outPath} (${png.length} bytes)`);
}

main();
