// diff-speed-01: a fast, dependency-free Myers line diff.
//
// run(input) returns makefun-diff 1.0.0's patch of { old, new } as one JSON
// string, byte for byte. Method, from the competition spec:
//
//   - Split each text into lines after every "\n" (a "\r" is part of its
//     line); a last segment with no "\n" is a line too, "" has 0 lines.
//     Two lines are equal only as identical code units, newline included.
//   - Keep the common prefix of lines, then the common suffix of the lines
//     left (never overlapping the prefix).
//   - On the middle, Myers's greedy search: on each diagonal keep the path
//     reaching furthest into the old text; on a tie between a deletion and
//     an insertion take the DELETION. First d to reach both ends is D.
//   - Backtrack from (n, m) at d = D down to 1 with the same tie-break,
//     then the d = 0 snake. Full op list = prefix keeps + middle ops +
//     suffix keeps.
//   - Render hunks: a change run is a maximal run of ops holding at least
//     one delete/insert; each hunk shows up to 3 kept lines before and
//     after each run, and runs at most 6 kept lines apart share one hunk.
//     Inside a run, deletions come before insertions. Each covered line is
//     written as its one-character marker (=, -, +) directly followed by
//     the line's content without its trailing "\n".
//
// Speed: every distinct line maps once to a small integer id (one Map per
// case, shared for old+new); the search compares ids in Int32Arrays, never
// strings. V snapshots are one Int32Array per d. The patch is built with
// array-push + join, never repeated += on huge strings.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** Split a text into lines; a line keeps its trailing "\n" when it has one. */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) break;
    lines.push(text.slice(start, nl + 1));
    start = nl + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/**
 * Myers greedy search on id arrays a (length n) and b (length m).
 * Appends the middle ops to types/idx (line indices offset by base).
 */
function myers(a, b, n, m, types, idx, base) {
  const max = n + m;
  const off = max;
  const v = new Int32Array(2 * max + 1);
  const snaps = [];
  let D = -1;
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d) x = v[off + k + 1];
      else if (k === d) x = v[off + k - 1] + 1;
      else {
        const down = v[off + k - 1];
        const right = v[off + k + 1];
        // Take the insertion only when it reaches strictly further than
        // the deletion; when both reach the same point (down + 1 == right)
        // take the DELETION. (The comparison is on the reached x, not on
        // the bare V values: down < right alone would take the insertion
        // on that tie, which is jsdiff's choice, not makefun-diff's.)
        x = down + 1 < right ? right : down + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x === n && y === m) {
        D = d;
        break;
      }
    }
    if (D >= 0) break;
    const snap = new Int32Array(2 * d + 1);
    snap.set(v.subarray(off - d, off + d + 1));
    snaps.push(snap);
  }

  // Backtrack from (n, m) at d = D, collecting ops in reverse.
  const rtypes = [];
  const ridx = [];
  let x = n;
  let y = m;
  for (let d = D; d >= 1; d--) {
    const vp = snaps[d - 1];
    const o = d - 1; // vp is indexed by k + o
    const k = x - y;
    let prevK;
    if (k === -d) prevK = k + 1;
    else if (k === d) prevK = k - 1;
    // Take the insertion only when it reached strictly further than the
    // deletion; when both reached the same point, take the deletion.
    else prevK = vp[k - 1 + o] + 1 < vp[k + 1 + o] ? k + 1 : k - 1;
    const prevX = vp[prevK + o];
    const prevY = prevX - prevK;
    const ins = prevK === k + 1;
    const stepX = prevX + (ins ? 0 : 1);
    // The snake from the step's end to (x, y): kept lines, in reverse.
    while (x > stepX) {
      x--;
      y--;
      rtypes.push(KEEP);
      ridx.push(base + x);
    }
    if (ins) {
      rtypes.push(INS);
      ridx.push(base + prevY);
    } else {
      rtypes.push(DEL);
      ridx.push(base + prevX);
    }
    x = prevX;
    y = prevY;
  }
  // d = 0: the remaining snake from (0, 0).
  while (x > 0) {
    x--;
    y--;
    rtypes.push(KEEP);
    ridx.push(base + x);
  }
  for (let i = rtypes.length - 1; i >= 0; i--) {
    types.push(rtypes[i]);
    idx.push(ridx[i]);
  }
}

