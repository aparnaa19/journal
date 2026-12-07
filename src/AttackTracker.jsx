// MITRE ATT&CK coverage tracker. Technique IDs are read from the write-ups
// (see attackEntries in main.jsx), so the numbers grow on their own each time
// a write-up with new technique IDs is published. Names and tactics come from
// src/attack/enterprise.json ("npm run save-attack" refreshes it).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ATTACK from "./attack/enterprise.json";
import "./attack.css";

const NEW_DAYS = 30;
const DAY = 86400000;

const parentOf = id => id.split(".")[0];
const mitreUrl = id => `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`;
const toTime = iso => Date.parse(`${iso}T00:00:00Z`);
const heat = n => (n >= 3 ? 3 : n);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tacticName = Object.fromEntries(ATTACK.tactics.map(t => [t.key, t.name]));

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// ── Coverage model ───────────────────────────────────────

export function buildCoverage(entries) {
  const known = entries
    .map(e => ({ ...e, ids: e.ids.filter(id => ATTACK.techniques[id]) }))
    .filter(e => e.ids.length);

  const records = new Map();
  for (const e of known) for (const id of e.ids) {
    if (!records.has(id)) records.set(id, { id, name: ATTACK.techniques[id].n, entries: [] });
    records.get(id).entries.push(e);
  }

  const byParent = new Map();
  for (const rec of records.values()) {
    const pid = parentOf(rec.id);
    if (!byParent.has(pid)) {
      byParent.set(pid, { id: pid, name: ATTACK.techniques[pid].n, tactics: ATTACK.techniques[pid].t || [], subs: [], entries: new Set() });
    }
    const p = byParent.get(pid);
    if (rec.id !== pid) p.subs.push(rec);
    rec.entries.forEach(e => p.entries.add(e));
  }

  // When each ID was first mapped, and which of them are recent
  const firstSeen = {};
  for (const e of [...known].sort((a, b) => a.added.localeCompare(b.added))) {
    for (const id of e.ids) for (const k of [id, parentOf(id)]) firstSeen[k] ??= e.added;
  }
  const isNew = id => Date.now() - toTime(firstSeen[id]) < NEW_DAYS * DAY;

  const parents = [...byParent.values()].map(p => {
    const list = [...p.entries].sort((a, b) => b.added.localeCompare(a.added));
    return {
      ...p,
      entries: list,
      subs: p.subs.sort((a, b) => a.id.localeCompare(b.id)).map(s => ({ ...s, isNew: isNew(s.id) })),
      first: firstSeen[p.id],
      isNew: isNew(p.id),
      level: heat(list.length),
    };
  });

  const tactics = ATTACK.tactics.map(t => ({
    ...t,
    total: Object.values(ATTACK.techniques).filter(x => x.t?.includes(t.key)).length,
    covered: parents.filter(p => p.tactics.includes(t.key))
      .sort((a, b) => b.entries.length - a.entries.length || a.id.localeCompare(b.id)),
  }));

  // Running total, one point per day that something was published
  const days = new Map();
  for (const e of known) days.set(e.added, [...(days.get(e.added) || []), e]);
  const seen = new Set();
  const points = [...days.keys()].sort().map(date => {
    const added = [];
    for (const e of days.get(date)) for (const id of e.ids) for (const k of [parentOf(id), id]) {
      if (seen.has(k)) continue;
      seen.add(k);
      added.push({ id: k, entry: e });
    }
    return { date, total: seen.size, added, entries: days.get(date) };
  });

  const subCount = parents.reduce((n, p) => n + p.subs.length, 0);
  return {
    parents,
    tactics,
    points,
    subCount,
    total: parents.length + subCount,
    tacticsCovered: tactics.filter(t => t.covered.length).length,
    writeups: known.length,
    latest: [...points].reverse().find(p => p.added.length),
  };
}

// ── Small hooks ──────────────────────────────────────────

function useInView(ref, threshold = 0.25) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setInView(true); io.disconnect(); }
    }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return inView;
}

function useCountUp(target, active, ms = 1100) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) return;
    if (reducedMotion()) { setValue(target); return; }
    let raf, start;
    const step = t => {
      start ??= t;
      const k = Math.min(1, (t - start) / ms);
      setValue(Math.round(target * (1 - Math.pow(1 - k, 4))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, ms]);
  return value;
}

function linkTo(path, navigateTo, hrefOf) {
  return {
    href: hrefOf(path),
    onClick: e => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigateTo(path);
    },
  };
}

// ── Homepage card ────────────────────────────────────────

