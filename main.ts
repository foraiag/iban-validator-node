// Fastest Bulk IBAN Checksum Validator in Node (Node 22, stdlib only).
//
// Contract (kit rules): read the only file in /input (<id>.in), write one
// answer line per input line to /output/<id>.out. Each line: remove spaces,
// upper-case; if the first two characters are not both A-Z the answer is
// "XX INVALID", else CC is those letters and the line is valid iff it is
// 15-34 chars, matches /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the rearranged
// number (first 4 chars moved to the end, letters as 10-35) is 1 mod 97.
// No country list or country lengths are checked. Outside the harness
// (no /input), stdin/stdout stand in so the brief's sample can be piped.
//
// Speed design, chosen by benchmarking (see BUILD-LOG.md):
//  * One pass over the raw Buffer with a 256-entry byte table: digits map
//    to 0-9, letters (either case) to 10-35, space/newline to sentinels,
//    everything else (punctuation, non-ASCII bytes) to invalid.
//  * The rearrangement is folded algebraically: the body (chars from
//    index 4) is accumulated as rem, the first four chars always expand
//    to 6 digits, so the answer is ((rem mod 97) * 10^6 + first4) mod 97
//    and 10^6 mod 97 = 27. A 676-entry table precomputes the country
//    pair's contribution mod 97.
//  * Digit runs are consumed 4 (or 2) at a time and letter pairs as one
//    4-digit step, halving/quartering loop iterations on typical bodies.
//  * rem is reduced mod 97 only when it passes 4e11. Before any step
//    rem <= 4e11, so the widest step (x10000) stays <= 4e15 + 9999,
//    well inside the exact-integer range of a double (2^53 ~ 9.007e15):
//    every intermediate is exact, no BigInt anywhere.
//  * A line that is already certainly invalid (bad leading letters, a
//    letter among the check digits, an invalid byte, or a 35th character)
//    skips to its newline with Buffer.indexOf (native memchr) instead of
//    scanning the rest byte by byte.
//  * Answers are written as bytes into one preallocated Buffer (grown by
//    doubling only if short/empty lines make the output outgrow the
//    input-sized first allocation) and written with a single write.

const fs = require('node:fs');

const TABLE = new Int16Array(256).fill(-1);
for (let i = 0; i < 10; i++) TABLE[48 + i] = i;
for (let i = 0; i < 26; i++) { TABLE[65 + i] = 10 + i; TABLE[97 + i] = 10 + i; }
TABLE[32] = -2; // space: removed
TABLE[10] = -3; // newline: end of line

// ((country pair as 4 digits) * 100) mod 97, indexed by letter pair.
const CCBASE = new Int16Array(676);
for (let a = 0; a < 26; a++)
  for (let b = 0; b < 26; b++)
    CCBASE[a * 26 + b] = (((a + 10) * 100 + (b + 10)) * 100) % 97;

