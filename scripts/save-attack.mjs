// Saves a small copy of MITRE ATT&CK (Enterprise) for the ATT&CK coverage tracker.
// Run "npm run save-attack" when MITRE publishes a new ATT&CK version (about twice a year).
// Source: MITRE's official STIX data, https://github.com/mitre-attack/attack-stix-data
import { writeFileSync } from "node:fs";

const URL = "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json";
const OUT = new globalThis.URL("../src/attack/enterprise.json", import.meta.url);

const res = await fetch(URL);
if (!res.ok) throw new Error(`Download failed: ${res.status}`);
const bundle = await res.json();
const live = bundle.objects.filter(o => !o.revoked && !o.x_mitre_deprecated);

const extId = o => o.external_references?.find(r => r.source_name === "mitre-attack")?.external_id;

// Tactics in the order of the Enterprise matrix
const matrix = live.find(o => o.type === "x-mitre-matrix");
const tacticById = Object.fromEntries(live.filter(o => o.type === "x-mitre-tactic").map(o => [o.id, o]));
const tactics = matrix.tactic_refs.map(ref => tacticById[ref]).filter(Boolean)
  .map(t => ({ id: extId(t), key: t.x_mitre_shortname, name: t.name }));

const techniques = {};
for (const o of live.filter(o => o.type === "attack-pattern")) {
  const id = extId(o);
  if (!id) continue;
  const entry = { n: o.name };
  if (!o.x_mitre_is_subtechnique) {
    entry.t = (o.kill_chain_phases || [])
      .filter(p => p.kill_chain_name === "mitre-attack")
      .map(p => p.phase_name);
  }
  techniques[id] = entry;
}

const sorted = Object.fromEntries(Object.entries(techniques).sort(([a], [b]) => a.localeCompare(b)));
const version = live.find(o => o.type === "x-mitre-collection")?.x_mitre_version || "";

writeFileSync(OUT, JSON.stringify({ version, tactics, techniques: sorted }));
const subs = Object.keys(sorted).filter(k => k.includes(".")).length;
console.log(`ATT&CK v${version}: ${tactics.length} tactics, ${Object.keys(sorted).length - subs} techniques, ${subs} sub-techniques`);
