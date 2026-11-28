# diff-speed-entry

A faster drop-in for make.fun's own `makefun-diff` 1.0.0: a dependency-free
Myers line diff whose patch output matches makefun-diff byte for byte, in
less CPU time.

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Iruwae/diff-speed-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Iruwae/diff-speed-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

Competition: [Diff two texts faster, 27 November 2026](https://make.fun/bounty/diff-speed-01-run-20261126)

## How it is fast

- Every distinct line maps once to a small integer id (one `Map` per case,
  shared for old+new); the Myers search compares ids in `Int32Array`s,
  never strings.
- Myers greedy search with the deletion-wins tie-break, prefix/suffix trim,
  and one compact `Int32Array` V snapshot per d for the backtrack.
- The patch is built with array-push + `join`, never repeated `+=` on huge
  strings.
- `main.ts` sets `--no-incremental-marking` before importing `solve.js`.

## Files

- `solve.js` — the diff. Exports `run({ old, new })`, returns the patch as
  one JSON string.
- `main.ts` — the harness driver: reads `cases.json`, answers each case
  with `run`, writes `answers.json`.
