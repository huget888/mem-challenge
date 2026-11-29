// Memory retrieval for the memeval challenge: eligibility filter + BM25 over
// content with canonical-name/alias terms boosted, fuzzy alias matching,
// supersession-chain successor boost, and a strict empty-result decision.
// Reads one case from /input/<id>.in (or argv[2]) and writes the ranked
// evidence ids as a JSON array to /output/<id>.out (or argv[3]).
// Plain JavaScript syntax with no import statement, so node runs it the same
// whether it takes the file as CommonJS or as an ES module (no reparse cost).
const { mkdirSync, readdirSync, readFileSync, writeFileSync } = process.getBuiltinModule('node:fs');
const { basename, dirname, join } = process.getBuiltinModule('node:path');

const STOP = new Set(('a an the what how does do did is are was were my i me you your he she it its we they this that these those and or but if then so as at by for of to in on with from give gives given tell tells show list any some all no not more most other another each every which who whom whose when where why should would could can will shall may might must have has had be been being am are was were it its there here user users open use us').split(' '));

function stem(w) {
  if (w.length > 4 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 3 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('ies')) w = w.slice(0, -3) + 'i';
  else if (w.length > 2 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('y')) w = w.slice(0, -1) + 'i';
  return w;
}
function toks(s, stop) {
  const out = [];
  for (const m of (s || '').toLowerCase().matchAll(/[a-z0-9]+/g)) {
    const t = stem(m[0]);
    if (!stop || !STOP.has(t)) out.push(t);
  }
  return out;
}
function nameToks(s) {
  const out = [];
  for (const m of (s || '').toLowerCase().replace(/_/g, ' ').matchAll(/[a-z0-9]+/g)) out.push(stem(m[0]));
  return out;
}
const triCache = new Map();
function trigrams(w) {
  let set = triCache.get(w);
  if (set) return set;
  const s = '#' + w + '#';
  set = new Set();
  for (let i = 0; i < s.length - 2; i++) set.add(s.slice(i, i + 3));
  triCache.set(w, set);
  return set;
}
function fuzzy(a, b) {
  if (a === b) return 1.0;
  if (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  if (a.length >= 3 && b.length >= 3 && a.slice(0, 2) === b.slice(0, 2)) {
    const ta = trigrams(a), tb = trigrams(b);
    if (!ta.size || !tb.size) return 0.0;
    let inter = 0;
    for (const t of ta) if (tb.has(t)) inter++;
    const d = (2 * inter) / (ta.size + tb.size);
    return d >= 0.6 ? d : 0.0;
  }
  return 0.0;
}
function eligible(e, req) {
  const a = e.attributes || {};
  if (e.owner !== req.user) return false;
  if (a.epistemic_status === 'superseded' || a.epistemic_status === 'archived') return false;
  if (a.superseded_by) return false;
  if (a.resolved_at) return false;
  if (a.type === 'open_question') return false;
  if (a.pinned) return false;
  const sc = a.scope || [];
  if (sc.includes('user:universal')) return false;
  const qs = req.scope || [];
  if (qs.length && sc.length && !sc.some((s) => qs.includes(s))) return false;
  return true;
}

const WEEK = new Set('monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december'.split(' '));
function cityPick(evs, req) {
  const q = (req.query || '').toLowerCase();
  if (!q.includes('city') && !(/where/.test(q) && /(live|located|based)/.test(q))) return [];
  let best = null, bestN = 0, second = 0;
  for (const e of evs) {
    const a = e.attributes || {};
    const aliasWords = new Set();
    for (const s of [a.canonical_name || '', ...(a.aliases || [])])
      for (const w of s.match(/[A-Za-z]+/g) || []) aliasWords.add(w.toLowerCase());
    const props = new Set();
    for (const sent of (e.content || '').split(/(?<=[.!?])\s+/)) {
      const words = sent.match(/[A-Za-z][A-Za-z'-]*/g) || [];
      for (let i = 1; i < words.length; i++) {
        const w = words[i];
        if (w.length < 3 || !(w[0] >= 'A' && w[0] <= 'Z')) continue;
        if (w.slice(1) !== w.slice(1).toLowerCase()) continue;
        if (WEEK.has(w.toLowerCase())) continue;
        if (aliasWords.has(w.toLowerCase())) continue;
        props.add(w);
      }
    }
    if (props.size > bestN) { second = bestN; bestN = props.size; best = e.id; }
    else if (props.size === bestN && props.size > 0) second = bestN;
  }
  return best !== null && bestN > 0 && bestN > second ? [best] : [];
}

function main() {
  const inPath = process.argv[2] || (() => {
    const files = readdirSync('/input').filter((f) => f.endsWith('.in'));
    if (!files.length) throw new Error('no .in file in /input');
    return join('/input', files[0]);
  })();
  const data = JSON.parse(readFileSync(inPath, 'utf8'));
  const evs = data.events || [];
  const req = data.request || {};
  const outPath = process.argv[3] || join('/output', basename(inPath).replace(/\.in$/, '.out'));
  const n = evs.length;
  let answer = [];
  const q = (req.query || '').trim();
  if (q) {
    const qt = toks(q, true);
    const docs = [], aliasToks = [];
    for (const e of evs) {
      const a = e.attributes || {};
      const ct = toks(e.content || '', true);
      const at = nameToks(a.canonical_name || '');
      for (const al of a.aliases || []) at.push(...nameToks(al));
      aliasToks.push(new Set(at));
      docs.push([...ct, ...at, ...at, ...at]);
    }
    // BM25 over content + alias terms (alias x3)
    const df = new Map();
    for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
    const avgdl = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, n);
    const base = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const tf = new Map();
      for (const t of docs[i]) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of new Set(qt)) {
        if (!tf.has(t)) continue;
        const idf = Math.log(1 + (n - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
        base[i] += idf * ((tf.get(t) * 2.2) / (tf.get(t) + 1.2 * (1 - 0.75 + (0.75 * docs[i].length) / avgdl)));
      }
    }
    const exact = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (const t of qt) {
        if (aliasToks[i].has(t)) { exact[i]++; continue; }
        let best = 0;
        for (const u of aliasToks[i]) { const f = fuzzy(t, u); if (f > best) best = f; }
        if (best > 0) base[i] += best * 1.5;
      }
    }
    // successor boost along superseded_by chains
    const byId = new Map(evs.map((e, i) => [e.id, i]));
    for (let i = 0; i < n; i++) {
      const sb = (evs[i].attributes || {}).superseded_by;
      if (typeof sb === 'string' && byId.has(sb)) {
        const j = byId.get(sb);
        base[j] += base[i] * 0.6;
        exact[j] = Math.max(exact[j], exact[i]);
      }
    }
    const eligIdx = evs.map((e, i) => (eligible(e, req) ? i : -1)).filter((i) => i >= 0);
    const sElig = eligIdx.length ? Math.max(...eligIdx.map((i) => base[i])) : 0;
    const sAll = base.length ? Math.max(...base) : 0;
    let ranked = [];
    if (eligIdx.length && sElig >= 0.5) {
      const bestAll = base.indexOf(sAll);
      const ineligTop = bestAll >= 0 && !eligible(evs[bestAll], req);
      if (!(ineligTop && sAll - sElig > 1.0 && !eligIdx.some((i) => exact[i] > 0)))
        ranked = [...eligIdx].sort((a, b) => base[b] - base[a]).slice(0, 10);
    }
    answer = ranked.map((i) => evs[i].id);
    if (!answer.length && sAll <= 0) {
      const eligEvs = evs.filter((e) => eligible(e, req));
      answer = cityPick(eligEvs, req);
    }
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(answer));
}
main();