// One row per ATT&CK tactic, in attack-chain order, listing the technique IDs mapped to it
function TacticList({ tactics, play }) {
  return (
    <div className={`tactic-rows${play ? " is-in" : ""}`}>
      <p className="tr-head">
        <span>ATT&amp;CK tactic</span>
        <span>Technique IDs mapped</span>
        <span>#</span>
      </p>
      <ol className="tr-list">
        {tactics.map((t, i) => (
          <li key={t.key} className={t.covered.length ? "" : "is-empty"} style={{ "--d": `${i * 40}ms` }}>
            <span className="tr-name">{t.name}</span>
            <span className="tr-ids">
              {t.covered.length
                ? t.covered.map(p => (
                    <code key={p.id} title={`${p.id} ${p.name}${p.subs.length ? ` (+${p.subs.length} sub-technique${p.subs.length === 1 ? "" : "s"})` : ""}`}>{p.id}</code>
                  ))
                : <i>not covered yet</i>}
            </span>
            <span className="tr-count">{t.covered.length || ""}</span>
          </li>
        ))}
      </ol>
      <p className="attack-viz-note">Tactics run top to bottom in the order an attack unfolds. Hover an ID to see its name.</p>
    </div>
  );
}

export function AttackSummary({ entries, navigateTo, hrefOf }) {
  const cov = useMemo(() => buildCoverage(entries), [entries]);
  const ref = useRef(null);
  const inView = useInView(ref);
  const count = useCountUp(cov.total, inView);
  if (!cov.total) return null;
  const latest = cov.latest;
  const latestIds = latest?.added.filter(a => a.id.includes(".") || !latest.added.some(b => b.id.startsWith(`${a.id}.`)));

  return (
    <section className="attack-section" aria-label="MITRE ATT&CK coverage">
      <span className="section-label">MITRE ATT&amp;CK Coverage</span>
      <a className={`attack-card${inView ? " is-in" : ""}`} ref={ref} {...linkTo("/attack", navigateTo, hrefOf)}>
        <div className="attack-card-main">
          <p className="attack-kicker">MITRE ATT&amp;CK coverage tracker</p>
          <p className="attack-big">
            <span className="attack-num">{count}</span>
            <span className="attack-unit">techniques<br />mapped</span>
          </p>
          <p className="attack-sub">
            {plural(cov.parents.length, "technique")} and {plural(cov.subCount, "sub-technique")} across{" "}
            <b>{cov.tacticsCovered} of {cov.tactics.length} tactics</b>, from {plural(cov.writeups, "write-up")}.
          </p>
          {latest && (
            <p className="attack-latest">
              <span>Latest</span>
              {latestIds.slice(0, 3).map(a => <code key={a.id}>{a.id}</code>)}
              {latestIds.length > 3 && <em>+{latestIds.length - 3}</em>}
            </p>
          )}
          <span className="attack-open">Open the tracker <span aria-hidden="true">→</span></span>
        </div>
        <div className="attack-card-viz">
          <TacticList tactics={cov.tactics} play={inView} />
        </div>
      </a>
    </section>
  );
}

// ── Tracker page ─────────────────────────────────────────

// ── The matrix, laid out like the Enterprise matrix on attack.mitre.org ──
// One column per tactic, every technique in it, sub-techniques behind the bar on each cell.
// Cells covered in a write-up are shaded (darker = more write-ups) and open the write-up;
// the rest open MITRE's own page for the technique.

const SUBS = {};
for (const id of Object.keys(ATTACK.techniques)) if (id.includes(".")) (SUBS[parentOf(id)] ||= []).push(id);
for (const k of Object.keys(SUBS)) SUBS[k].sort();
const COLUMNS = ATTACK.tactics.map(t => ({
  ...t,
  items: Object.entries(ATTACK.techniques)
    .filter(([id, v]) => !id.includes(".") && v.t?.includes(t.key))
    .map(([id, v]) => ({ id, name: v.n }))
    .sort((a, b) => a.name.localeCompare(b.name)),
}));

// write-ups behind every ID; a technique also counts the write-ups behind its sub-techniques
function writeupsById(cov) {
  const map = {};
  for (const p of cov.parents) {
    map[p.id] = p.entries;
    for (const s of p.subs) map[s.id] = [...s.entries].sort((a, b) => b.added.localeCompare(a.added));
  }
  return map;
}