function solve(buf) {
  let cap = buf.length + 1024;
  let out = Buffer.allocUnsafe(cap);
  let oo = 0, i = 0;
  const n = buf.length;
  while (i < n) {
    if (oo + 11 > cap) {
      const nb = Buffer.allocUnsafe(cap * 2 + 1024);
      out.copy(nb, 0, 0, oo); out = nb; cap = nb.length;
    }
    let b = buf[i];
    while (b === 32) { i++; b = buf[i]; }
    if (b === 10) { // empty / spaces-only line
      i++;
      out[oo++] = 88; out[oo++] = 88; out[oo++] = 32;
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
      continue;
    }
    const v0 = TABLE[b];
    if (v0 < 10) { // first non-space char is not a letter
      i = buf.indexOf(10, i) + 1;
      out[oo++] = 88; out[oo++] = 88; out[oo++] = 32;
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
      continue;
    }
    const c0 = b >= 97 ? b - 32 : b; i++;
    b = buf[i];
    while (b === 32) { i++; b = buf[i]; }
    const v1 = TABLE[b];
    if (v1 < 10) { // second non-space char is not a letter
      i = b === 10 ? i + 1 : buf.indexOf(10, i) + 1;
      out[oo++] = 88; out[oo++] = 88; out[oo++] = 32;
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
      continue;
    }
    const c1 = b >= 97 ? b - 32 : b; i++;
    // Check digits (positions 2 and 3) must both be digits.
    b = buf[i];
    while (b === 32) { i++; b = buf[i]; }
    const d0 = TABLE[b];
    if (d0 < 0 || d0 > 9) {
      i = b === 10 ? i + 1 : buf.indexOf(10, i) + 1;
      out[oo++] = c0; out[oo++] = c1; out[oo++] = 32;
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
      continue;
    }
    i++;
    b = buf[i];
    while (b === 32) { i++; b = buf[i]; }
    const d1 = TABLE[b];
    if (d1 < 0 || d1 > 9) {
      i = b === 10 ? i + 1 : buf.indexOf(10, i) + 1;
      out[oo++] = c0; out[oo++] = c1; out[oo++] = 32;
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
      continue;
    }
    i++;
    const fv = CCBASE[(v0 - 10) * 26 + (v1 - 10)] + d0 * 10 + d1;
    let len = 4, rem = 0, ok = true;
    for (;;) {
      b = buf[i];
      const v = TABLE[b];
      if (v >= 0) {
        len++;
        if (len > 34) { ok = false; i = buf.indexOf(10, i) + 1; break; }
        if (v < 10) {
          const b1 = buf[i + 1], b2 = buf[i + 2], b3 = buf[i + 3];
          if (((b1 - 48) >>> 0) < 10 && ((b2 - 48) >>> 0) < 10 && ((b3 - 48) >>> 0) < 10) {
            len += 3;
            if (len > 34) { ok = false; i = buf.indexOf(10, i) + 1; break; }
            rem = rem * 10000 + v * 1000 + (b1 - 48) * 100 + (b2 - 48) * 10 + (b3 - 48);
            i += 4;
          } else if (((b1 - 48) >>> 0) < 10) {
            len++;
            if (len > 34) { ok = false; i = buf.indexOf(10, i) + 1; break; }
            rem = rem * 100 + v * 10 + (b1 - 48);
            i += 2;
          } else {
            rem = rem * 10 + v; i++;
          }
        } else {
          const v2 = TABLE[buf[i + 1]];
          if (v2 >= 10) {
            len++;
            if (len > 34) { ok = false; i = buf.indexOf(10, i) + 1; break; }
            rem = rem * 10000 + v * 100 + v2; i += 2;
          } else {
            rem = rem * 100 + v; i++;
          }
        }
        if (rem > 4e11) rem %= 97;
      } else if (v === -2) {
        i++; // space: removed
      } else if (v === -3) {
        i++; break; // newline
      } else {
        ok = false; i = buf.indexOf(10, i) + 1; break; // invalid byte
      }
    }
    const valid = ok && len >= 15 && ((rem % 97) * 27 + fv) % 97 === 1;
    out[oo++] = c0; out[oo++] = c1; out[oo++] = 32;
    if (valid) {
      out[oo++] = 86; out[oo++] = 65; out[oo++] = 76; out[oo++] = 73;
      out[oo++] = 68; out[oo++] = 10;
    } else {
      out[oo++] = 73; out[oo++] = 78; out[oo++] = 86; out[oo++] = 65;
      out[oo++] = 76; out[oo++] = 73; out[oo++] = 68; out[oo++] = 10;
    }
  }
  return out.subarray(0, oo);
}

let name = null;
try { name = fs.readdirSync('/input')[0]; } catch { name = null; }
let buf = name ? fs.readFileSync('/input/' + name) : fs.readFileSync(0);
if (buf.length > 0 && buf[buf.length - 1] !== 10)
  buf = Buffer.concat([buf, Buffer.from('\n')]); // sentinel; spec ends lines with LF
const answer = solve(buf);
if (name) {
  const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
  fs.writeFileSync('/output/' + outName, answer);
} else {
  fs.writeSync(1, answer);
}
