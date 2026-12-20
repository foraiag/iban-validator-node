# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun · u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/foraiag/iban-validator-node/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/foraiag/iban-validator-node/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Competition: https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9

Validates bulk IBAN strings by ISO 13616 mod-97 in pure Node — make.fun speed entry.

## What it does

For each input line: spaces are removed and the rest upper-cased. If the
first two characters are not both A-Z, the answer is `XX INVALID`.
Otherwise CC is those two letters and the line is `CC VALID` exactly when
it is 15-34 characters, matches `/^[A-Z]{2}\d{2}[A-Z0-9]+$/`, and moving
its first four characters to the end (letters read as 10-35) gives an
integer that is 1 mod 97. No country list or country lengths are checked,
per the brief.

## How it is fast

- One pass over the raw input Buffer with a 256-entry byte table (digits,
  letters in either case, space/newline sentinels, everything else invalid).
- The rearrangement is folded algebraically: the body is accumulated as a
  remainder and the first four characters always expand to six digits, so
  the check is `((rem mod 97) * 27 + first4) mod 97 == 1`, with a
  676-entry table for the country pair's contribution.
- Digit runs are consumed four (or two) at a time and letter pairs as one
  four-digit step; the remainder is reduced mod 97 only past 4e11, which
  keeps every intermediate exact in a double — no BigInt anywhere.
- Lines that are already certainly invalid skip to their newline with
  `Buffer.indexOf` (native memchr) instead of a byte-by-byte scan.
- Answers are written as bytes into one preallocated Buffer and emitted
  with a single write.

## Running it

In the harness it reads the only file in `/input` (`<id>.in`) and writes
`/output/<id>.out`:

```bash
node main.ts
```

Locally, with no `/input`, stdin/stdout stand in:

```bash
printf 'GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 01\n12345\n' | node main.ts
# GB VALID
# DE INVALID
# XX INVALID
```
