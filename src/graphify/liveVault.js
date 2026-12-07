// Keeps the Knowledge Brain in step with the write-ups that are actually on the site.
//
// portfolio-vault.json is a snapshot: the Graphify + Obsidian graph of the write-ups that existed
// when it was built (rebuilt by hand with .graphify/export_site.py). This runs as the page loads and
// fills the gap, so publishing a write-up is enough to put it in the graph:
//   - a write-up that is not in the snapshot gets its own dot, linked to every note in the graph its
//     text mentions (tools, event IDs, ATT&CK techniques, CVEs ...), plus new dots for the ATT&CK
//     techniques, event IDs, CVEs and tools it names that the graph does not have yet;
//     it takes the colour group most of those links belong to (like Graphify's clustering would)
//     and links to that group's index note, as the Obsidian vault does.
//   - a write-up in the snapshot that is no longer on the site (deleted or moved) is taken out,
//     along with any notes that were only linked to it, so no dot leads to a missing page.
// The snapshot's own notes and links are never changed.

// Graphify gave some short names a longer label; the short name is what a write-up says
const ALIASES = {
  "Sysmon (System Monitor)": ["Sysmon"],
  "SPL (Splunk Search Processing Language)": ["SPL"],
  "KQL (Kusto Query Language)": ["KQL"],
  "Kibana (Elastic UI)": ["Kibana"],
  "Ubuntu Linux": ["Ubuntu"],
  "rex command (SPL regex)": ["rex command"],
  "Wazuh SIEMXDR": ["Wazuh"],
  "Nmap port scanner": ["Nmap"],
};
const ID = /^(T\d{4}(?:\.\d{3})?|TA\d{4}|M\d{4}|DET\d{4}|CVE-\d{4}-\d{4,}|CWE-\d+)\b/;

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// a whole-word match; short all-caps names (ARP, WAF, SPL) only in capitals, so "arp" in a word never counts
const wordRe = k => new RegExp(`(?<![\\w-])${esc(k)}(?![\\w-])`, /^[A-Z0-9]{2,5}$/.test(k) ? "" : "i");
const plain = html => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

// what a note can be called in a write-up
function keysOf(name) {
  const keys = new Set([name, ...(ALIASES[name] || [])]);
  const id = name.match(ID);
  if (id) keys.add(id[1]);                                   // "T1110.003 Password Spraying" -> "T1110.003"
  const ev = name.match(/^Event ID (\d{4})$/);
  if (ev) { keys.add(`EventCode ${ev[1]}`); keys.add(`EventCode=${ev[1]}`); keys.add(`Event ${ev[1]}`); keys.add(`${ev[1]} event`); }
  const paren = name.match(/^(.{3,}?) \((.+)\)$/);
  if (paren && !ALIASES[name]) keys.add(paren[1]);           // "Elastic Common Schema (ECS)" -> "Elastic Common Schema"
  return [...keys].filter(k => k.length >= 3 || /^[A-Z]{2,}$/.test(k));
}

