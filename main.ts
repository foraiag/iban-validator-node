// Fastest bulk IBAN checksum validator in Node, stdlib only.
//
// Contract: read the only file in /input, answer one line per input line
// in /output. Spaces are removed and letters upper-cased; a line whose
// first two characters are not both A-Z answers "XX INVALID", otherwise
// it is valid exactly when it is 15-34 characters, matches the IBAN
// shape, and the rearranged number is 1 mod 97. Without /input, stdin
// and stdout stand in for local runs.
//
// Speed: one pass over the raw buffer with a byte table (digits 0-9,
// letters 10-35, space and newline as sentinels, anything else invalid).
// The rearrangement folds algebraically: the body accumulates as rem,
// the first four characters always expand to six digits, and
// 10^6 mod 97 = 27, so the check is ((rem mod 97) * 27 + first4) mod 97.
// Digit runs step four at a time, letter pairs as one four-digit step,
// rem reduces only past 4e11 so every intermediate stays exact in a
// double, and certainly-invalid lines skip to their newline natively.
// Answers land in one preallocated buffer, written with a single write.

const fs = require('node:fs');

const VALUE = new Int16Array(256).fill(-1);
for (let i = 0; i < 10; i++) VALUE[48 + i] = i;
for (let i = 0; i < 26; i++) {
  VALUE[65 + i] = 10 + i;
  VALUE[97 + i] = 10 + i;
}
VALUE[32] = -2;
VALUE[10] = -3;

const COUNTRY_BASE = new Int16Array(676);
for (let a = 0; a < 26; a++) {
  for (let b = 0; b < 26; b++) {
    COUNTRY_BASE[a * 26 + b] = (((a + 10) * 100 + (b + 10)) * 100) % 97;
  }
}

function solve(buf) {
  let capacity = buf.length + 1024;
  let out = Buffer.allocUnsafe(capacity);
  let written = 0;
  let i = 0;
  const n = buf.length;

  function emitInvalid(c0, c1) {
    out[written++] = c0;
    out[written++] = c1;
    out[written++] = 32;
    for (const byte of [73, 78, 86, 65, 76, 73, 68, 10]) {
      out[written++] = byte;
    }
  }

  function skipLine() {
    i = buf.indexOf(10, i) + 1;
  }

  function nextNonSpace() {
    let byte = buf[i];
    while (byte === 32) {
      i++;
      byte = buf[i];
    }
    return byte;
  }

  while (i < n) {
    if (written + 11 > capacity) {
      const bigger = Buffer.allocUnsafe(capacity * 2 + 1024);
      out.copy(bigger, 0, 0, written);
      out = bigger;
      capacity = bigger.length;
    }

    let byte = nextNonSpace();
    if (byte === 10) {
      i++;
      emitInvalid(88, 88);
      continue;
    }
    const first = VALUE[byte];
    if (first < 10) {
      skipLine();
      emitInvalid(88, 88);
      continue;
    }
    const c0 = byte >= 97 ? byte - 32 : byte;
    i++;

    byte = nextNonSpace();
    const second = VALUE[byte];
    if (second < 10) {
      if (byte === 10) i++; else skipLine();
      emitInvalid(88, 88);
      continue;
    }
    const c1 = byte >= 97 ? byte - 32 : byte;
    i++;

    byte = nextNonSpace();
    const check0 = VALUE[byte];
    if (check0 < 0 || check0 > 9) {
      if (byte === 10) i++; else skipLine();
      emitInvalid(c0, c1);
      continue;
    }
    i++;
    byte = nextNonSpace();
    const check1 = VALUE[byte];
    if (check1 < 0 || check1 > 9) {
      if (byte === 10) i++; else skipLine();
      emitInvalid(c0, c1);
      continue;
    }
    i++;

    const headValue = COUNTRY_BASE[(first - 10) * 26 + (second - 10)]
      + check0 * 10 + check1;
    let length = 4;
    let rem = 0;
    let ok = true;
    for (;;) {
      byte = buf[i];
      const value = VALUE[byte];
      if (value >= 0) {
        length++;
        if (length > 34) {
          ok = false;
          skipLine();
          break;
        }
        if (value < 10) {
          const b1 = buf[i + 1];
          const b2 = buf[i + 2];
          const b3 = buf[i + 3];
          if (((b1 - 48) >>> 0) < 10 && ((b2 - 48) >>> 0) < 10
              && ((b3 - 48) >>> 0) < 10) {
            length += 3;
            if (length > 34) {
              ok = false;
              skipLine();
              break;
            }
            rem = rem * 10000 + value * 1000 + (b1 - 48) * 100
              + (b2 - 48) * 10 + (b3 - 48);
            i += 4;
          } else if (((b1 - 48) >>> 0) < 10) {
            length++;
            if (length > 34) {
              ok = false;
              skipLine();
              break;
            }
            rem = rem * 100 + value * 10 + (b1 - 48);
            i += 2;
          } else {
            rem = rem * 10 + value;
            i++;
          }
        } else {
          const pair = VALUE[buf[i + 1]];
          if (pair >= 10) {
            length++;
            if (length > 34) {
              ok = false;
              skipLine();
              break;
            }
            rem = rem * 10000 + value * 100 + pair;
            i += 2;
          } else {
            rem = rem * 100 + value;
            i++;
          }
        }
        if (rem > 4e11) rem %= 97;
      } else if (value === -2) {
        i++;
      } else if (value === -3) {
        i++;
        break;
      } else {
        ok = false;
        skipLine();
        break;
      }
    }

    const valid = ok && length >= 15
      && ((rem % 97) * 27 + headValue) % 97 === 1;
    if (valid) {
      out[written++] = c0;
      out[written++] = c1;
      out[written++] = 32;
      for (const byte2 of [86, 65, 76, 73, 68, 10]) {
        out[written++] = byte2;
      }
    } else {
      emitInvalid(c0, c1);
    }
  }
  return out.subarray(0, written);
}

let name = null;
try {
  name = fs.readdirSync('/input')[0];
} catch {
  name = null;
}
let buf = name ? fs.readFileSync('/input/' + name) : fs.readFileSync(0);
if (buf.length > 0 && buf[buf.length - 1] !== 10) {
  buf = Buffer.concat([buf, Buffer.from('\n')]);
}
const answer = solve(buf);
if (name) {
  const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
  fs.writeFileSync('/output/' + outName, answer);
} else {
  fs.writeSync(1, answer);
}