function Cell({ id, name, sub, count, hits, onPick, children }) {
  const level = hits ? heat(hits.length) : 0;
  const label = `${id} ${name}`;
  const body = (
    <span className="am-name">
      {name}{count > 0 && <span className="am-count"> ({count})</span>}
    </span>
  );
  return level ? (
    <button type="button" data-id={id} className={`am-cell${sub ? " is-sub" : ""} is-hit heat-${level}`} onClick={e => onPick(id, e.currentTarget)}
      title={`${label} · in ${plural(hits.length, "write-up")}`}>
      {body}{children}
    </button>
  ) : (
    <a data-id={id} className={`am-cell${sub ? " is-sub" : ""}`} href={mitreUrl(id)} target="_blank" rel="noreferrer"
      title={`${label} · not covered yet (opens attack.mitre.org)`}>
      {body}{children}
    </a>
  );
}

// only the techniques covered in a write-up, under only the tactics that have some
function Matrix({ hitsOf, layout, open, toggle, onPick }) {
  const columns = COLUMNS
    .map(col => ({ ...col, covered: col.items.filter(it => hitsOf[it.id]) }))
    .filter(col => col.covered.length);
  return (
    <div className={`am-matrix is-${layout}`} tabIndex={0} aria-label="ATT&CK techniques covered in my write-ups, by tactic">
      {columns.map(col => {
        return (
          <div className="am-col" key={col.key}>
            <div className="am-tactic">
              <b>{col.name}</b>
              <span>{col.id}</span>
              <em>{col.covered.length} of {plural(col.items.length, "technique")}</em>
            </div>
            {col.covered.map(it => {
              const subs = (SUBS[it.id] || []).filter(sid => hitsOf[sid]);
              const isOpen = subs.length > 0 && open.has(it.id);
              return (
                <div key={it.id} className={`am-tech${subs.length ? " has-subs" : ""}${isOpen ? " is-open" : ""}`}>
                  <div className="am-techrow">
                    <Cell id={it.id} name={it.name} count={subs.length} hits={hitsOf[it.id]} onPick={onPick} />
                    {subs.length > 0 && (
                      <button type="button" className="am-handle" aria-expanded={isOpen} onClick={() => toggle(it.id)}
                        aria-label={`${isOpen ? "Hide" : "Show"} the ${subs.length} sub-techniques of ${it.name}`}
                        title={`${isOpen ? "Hide" : "Show"} sub-techniques`} />
                    )}
                  </div>
                  {isOpen && (
                    <div className="am-subs">
                      {subs.map(sid => (
                        <Cell key={sid} id={sid} sub name={ATTACK.techniques[sid].n} hits={hitsOf[sid]} onPick={onPick} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// several write-ups map the technique: a small menu to pick one
function Picker({ pick, onClose, navigateTo, hrefOf }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = pick.el.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24);
      const h = ref.current?.offsetHeight || 0;
      const below = r.bottom + 6 + h < window.innerHeight - 8;
      setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - h), width: w });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [pick]);
  useEffect(() => {
    const down = e => { if (!ref.current?.contains(e.target) && !pick.el.contains(e.target)) onClose(); };
    const key = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    ref.current?.querySelector("a")?.focus({ preventScroll: true });
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [pick, onClose]);
  const t = ATTACK.techniques[pick.id];
  return (
    <div className="am-picker" ref={ref} role="dialog" aria-label={`Write-ups for ${pick.id}`}
      style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: "hidden" }}>
      <div className="am-picker-head"><code>{pick.id}</code><b>{t?.n}</b></div>
      <p>Covered in {plural(pick.hits.length, "write-up")}:</p>
      <ul>
        {pick.hits.map(e => (
          <li key={e.link}>
            <a {...linkTo(e.link, navigateTo, hrefOf)}>
              <span>{e.category}</span>
              <b>{e.title}</b>
              <code>{e.ids.filter(x => x === pick.id || parentOf(x) === pick.id).join(" · ")}</code>
            </a>
          </li>
        ))}
      </ul>
      <a className="am-picker-mitre" href={mitreUrl(pick.id)} target="_blank" rel="noreferrer">{pick.id} on attack.mitre.org ↗</a>
    </div>
  );
}

function readPref(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function writePref(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

const GridGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
  </svg>
);

// The tracker opens in the same plain window as about-me.txt on the home desktop:
// a title bar, a one-line menu bar (here the matrix controls), the matrix, and a status bar.
export function AttackPage({ entries, navigateTo, hrefOf }) {
  const cov = useMemo(() => buildCoverage(entries), [entries]);
  const hitsOf = useMemo(() => writeupsById(cov), [cov]);
  const [layout, setLayout] = useState(() => readPref("am-layout", "flat")); // flat fits every covered tactic on one screen
  // the covered sub-techniques start open
  const coveredSubsOpen = () => new Set(cov.parents.filter(p => p.subs.length).map(p => p.id));
  const [open, setOpen] = useState(coveredSubsOpen);
  const [pick, setPick] = useState(null);
  const [max, setMax] = useState(false);
  const toggle = id => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const closePick = React.useCallback(() => setPick(null), []);
  useEffect(() => writePref("am-layout", layout), [layout]);

  // a covered technique opens its write-up; when several write-ups cover it, a menu lists them
  function onPick(id, el) {
    const hits = hitsOf[id];
    if (!hits?.length) return;
    if (hits.length === 1) { navigateTo(hits[0].link); return; }
    setPick(p => (p?.id === id ? null : { id, hits, el }));
  }

  // links like /attack#T1110 scroll to that technique and open it
  useEffect(() => {
    const jump = () => {
      const id = decodeURIComponent(window.location.hash.slice(1)).toUpperCase();
      if (!/^T\d{4}(\.\d{3})?$/.test(id) || !ATTACK.techniques[id]) return;
      if (id.includes(".")) setOpen(o => new Set(o).add(parentOf(id)));
      // wait for the window to finish opening out of its folder
      setTimeout(() => requestAnimationFrame(() => {
        const el = document.querySelector(`.am-matrix [data-id="${id}"]`);
        if (!el) return;
        el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
        el.classList.add("is-flash");
        setTimeout(() => el.classList.remove("is-flash"), 1800);
        if (hitsOf[id]?.length > 1) setPick({ id, hits: hitsOf[id], el });
      }), 650);
    };
    jump();
    window.addEventListener("hashchange", jump);
    return () => window.removeEventListener("hashchange", jump);
  }, [hitsOf]);

  const tactics = COLUMNS.filter(col => col.items.some(it => hitsOf[it.id])).length;
  const writeups = new Set(Object.values(hitsOf).flat().map(e => e.link)).size;

  return (
    <div className={`page-container am-dw-page${max ? " is-max" : ""}`}>
      <section className={`dw am-dw is-active${max ? " is-max" : ""}`} aria-label="ATT&CK tracker">
        <div className="dw-titlebar" onDoubleClick={e => { if (!e.target.closest("button")) setMax(m => !m); }}>
          <span className="dw-title"><span className="dt-app dt-app-matrix" aria-hidden="true"><GridGlyph /></span>attack-tracker.exe</span>
          <div className="dw-ctl">
            <button type="button" aria-label="Minimise (back to home)" onClick={() => navigateTo("/")}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5h8" /></svg>
            </button>
            <button type="button" className="dw-maxbtn" aria-label={max ? "Restore down" : "Maximise"} onClick={() => setMax(m => !m)}>
              {max
                ? <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2.5V1.5h5.5V7H7.5M1.5 3h5.5v5.5H1.5z" /></svg>
                : <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1.5" width="7" height="7" rx="0.8" /></svg>}
            </button>
            <button type="button" className="dw-close" aria-label="Close (back to home)" onClick={() => navigateTo("/")}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
            </button>
          </div>
        </div>

        <div className="dw-menubar am-menubar">
          <div className="am-seg" role="group" aria-label="Layout">
            <span>Layout</span>
            <button type="button" aria-pressed={layout === "flat"} onClick={() => setLayout("flat")}>Flat</button>
            <button type="button" aria-pressed={layout === "side"} onClick={() => setLayout("side")}>Side</button>
          </div>
          <i className="am-sep" aria-hidden="true" />
          <div className="am-seg" role="group" aria-label="Sub-techniques">
            <span>Sub-techniques</span>
            <button type="button" onClick={() => setOpen(coveredSubsOpen())}>Show all</button>
            <button type="button" onClick={() => setOpen(new Set())}>Hide all</button>
          </div>
          <div className="am-legend" aria-label="Shading shows how many write-ups cover a technique">
            <span>Write-ups:</span>
            <i className="heat-1" />1
            <i className="heat-2" />2
            <i className="heat-3" />3+
          </div>
        </div>

        <div className="dw-body">
          <div className="am-page">
            {cov.total === 0
              ? <p className="am-empty">No techniques mapped yet.</p>
              : <Matrix hitsOf={hitsOf} layout={layout} open={open} toggle={toggle} onPick={onPick} />}
          </div>
        </div>

        <div className="dw-statusbar">
          <span>Click a technique to open its write-up</span>
          <span>{plural(cov.total, "technique")}</span>
          <span>{plural(tactics, "tactic")}</span>
          <span>{plural(writeups, "write-up")}</span>
          <span>MITRE ATT&amp;CK</span>
        </div>
      </section>

      {pick && <div className="am-page am-pop"><Picker pick={pick} onClose={closePick} navigateTo={navigateTo} hrefOf={hrefOf} /></div>}
    </div>
  );
}