/** Render the patch text for the full op list. */
function renderPatch(oldLines, newLines, types, idx, N, M) {
  const opCount = types.length;
  // Old/new line counts before each op, so hunk headers are arithmetic.
  const oldBefore = new Int32Array(opCount + 1);
  const newBefore = new Int32Array(opCount + 1);
  let del = 0;
  let ins = 0;
  for (let i = 0; i < opCount; i++) {
    oldBefore[i + 1] = oldBefore[i];
    newBefore[i + 1] = newBefore[i];
    const t = types[i];
    if (t === KEEP) {
      oldBefore[i + 1]++;
      newBefore[i + 1]++;
    } else if (t === DEL) {
      oldBefore[i + 1]++;
      del++;
    } else {
      newBefore[i + 1]++;
      ins++;
    }
  }

  // Change runs: maximal [start, end) of ops holding a delete/insert.
  const runs = [];
  let i = 0;
  while (i < opCount) {
    if (types[i] === KEEP) {
      i++;
      continue;
    }
    const start = i;
    while (i < opCount && types[i] !== KEEP) i++;
    runs.push(start, i);
  }

  // Merge runs at most 6 kept lines apart into hunks, with up to 3 kept
  // lines of context on each side of each run.
  const hunks = [];
  for (let r = 0; r < runs.length; r += 2) {
    let gs = runs[r];
    let ge = runs[r + 1];
    while (r + 2 < runs.length && runs[r + 2] - ge <= 6) {
      r += 2;
      ge = runs[r + 1];
    }
    const prevEnd = hunks.length === 0 ? 0 : hunks[hunks.length - 1][1];
    const nextStart = r + 2 < runs.length ? runs[r + 2] : opCount;
    const hs = gs - Math.min(3, gs - prevEnd);
    const he = ge + Math.min(3, opCount - ge, nextStart - ge);
    hunks.push([hs, he]);
  }

  const out = [];
  out.push(`makefun-diff/1 old=${N} new=${M} hunks=${hunks.length} deleted=${del} inserted=${ins}\n`);
  for (let h = 0; h < hunks.length; h++) {
    const hs = hunks[h][0];
    const he = hunks[h][1];
    out.push(`@ ${oldBefore[hs] + 1} ${oldBefore[he] - oldBefore[hs]} ${newBefore[hs] + 1} ${newBefore[he] - newBefore[hs]}\n`);
    for (let j = hs; j < he; j++) {
      const t = types[j];
      const line = t === INS ? newLines[idx[j]] : oldLines[idx[j]];
      const bare = line.charCodeAt(line.length - 1) !== 10;
      const body = bare ? line : line.slice(0, -1);
      out.push(t === KEEP ? `=${body}\n` : t === DEL ? `-${body}\n` : `+${body}\n`);
      if (bare) out.push('%\n');
    }
  }
  return out.join('');
}

export function run(input) {
  const oldLines = splitLines(input.old);
  const newLines = splitLines(input.new);
  const N = oldLines.length;
  const M = newLines.length;

  // One Map for both texts: each distinct line string -> a small integer id.
  const ids = new Map();
  const oldIds = new Int32Array(N);
  const newIds = new Int32Array(M);
  let nextId = 0;
  for (let i = 0; i < N; i++) {
    const s = oldLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    oldIds[i] = id;
  }
  for (let i = 0; i < M; i++) {
    const s = newLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    newIds[i] = id;
  }

  // Common prefix, then common suffix (never overlapping the prefix).
  let p = 0;
  while (p < N && p < M && oldIds[p] === newIds[p]) p++;
  let s = 0;
  while (s < N - p && s < M - p && oldIds[N - 1 - s] === newIds[M - 1 - s]) s++;
  const n = N - p - s;
  const m = M - p - s;

  // Op lists: type (KEEP/DEL/INS) and the line index (into old/new lines).
  const types = [];
  const idx = [];
  for (let i = 0; i < p; i++) {
    types.push(KEEP);
    idx.push(i);
  }
  if (n === 0) {
    for (let j = 0; j < m; j++) {
      types.push(INS);
      idx.push(p + j);
    }
  } else if (m === 0) {
    for (let i = 0; i < n; i++) {
      types.push(DEL);
      idx.push(p + i);
    }
  } else {
    myers(oldIds.subarray(p, p + n), newIds.subarray(p, p + m), n, m, types, idx, p);
  }
  for (let i = 0; i < s; i++) {
    types.push(KEEP);
    idx.push(N - s + i);
  }

  // Within each change run (a maximal run of ops holding a delete/insert),
  // list ALL deletions first, then ALL insertions, each kind in order.
  // The backtrack's tie-break decides which lines are kept; the run's
  // order is deletions before insertions.
  {
    let i = 0;
    const tmpTypes = [];
    const tmpIdx = [];
    while (i < types.length) {
      if (types[i] === KEEP) {
        i++;
        continue;
      }
      const start = i;
      while (i < types.length && types[i] !== KEEP) i++;
      tmpTypes.length = 0;
      tmpIdx.length = 0;
      for (let j = start; j < i; j++) {
        if (types[j] === DEL) {
          tmpTypes.push(DEL);
          tmpIdx.push(idx[j]);
        }
      }
      for (let j = start; j < i; j++) {
        if (types[j] === INS) {
          tmpTypes.push(INS);
          tmpIdx.push(idx[j]);
        }
      }
      for (let j = 0; j < tmpTypes.length; j++) {
        types[start + j] = tmpTypes[j];
        idx[start + j] = tmpIdx[j];
      }
    }
  }

  return renderPatch(oldLines, newLines, types, idx, N, M);
}
