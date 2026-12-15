import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

// Fastest top-10 word frequency: one byte scan into an open-addressing
// hash table (no string allocation per occurrence; words are verified
// byte-for-byte on a hash hit, so hash collisions can never merge two
// different words), then a count histogram finds the 10th-place count
// so only the handful of candidates near the top are ever sorted.

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const inName = readdirSync(inDir)[0];
const buf = readFileSync(`${inDir}/${inName}`);
const n = buf.length;

let cap = 1024;
while (cap < n / 8 && cap < 1 << 19) cap <<= 1;
let mask = cap - 1;
let hashes = new Uint32Array(cap);
let starts = new Int32Array(cap);
let lens = new Uint32Array(cap);
let counts = new Uint32Array(cap);
let occupied: number[] = [];

function grow(): void {
  const oldHashes = hashes, oldStarts = starts, oldLens = lens, oldCounts = counts;
  const oldOccupied = occupied;
  cap <<= 1;
  mask = cap - 1;
  hashes = new Uint32Array(cap);
  starts = new Int32Array(cap);
  lens = new Uint32Array(cap);
  counts = new Uint32Array(cap);
  occupied = [];
  for (const old of oldOccupied) {
    const hu = oldHashes[old];
    let slot = (hu ^ (hu >>> 16)) & mask;
    while (counts[slot] !== 0) slot = (slot + 1) & mask;
    hashes[slot] = hu;
    starts[slot] = oldStarts[old];
    lens[slot] = oldLens[old];
    counts[slot] = oldCounts[old];
    occupied.push(slot);
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const s = i;
  let h = 5381;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = (h * 137 + c) | 0;
    i++;
  }
  const len = i - s;
  const hu = h >>> 0;
  let slot = (hu ^ (hu >>> 16)) & mask;
  for (;;) {
    if (counts[slot] === 0) {
      starts[slot] = s;
      lens[slot] = len;
      hashes[slot] = hu;
      counts[slot] = 1;
      occupied.push(slot);
      if (occupied.length > cap * 0.7) grow();
      break;
    }
    if (hashes[slot] === hu && lens[slot] === len) {
      let eq = true;
      const st = starts[slot];
      for (let k = 0; k < len; k++) {
        if (buf[st + k] !== buf[s + k]) { eq = false; break; }
      }
      if (eq) { counts[slot]++; break; }
    }
    slot = (slot + 1) & mask;
  }
}

// Byte-wise lexicographic compare of two table slots (shorter prefix first).
function cmpWord(a: number, b: number): number {
  const sa = starts[a], sb = starts[b];
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d !== 0) return d;
  }
  return la - lb;
}

let chosen: number[];
if (occupied.length <= 10) {
  chosen = occupied.slice().sort((a, b) => counts[b] - counts[a] || cmpWord(a, b));
} else {
  let max = 0;
  for (const slot of occupied) if (counts[slot] > max) max = counts[slot];
  const hist = new Uint32Array(max + 1);
  for (const slot of occupied) hist[counts[slot]]++;
  let acc = 0, thresh = 1;
  for (let c = max; c >= 1; c--) {
    acc += hist[c];
    if (acc >= 10) { thresh = c; break; }
  }
  const above: number[] = [];
  const equal: number[] = [];
  for (const slot of occupied) {
    if (counts[slot] > thresh) above.push(slot);
    else if (counts[slot] === thresh) equal.push(slot);
  }
  above.sort((a, b) => counts[b] - counts[a] || cmpWord(a, b));
  // The equal-count group can hold tens of thousands of words (every word
  // occurring exactly 3 times, say); keep only the lexicographically
  // smallest few with a bounded insertion list instead of sorting it all.
  const need = 10 - above.length;
  const best: number[] = [];
  for (const slot of equal) {
    if (best.length === need && cmpWord(slot, best[need - 1]) >= 0) continue;
    let pos = best.length;
    while (pos > 0 && cmpWord(slot, best[pos - 1]) < 0) pos--;
    best.splice(pos, 0, slot);
    if (best.length > need) best.pop();
  }
  chosen = above.concat(best);
}

const lines = chosen.map(
  (slot) => `${buf.toString("latin1", starts[slot], starts[slot] + lens[slot])} ${counts[slot]}`,
);
mkdirSync(outDir, { recursive: true });
const outName = inName.endsWith(".in") ? inName.slice(0, -3) + ".out" : inName + ".out";
writeFileSync(`${outDir}/${outName}`, lines.length ? lines.join("\n") + "\n" : "", "utf8");