export function liveVault(vault, entries) {
  const onSite = new Map(entries.filter(e => e.source).map(e => [e.source.replace(/^content\//, ""), e]));
  const nodes = vault.nodes.map(v => ({ ...v }));
  let links = vault.links.map(l => [...l]);
  const groupName = vault.groups.map(g => g.name);
  const indexNote = new Map(nodes.map((n, i) => [n.n, i]).filter(([n]) => n.startsWith("_COMMUNITY_")).map(([n, i]) => [n.slice(11), i]));

  // ── take out write-ups that are no longer on the site ──
  const gone = new Set(nodes.map((n, i) => (n.w && !onSite.has(n.w) ? i : -1)).filter(i => i >= 0));
  if (gone.size) {
    // notes that only belonged to it go with it: anything no remaining write-up can reach any more
    // (walking the links, but not through the group index notes, which join everything in a group)
    const nbr = nodes.map(() => []);
    links.forEach(([a, b]) => { nbr[a].push(b); nbr[b].push(a); });
    const isIndex = i => nodes[i].t === "community";
    const reach = skip => {
      const seen = new Set(), todo = [];
      nodes.forEach((n, i) => { if (n.w && !skip.has(i)) { seen.add(i); todo.push(i); } });
      while (todo.length) for (const j of nbr[todo.pop()]) if (!seen.has(j) && !skip.has(j) && !isIndex(j)) { seen.add(j); todo.push(j); }
      return seen;
    };
    const before = reach(new Set()), after = reach(gone);
    before.forEach(i => { if (!after.has(i)) gone.add(i); });
    links = links.filter(([a, b]) => !gone.has(a) && !gone.has(b));
  }

  // ── add the write-ups the snapshot does not have yet ──
  const known = new Set(nodes.map(n => n.w).filter(Boolean));
  const fresh = [...onSite].filter(([w]) => !known.has(w));
  const added = [];
  if (fresh.length) {
    // every note a write-up could mention, with the words that name it
    const matchers = [];
    nodes.forEach((n, i) => {
      if (gone.has(i) || n.t !== "concept") return;   // the shared ideas, not another write-up's own details
      keysOf(n.n).forEach(k => matchers.push([i, wordRe(k)]));
    });
    const byName = new Map(), byId = new Map();
    nodes.forEach((n, i) => {
      if (gone.has(i)) return;
      byName.set(n.n.toLowerCase(), i);
      const m = n.n.match(ID);
      if (m && !byId.has(m[1])) byId.set(m[1], i);
    });
    const link = new Set(links.map(([a, b]) => `${a}-${b}`));
    const addLink = (a, b) => { if (a === b) return; const k = a < b ? `${a}-${b}` : `${b}-${a}`; if (!link.has(k)) { link.add(k); links.push(a < b ? [a, b] : [b, a]); } };
    const vote = new Map(); // write-ups that land in the same category lean the same way
    nodes.forEach(n => { if (n.w && n.g >= 0) { const c = n.w.split("/")[0]; vote.set(c, [...(vote.get(c) || []), n.g]); } });

    for (const [w, e] of fresh) {
      const name = e.displayTitle || e.title || w.split("/").pop();
      const text = [name, e.summary, ...(e.skills || []), ...(e.tools || []), plain(e.content || "")].join("\n");
      const me = nodes.length;
      nodes.push({ n: name, g: -1, t: "document", w, auto: true });
      added.push(me);

      const hits = new Set();
      for (const [i, re] of matchers) if (!hits.has(i) && re.test(text)) hits.add(i);

      // things the write-up names that the graph has no note for yet
      const extra = [];
      const ids = new Set();
      for (const m of text.matchAll(/(?<![\w.])(T\d{4}(?:\.\d{3})?|CVE-\d{4}-\d{4,})(?![\w])/g)) ids.add(m[1]);
      for (const id of ids) byId.has(id) ? hits.add(byId.get(id)) : extra.push({ key: id, n: id, t: /^T/.test(id) ? "technique" : "concept" });
      for (const m of text.matchAll(/\b(?:Event\s?ID|EventCode)\s*[:=]?\s*(\d{1,5})\b/gi)) {
        const n = `Event ID ${m[1]}`;
        byName.has(n.toLowerCase()) ? hits.add(byName.get(n.toLowerCase())) : extra.push({ key: n.toLowerCase(), n, t: "concept" });
      }
      for (const tool of e.tools || []) {
        const t = tool.trim();
        if (!t || [...hits].some(i => keysOf(nodes[i].n).some(k => k.toLowerCase() === t.toLowerCase()))) continue;
        byName.has(t.toLowerCase()) ? hits.add(byName.get(t.toLowerCase())) : extra.push({ key: t.toLowerCase(), n: t, t: "concept" });
      }

      // colour group: where most of its links already sit, else where its category's write-ups sit
      const count = new Map();
      hits.forEach(i => { const g = nodes[i].g; if (g >= 0) count.set(g, (count.get(g) || 0) + 1); });
      if (!count.size) (vote.get(w.split("/")[0]) || []).forEach(g => count.set(g, (count.get(g) || 0) + 1));
      const g = count.size ? [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] : -1;
      nodes[me].g = g;

      hits.forEach(i => addLink(me, i));
      for (const x of extra) {
        let i = x.t === "technique" ? byId.get(x.key) : byName.get(x.key);
        if (i === undefined) {
          i = nodes.length;
          nodes.push({ n: x.n, g, t: "concept", auto: true, tech: x.t === "technique" ? x.key : undefined });
          if (x.t === "technique") byId.set(x.key, i); else byName.set(x.key, i);
        }
        addLink(me, i);
      }
      if (g >= 0 && indexNote.has(groupName[g])) addLink(me, indexNote.get(groupName[g]));
    }
  }

  if (!gone.size) return { nodes, links, added };
  // renumber without the removed notes
  const to = new Map();
  const kept = [];
  nodes.forEach((n, i) => { if (!gone.has(i)) { to.set(i, kept.length); kept.push(n); } });
  return {
    nodes: kept,
    links: links.filter(([a, b]) => to.has(a) && to.has(b)).map(([a, b]) => [to.get(a), to.get(b)]),
    added: added.map(i => to.get(i)),
  };
}

// new ATT&CK technique dots: "T1003" -> "T1003 OS Credential Dumping", once the ATT&CK list has loaded
export function nameTechniques(nodes, techniques) {
  nodes.forEach(n => {
    if (!n.tech) return;
    const t = techniques[n.tech];
    if (!t) return;
    const parent = n.tech.includes(".") ? techniques[n.tech.split(".")[0]] : null;
    n.n = `${n.tech} ${parent ? `${parent.n}: ` : ""}${t.n}`;
  });
}
