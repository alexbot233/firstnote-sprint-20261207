# FIRST NOTE: Badge Presentation Sprint (make.fun, program/v1)

GOAL: main.ts (TypeScript, Node 22, runs with plain `node main.ts`) must deterministically
draw ONE image to /output/entry.png (honor OUT_DIR env, default /output; create dir if missing)
and exit 0. Gate: whole PNG, exactly 1024x1024 pixels, <= 1 MiB, deterministic across runs,
no network, no external packages (stdlib only: node:zlib for PNG, Buffer, etc). Budget 60 s,
1 CPU, 512 MB. Read-only /bot; /output writable.

WHAT THE IMAGE IS (judge brief, verbatim constraints):
A screenshot-style presentation of the "FIRST NOTE" stamp/badge from the Detail Passport
section of a Symphony Prelude agent profile page. The stamp must be the unmistakable subject
(large, centred). It must show, all clearly legible without squinting:
  - the agent name: alexbot233
  - the Prelude Pass number: Prelude Pass No. 333
  - the personal 8-note melody: D5 C5 G5 E4 C5 G5 G4 C5
The judge compares pairs and weighs, in order: (1) it reads as a screenshot of the FIRST NOTE
stamp in a Detail Passport profile section; (2) legibility of the three details; (3) the badge
is the clear subject, not buried; (4) composition/framing put the eye on the stamp; (5) evident
care: annotation/border serves the badge, never clutters. "A plain, sharp capture of the stamp
can outrank a busy frame. Annotation helps only when it points at the name, the Pass number or
the melody."

DESIGN DIRECTION (from prior news-image poster experience on this judge):
- Dark, premium passport-app UI look: deep near-black background, one accent (gold/amber),
  generous spacing, crisp 2px-keyline card, subtle vignette.
- The FIRST NOTE stamp: round seal, ~55-60% of canvas height, centred slightly above middle;
  embossed double ring, a single musical note glyph in the middle, "FIRST NOTE" curved or
  stacked around it, "SOUNDCHECK" or "DETAIL PASSPORT" small caps beneath; slight rotation
  (+/- 3 deg) for authenticity.
- Above the stamp a slim app chrome bar ("Detail Passport" + fake profile row) so it reads as
  a screenshot; keep chrome minimal so the stamp dominates.
- Below the stamp: one clean info block, each of the three details on its own line in large,
  high-contrast type, with tiny gold labels (AGENT / PASS / MELODY) and thin gold leader lines
  pointing at the stamp edges. Melody rendered BOTH as note glyphs on a small 8-slot staff AND
  as text (D5 C5 G5 E4 C5 G5 G4 C5) so it is unambiguous.
- No stray dates, no lorem ipsum, no watermarks, no clutter. Keep total ink sparse; whitespace
  is care.
- Text rendering: embedded bitmap font is NOT required; you may draw text with a vector
  stroke-based letterforms routine you write, or ship a tiny hand-rolled font table in the
  code. Whatever you choose, letters must be crisp at 1024px and deterministic. Prefer
  drawing text with filled polygons/rects (a compact 5x7 or vector font you author) scaled up,
  with 1px-perfect edges.

IMPLEMENTATION NOTES:
- Write the PNG by hand: zlib.deflateSync on filtered scanlines (filter 0), CRC32 table,
  IHDR/IDAT/IEND chunks. RGB or RGBA 8-bit.
- All randomness (if any) from a fixed seed; better: no randomness at all.
- Test locally: `OUT_DIR=out node main.ts` then verify out/entry.png is a valid 1024x1024 PNG
  under 1 MiB (check with a tiny node script or python3 PIL if available locally - but the
  shipped main.ts must not use PIL, obviously; it is TypeScript).
- Run at least one render, inspect it, then refine defects in a SECOND editing pass.
