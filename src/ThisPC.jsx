import React, { useEffect, useMemo, useRef, useState } from "react";
import "./thispc.css";

// Areas of practice shown as drives in a "This PC" window: each area is a drive
// with a capacity bar for how much work it holds. A click opens the area.

const TECH_RE = /\bT1\d{3}(?:\.\d{3})?\b/gi;
const LETTERS = "CDEFGHIJKLMNOPQRSTUVWXY";

const techCount = list => new Set(list.flatMap(e => (e.content.match(TECH_RE) || []).map(t => t.toUpperCase()))).size;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function ThisPC({ data, navigateTo, attack }) {
  const { areas, meta, entriesByCategory, browserPath, CategoryIcon } = data;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(true);
  const [seen, setSeen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // While This PC covers the screen, the site menu and side icons step aside
  useEffect(() => {
    const el = ref.current, root = document.documentElement;
    const wide = window.matchMedia("(min-width: 1024px) and (hover: hover)");
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => root.classList.toggle("pc-onscreen", wide.matches && e.intersectionRatio > 0.3), { threshold: [0, 0.3, 0.6, 1] });
    io.observe(el.closest(".win") || el);
    return () => { io.disconnect(); root.classList.remove("pc-onscreen"); };
  }, []);

  const drives = useMemo(() => {
    const max = Math.max(1, ...areas.map(s => (entriesByCategory[s] || []).length));
    const list = areas.map((slug, i) => {
      const entries = entriesByCategory[slug] || [];
      return {
        key: slug, letter: LETTERS[i], name: meta[slug].label, desc: meta[slug].desc, path: `/${slug}`,
        fill: entries.length / max,
        info: !entries.length ? "Empty"
          : [plural(entries.length, "write-up"), techCount(entries) && plural(techCount(entries), "technique")].filter(Boolean).join(" · "),
        icon: <CategoryIcon slug={slug} />,
      };
    });
    if (attack.count > 0) {
      list.push({
        key: "attack", letter: "Z", name: "MITRE ATT&CK Coverage", path: "/attack", special: true,
        desc: "Every technique mapped in these write-ups, tracked automatically as new ones are published.",
        fill: attack.total ? attack.mapped / attack.total : 0,
        info: `${attack.count} techniques · ${attack.mapped} of ${attack.total} write-ups mapped`,
        icon: <MatrixGlyph />,
      });
    }
    return list;
  }, [areas]);

  const q = query.trim().toLowerCase();
  const shown = q ? drives.filter(d => `${d.name} ${d.desc}`.toLowerCase().includes(q)) : drives;

  const linkProps = path => ({
    href: browserPath(path),
    onClick: e => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigateTo(path);
    },
  });

  return (
    <div className={`pc${seen ? " is-in" : ""}`} ref={ref}>
      <div className="pc-navbar">
        <span className="pc-nb" aria-hidden="true"><Arrow d="M12 5l-7 7 7 7M5 12h14" /></span>
        <span className="pc-nb" aria-hidden="true"><Arrow d="M12 5l7 7-7 7M19 12H5" /></span>
        <span className="pc-nb" aria-hidden="true"><Arrow d="M5 12l7-7 7 7M12 5v14" /></span>
        <div className="pc-address" aria-hidden="true">
          <PcGlyph /><Chev /><span>This PC</span><Chev /><b>Areas of Practice</b>
        </div>
        <label className="pc-search">
          <span className="pc-sr">Search areas of practice</span>
          <input type="search" placeholder="Search This PC" value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Escape") setQuery(""); }} />
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>
        </label>
      </div>

      <div className="pc-content">
        <button type="button" className="pc-group" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <Chev /> Devices and drives <span>({shown.length})</span>
        </button>
        {open && (
          <div className="pc-drives">
            {shown.map((d, i) => (
              <a key={d.key} className={`pc-drive${d.special ? " is-special" : ""}`} style={{ animationDelay: `${i * 55}ms` }} {...linkProps(d.path)}>
                <span className="pc-drive-ico" aria-hidden="true">
                  <DriveGlyph />
                  <span className="pc-emblem">{d.icon}</span>
                </span>
                <span className="pc-drive-main">
                  <span className="pc-drive-name">{d.name} ({d.letter}:)</span>
                  <span className="pc-bar" role="presentation"><i style={{ "--fill": d.fill }} /></span>
                  <span className="pc-drive-info">{d.info}</span>
                  <span className="pc-drive-desc">{d.desc}</span>
                </span>
              </a>
            ))}
            {shown.length === 0 && <p className="pc-empty">No drives match “{query}”.</p>}
          </div>
        )}
      </div>

      <div className="pc-status">
        <span>{plural(shown.length, "item")}</span>
        <span className="pc-status-hint">Click a drive to open it</span>
      </div>
    </div>
  );
}

function DriveGlyph() {
  return (
    <svg className="pc-drive-svg" viewBox="0 0 48 48">
      <defs>
        <linearGradient id="pcDriveBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F4F1F2" />
          <stop offset="1" stopColor="#C9C1C5" />
        </linearGradient>
      </defs>
      <rect x="4" y="15" width="40" height="22" rx="4" fill="url(#pcDriveBody)" stroke="rgba(40,20,28,.28)" />
      <rect x="4" y="30" width="40" height="7" rx="3" fill="rgba(40,20,28,.10)" />
      <circle cx="38.5" cy="33.5" r="1.6" fill="#3BB273" />
      <rect x="8" y="32.6" width="12" height="1.8" rx=".9" fill="rgba(40,20,28,.25)" />
    </svg>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" };
function Arrow({ d }) { return <svg viewBox="0 0 24 24" {...stroke}><path d={d} /></svg>; }
function Chev() { return <svg className="pc-chev" viewBox="0 0 24 24" {...stroke}><path d="M9 6l6 6-6 6" /></svg>; }
function PcGlyph() { return <svg viewBox="0 0 24 24" {...stroke}><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M9 20h6M12 16v4" /></svg>; }
function MatrixGlyph() { return <svg width="20" height="20" viewBox="0 0 24 24" {...stroke} strokeWidth="1.8"><rect x="4" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" /></svg>; }
