import React, { useEffect, useMemo, useRef, useState } from "react";
import "./explorer.css";

// Write-ups browsed like a desktop file window: folders are the areas and their
// subfolders, files are the write-ups. Click selects and previews, double-click
// (or Enter, or a tap on phones) opens. Every folder keeps its own address.

const TECH_RE = /\bT1\d{3}(?:\.\d{3})?\b/gi;

const TYPE_COLORS = {
  "Investigation": "#9B2C50",
  "Detection": "#6D5BD0",
  "Lab": "#1E9C93",
  "Sigma rule": "#3C9A52",
  "CVE analysis": "#C98213",
  "Simulation": "#D9612E",
};

function fileType(e) {
  const t = e.displayTitle || e.title;
  if (e.type === "SIGMA") return "Sigma rule";
  if (/\bCVE-/i.test(t)) return "CVE analysis";
  if (/simulation/i.test(t)) return "Simulation";
  if (/detection/i.test(t)) return "Detection";
  if (/set ?up|setting up|home lab|\blab\b/i.test(t)) return "Lab";
  return "Investigation";
}

function techniquesOf(entries) {
  return [...new Set(entries.flatMap(e => (e.content.match(TECH_RE) || []).map(t => t.toUpperCase())))].sort();
}

function topTools(entries, n = 5) {
  const counts = {};
  entries.forEach(e => e.tools.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t);
}


const isTouchLike = () => window.matchMedia("(hover: none), (max-width: 760px)").matches;

function readPref(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function writePref(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

export default function Explorer({ data, categorySlug, group, from, morph, navigateTo, openEntry }) {
  const { areas, meta, groupMeta, groupLabel, entriesByCategory, dates, summaryOf, browserPath, CategoryIcon } = data;
  const cat = categorySlug || "";
  const grp = group || "";

  const [sel, setSel] = useState(from || null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const [view, setView] = useState(() => readPref("xp-view", "details"));
  const [preview, setPreview] = useState(() => readPref("xp-preview", "on") === "on");
  const [wide, setWide] = useState(false);
  const [menu, setMenu] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set(cat ? [cat] : []));
  const listRef = useRef(null);
  const menuRef = useRef(null);
  const addressRef = useRef(null);

  useEffect(() => {
    const a = addressRef.current;
    if (a) a.scrollLeft = a.scrollWidth;
  }, [cat, grp]);

  // New folder: fresh selection (the write-up you came back from stays selected)
  useEffect(() => {
    setSel(from || null);
    setQuery("");
    setMenu(false);
    if (cat) setExpanded(s => (s.has(cat) ? s : new Set(s).add(cat)));
    if (from) {
      const row = listRef.current?.querySelector(`[data-key="${from}"]`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    }
  }, [cat, grp, from]);

  useEffect(() => writePref("xp-view", view), [view]);
  useEffect(() => writePref("xp-preview", preview ? "on" : "off"), [preview]);

  useEffect(() => {
    if (!menu) return;
    const close = e => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    const esc = e => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [menu]);

  const dateOf = e => dates[e.source] || new Date().toISOString().slice(0, 10);
  const latest = list => list.map(dateOf).sort().pop() || "";

  function groupsOf(slug) {
    const order = meta[slug]?.groups || [];
    const rank = g => (order.includes(g) ? order.indexOf(g) : order.length);
    return [...new Set((entriesByCategory[slug] || []).map(e => e.group).filter(Boolean))]
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }

  const here = grp ? groupLabel(grp) : cat ? meta[cat].label : "Journal";
  const parentPath = grp ? `/${cat}` : cat ? "/write-ups" : null;
  const crumbs = [
    { name: "Journal", path: "/write-ups" },
    cat && { name: meta[cat].label, path: `/${cat}` },
    grp && { name: groupLabel(grp), path: `/${cat}/${grp}` },
  ].filter(Boolean);

  // Everything inside the current folder, at any depth
  const scope = useMemo(() => {
    if (!cat) return areas.flatMap(s => entriesByCategory[s] || []);
    const all = entriesByCategory[cat] || [];
    return grp ? all.filter(e => e.group === grp) : all;
  }, [cat, grp]);

  const fileItem = e => ({
    kind: "file", key: e.slug, name: e.displayTitle || e.title, path: e.link, entry: e,
    date: dateOf(e), type: fileType(e), mins: e.readTime || 0,
    where: [meta[e.categorySlug]?.label, e.group && groupLabel(e.group)].filter(Boolean).join(" › "),
  });

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const words = q.split(/\s+/);
      return scope.filter(e => {
        const hay = [e.displayTitle, e.title, ...e.tools, ...e.skills, ...techniquesOf([e]), e.group, meta[e.categorySlug]?.label]
          .filter(Boolean).join(" ").toLowerCase();
        return words.every(w => hay.includes(w));
      }).map(fileItem);
    }
    let folders = [];
    let files = [];
    if (!cat) {
      folders = areas.map(slug => {
        const list = entriesByCategory[slug] || [];
        return { kind: "folder", key: slug, area: slug, name: meta[slug].label, path: `/${slug}`, list, desc: meta[slug].desc, date: latest(list) };
      });
    } else if (!grp) {
      folders = groupsOf(cat).map(g => {
        const list = scope.filter(e => e.group === g);
        return { kind: "folder", key: g, name: groupLabel(g), path: `/${cat}/${g}`, list, desc: groupMeta[g]?.desc, date: latest(list) };
      });
      files = scope.filter(e => !e.group).map(fileItem);
    } else {
      files = scope.map(fileItem);
    }
    files.sort((a, b) => a.name.localeCompare(b.name));
    if (sort.key) {
      const val = {
        name: i => i.name.toLowerCase(),
        date: i => i.date,
        type: i => (i.kind === "folder" ? "" : i.type),
        size: i => (i.kind === "folder" ? i.list.length : i.mins),
      }[sort.key];
      const cmp = (a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir;
      folders = [...folders].sort(cmp);
      files.sort(cmp);
    }
    return [...folders, ...files];
  }, [cat, grp, query, sort]);

  const selected = items.find(i => i.key === sel) || null;

  // ── Actions ──
  function go(path) { navigateTo(path); }

  function linkTo(path) {
    return {
      href: browserPath(path),
      onClick: e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(path);
      },
    };
  }

  function activate(item, el) {
    if (item.kind === "folder") { go(item.path); return; }
    document.querySelectorAll(".xp-name, .case-row h3").forEach(h => { h.style.viewTransitionName = ""; });
    const name = el?.querySelector(".xp-name");
    if (name && document.startViewTransition) name.style.viewTransitionName = "entry-title";
    openEntry(item.entry);
  }

  function itemProps(item, extraClass = "") {
    return {
      href: browserPath(item.path),
      "data-key": item.key,
      className: `xp-item${extraClass}${sel === item.key ? " is-sel" : ""}`,
      "aria-current": sel === item.key ? "true" : undefined,
      onClick: e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        // Keyboard Enter (detail 0) and taps open straight away; a mouse click selects
        if (e.detail === 0 || isTouchLike()) activate(item, e.currentTarget);
        else setSel(item.key);
      },
      onDoubleClick: e => { e.preventDefault(); activate(item, e.currentTarget); },
      onFocus: () => setSel(item.key),
    };
  }

  function onListKey(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (e.altKey && e.key === "ArrowUp" && parentPath) { e.preventDefault(); go(parentPath); return; }
    if (!step && e.key !== "Home" && e.key !== "End") return;
    const rows = [...listRef.current.querySelectorAll(".xp-item")];
    if (!rows.length) return;
    const i = rows.indexOf(document.activeElement);
    const n = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + step));
    rows[n].focus();
    e.preventDefault();
  }

  function sortBy(key) {
    setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));
  }

  // ── Pieces ──
  const icon = (item, big = false) =>
    item.kind === "folder"
      ? <FolderIcon emblem={item.area ? <CategoryIcon slug={item.area} /> : null} big={big} />
      : <DocIcon color={TYPE_COLORS[item.type]} big={big} />;

  const vtName = item => (item.kind === "file" && item.key === morph ? { viewTransitionName: "entry-title" } : undefined);

  // no dates anywhere on the site (owner's choice): write-ups are done one day and pushed another
  const columns = [
    ["name", "Name"],
    ["type", "Type"],
    ["size", "Read time"],
  ];

  const details = (
    <div className="xp-details" role="presentation">
      <div className="xp-head" role="presentation">
        {columns.map(([key, label]) => (
          <button key={key} type="button" className={`xp-h-${key}`} onClick={() => sortBy(key)}
            aria-label={`Sort by ${label}`} aria-pressed={sort.key === key}>
            {label}
            {sort.key === key && <Caret up={sort.dir === 1} />}
          </button>
        ))}
      </div>
      <div className="xp-rows" ref={listRef} onKeyDown={onListKey}>
        {items.map(item => (
          <a key={item.key} {...itemProps(item)}>
            <span className="xp-col-name">
              <span className="xp-ico">{icon(item)}</span>
              <span className="xp-name" style={vtName(item)} title={item.name}>{item.name}</span>
              {query && item.where && <span className="xp-where">{item.where}</span>}
            </span>
            <span className="xp-col-type">{item.kind === "folder" ? "File folder" : item.type}</span>
            <span className="xp-col-size">{item.kind === "folder" ? "" : `${item.mins} min`}</span>
            <span className="xp-col-mobile">
              {item.kind === "folder"
                ? `${item.list.length} ${item.list.length === 1 ? "write-up" : "write-ups"}`
                : `${item.type} · ${item.mins} min read`}
            </span>
          </a>
        ))}
        {items.length === 0 && <p className="xp-empty">{query ? "No items match your search." : "This folder is empty."}</p>}
      </div>
    </div>
  );

  const tiles = (
    <div className="xp-tiles" ref={listRef} onKeyDown={onListKey}>
      {items.map(item => (
        <a key={item.key} {...itemProps(item, " xp-tile")}>
          <span className="xp-ico">{icon(item, true)}</span>
          <span className="xp-name" style={vtName(item)}>{item.name}</span>
          <span className="xp-tile-meta">
            {item.kind === "folder"
              ? `${item.list.length} ${item.list.length === 1 ? "write-up" : "write-ups"}`
              : `${item.type} · ${item.mins} min`}
          </span>
        </a>
      ))}
      {items.length === 0 && <p className="xp-empty">{query ? "No items match your search." : "This folder is empty."}</p>}
    </div>
  );

  function Techs({ list }) {
    if (!list.length) return null;
    return (
      <div className="xp-techs" aria-label="ATT&CK techniques">
        {list.map(t => <a key={t} title="See it on the ATT&CK coverage tracker" {...linkTo(`/attack#${t}`)}>{t}</a>)}
      </div>
    );
  }

  function FolderSummary({ name, desc, list, area, openPath }) {
    const techs = techniquesOf(list);
    const tools = topTools(list);
    const mins = list.reduce((n, e) => n + (e.readTime || 0), 0);
    return (
      <div className="xp-pv">
        <span className="xp-pv-ico"><FolderIcon emblem={area ? <CategoryIcon slug={area} /> : null} big /></span>
        <h2>{name}</h2>
        {desc && <p className="xp-pv-desc">{desc}</p>}
        <dl className="xp-pv-props">
          <div><dt>Write-ups</dt><dd>{list.length}</dd></div>
          <div><dt>ATT&amp;CK techniques</dt><dd>{techs.length}</dd></div>
          <div><dt>Reading time</dt><dd>{mins} min</dd></div>
        </dl>
        {tools.length > 0 && (
          <div className="xp-pv-block">
            <span className="xp-pv-label">Main tools</span>
            <div className="xp-chips">{tools.map(t => <span key={t}>{t}</span>)}</div>
          </div>
        )}
        {techs.length > 0 && (
          <div className="xp-pv-block">
            <span className="xp-pv-label">MITRE ATT&amp;CK</span>
            <Techs list={techs} />
          </div>
        )}
        {openPath && <a className="xp-open" {...linkTo(openPath)}>Open folder</a>}
      </div>
    );
  }

  function FilePreview({ item }) {
    const e = item.entry;
    const techs = techniquesOf([e]);
    return (
      <div className="xp-pv">
        <span className="xp-pv-ico"><DocIcon color={TYPE_COLORS[item.type]} big /></span>
        <h2>{item.name}</h2>
        <p className="xp-pv-meta">{item.type} · {item.mins} min read</p>
        <p className="xp-pv-desc">{summaryOf(e)}</p>
        {e.tools.length > 0 && (
          <div className="xp-pv-block">
            <span className="xp-pv-label">Tools</span>
            <div className="xp-chips">{e.tools.slice(0, 8).map(t => <span key={t}>{t}</span>)}</div>
          </div>
        )}
        {techs.length > 0 && (
          <div className="xp-pv-block">
            <span className="xp-pv-label">MITRE ATT&amp;CK</span>
            <Techs list={techs} />
          </div>
        )}
        <a className="xp-open" href={browserPath(item.path)}
          onClick={ev => {
            if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
            ev.preventDefault();
            activate(item, listRef.current?.querySelector(`[data-key="${item.key}"]`));
          }}>
          Open write-up
        </a>
      </div>
    );
  }

  const previewPane = selected
    ? selected.kind === "file"
      ? <FilePreview item={selected} />
      : <FolderSummary name={selected.name} desc={selected.desc} list={selected.list} area={selected.area} openPath={selected.path} />
    : <FolderSummary name={here} desc={grp ? groupMeta[grp]?.desc : cat ? meta[cat].desc : "Every write-up, grouped by area of practice."} list={scope} area={grp ? null : cat || null} />;

  return (
    <div className={`page-container xp-page${wide ? " is-wide" : ""}`}>
      <section className={`xp${wide ? " is-wide" : ""}`} aria-label={`${here} folder`}>
        <div className="xp-titlebar">
          <div className="xp-tab">
            <span className="xp-tab-ico" aria-hidden="true"><FolderIcon /></span>
            <span className="xp-tab-name">{here}</span>
          </div>
          <div className="xp-winctl">
            <button type="button" aria-label="Minimise (back to home)" onClick={() => go("/")}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5h8" /></svg>
            </button>
            <button type="button" aria-label={wide ? "Restore window size" : "Maximise window"} onClick={() => setWide(w => !w)}>
              {wide
                ? <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1h6v6M1 3h6v6H1z" /></svg>
                : <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="1" width="8" height="8" rx="1" /></svg>}
            </button>
            <button type="button" className="xp-close" aria-label="Close (back to home)" onClick={() => go("/")}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
            </button>
          </div>
        </div>

        <div className="xp-navbar">
          <button type="button" className="xp-nb" aria-label="Back" onClick={() => window.history.back()}><Arrow dir="left" /></button>
          <button type="button" className="xp-nb" aria-label="Forward" onClick={() => window.history.forward()}><Arrow dir="right" /></button>
          <button type="button" className="xp-nb" aria-label="Up one folder" disabled={!parentPath} onClick={() => parentPath && go(parentPath)}><Arrow dir="up" /></button>
          <nav className="xp-address" aria-label="Folder path" ref={addressRef}>
            <span className="xp-pc" aria-hidden="true"><PcIcon /></span>
            {crumbs.map((c, i) => (
              <React.Fragment key={c.path}>
                <Chevron />
                <a {...linkTo(c.path)} aria-current={i === crumbs.length - 1 ? "page" : undefined}>{c.name}</a>
              </React.Fragment>
            ))}
          </nav>
          <label className="xp-search">
            <span className="sr-only">Search {here}</span>
            <input type="search" placeholder={`Search ${here}`} value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === "Escape") setQuery(""); }} />
            <SearchIcon />
          </label>
        </div>

        <div className="xp-cmdbar">
          <div className="xp-menuwrap" ref={menuRef}>
            <button type="button" className="xp-cmd" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(m => !m)}>
              <SortIcon /> Sort <Caret />
            </button>
            {menu && (
              <div className="xp-menu" role="menu">
                {columns.map(([key, label]) => (
                  <button key={key} type="button" role="menuitemradio" aria-checked={sort.key === key}
                    onClick={() => { setSort(s => ({ key, dir: s.key === key ? s.dir : 1 })); setMenu(false); }}>
                    <span className="xp-check">{sort.key === key ? "•" : ""}</span>{label}
                  </button>
                ))}
                <hr />
                {[[1, "Ascending"], [-1, "Descending"]].map(([dir, label]) => (
                  <button key={dir} type="button" role="menuitemradio" aria-checked={sort.dir === dir}
                    onClick={() => { setSort(s => ({ key: s.key || "name", dir })); setMenu(false); }}>
                    <span className="xp-check">{sort.dir === dir ? "•" : ""}</span>{label}
                  </button>
                ))}
                <hr />
                <button type="button" role="menuitem" onClick={() => { setSort({ key: null, dir: 1 }); setMenu(false); }}>
                  <span className="xp-check" />Original order
                </button>
              </div>
            )}
          </div>
          <span className="xp-hint">Click to preview · double-click to open</span>
          <button type="button" className={`xp-cmd xp-pv-toggle${preview ? " is-on" : ""}`} aria-pressed={preview} onClick={() => setPreview(p => !p)}>
            <PaneIcon /> Preview
          </button>
        </div>

        <div className={`xp-body${preview ? " has-preview" : ""}`}>
          <nav className="xp-navpane" aria-label="Folders">
            <a className="xp-nav-item" {...linkTo("/")}><HomeIcon /> Home</a>
            <a className="xp-nav-item" {...linkTo("/attack")}><GridIcon /> ATT&amp;CK tracker</a>
            <hr />
            <a className={`xp-nav-item${!cat ? " is-here" : ""}`} {...linkTo("/write-ups")}><PcIcon /> Journal</a>
            <ul className="xp-tree">
              {areas.map(slug => {
                const groups = groupsOf(slug);
                const open = expanded.has(slug);
                return (
                  <li key={slug}>
                    <div className={`xp-tree-row${cat === slug && !grp ? " is-here" : ""}`}>
                      {groups.length > 0
                        ? (
                          <button type="button" className={`xp-twisty${open ? " is-open" : ""}`} aria-expanded={open}
                            aria-label={`${open ? "Collapse" : "Expand"} ${meta[slug].label}`}
                            onClick={() => setExpanded(s => { const n = new Set(s); n.has(slug) ? n.delete(slug) : n.add(slug); return n; })}>
                            <Chevron />
                          </button>
                        )
                        : <span className="xp-twisty" aria-hidden="true" />}
                      <a {...linkTo(`/${slug}`)}><FolderIcon /> <span>{meta[slug].label}</span></a>
                    </div>
                    {open && groups.length > 0 && (
                      <ul>
                        {groups.map(g => (
                          <li key={g}>
                            <div className={`xp-tree-row is-sub${cat === slug && grp === g ? " is-here" : ""}`}>
                              <span className="xp-twisty" aria-hidden="true" />
                              <a {...linkTo(`/${slug}/${g}`)}><FolderIcon /> <span>{groupLabel(g)}</span></a>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="xp-main">{view === "tiles" ? tiles : details}</div>

          {preview && <aside className="xp-preview" aria-label="Preview">{previewPane}</aside>}
        </div>

        <div className="xp-status">
          <span>{items.length} {items.length === 1 ? "item" : "items"}</span>
          {selected && <span>1 item selected</span>}
          <span className="xp-status-views">
            <button type="button" aria-label="Details view" aria-pressed={view === "details"} onClick={() => setView("details")}><DetailsIcon /></button>
            <button type="button" aria-label="Tiles view" aria-pressed={view === "tiles"} onClick={() => setView("tiles")}><TilesIcon /></button>
          </span>
        </div>
      </section>
    </div>
  );
}

// ── Icons (drawn for this site) ──

function FolderIcon({ emblem = null, big = false }) {
  return (
    <span className={`xp-folder${big ? " is-big" : ""}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path className="xp-folder-back" d="M3 8.5A2.5 2.5 0 015.5 6h6.4c.7 0 1.4.3 1.9.8L16 9h10.5A2.5 2.5 0 0129 11.5V24a2.5 2.5 0 01-2.5 2.5h-21A2.5 2.5 0 013 24z" />
        <path className="xp-folder-front" d="M3 13a2.5 2.5 0 012.5-2.5h21A2.5 2.5 0 0129 13v11a2.5 2.5 0 01-2.5 2.5h-21A2.5 2.5 0 013 24z" />
      </svg>
      {emblem && <span className="xp-emblem" aria-hidden="true">{emblem}</span>}
    </span>
  );
}

function DocIcon({ color = "#9B2C50", big = false }) {
  return (
    <span className={`xp-doc${big ? " is-big" : ""}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path className="xp-doc-page" d="M8.5 3H19l7 7v17.5a1.5 1.5 0 01-1.5 1.5h-16A1.5 1.5 0 017 27.5v-23A1.5 1.5 0 018.5 3z" />
        <path className="xp-doc-fold" d="M19 3v5.5A1.5 1.5 0 0020.5 10H26" />
        <rect x="10" y="9" width="6" height="3" rx="1" fill={color} />
        <rect className="xp-doc-line" x="10" y="15" width="12" height="1.6" rx=".8" />
        <rect className="xp-doc-line" x="10" y="19" width="12" height="1.6" rx=".8" />
        <rect className="xp-doc-line" x="10" y="23" width="8" height="1.6" rx=".8" />
      </svg>
    </span>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };

function Arrow({ dir }) {
  const d = { left: "M12 5l-7 7 7 7M5 12h14", right: "M12 5l7 7-7 7M19 12H5", up: "M5 12l7-7 7 7M12 5v14" }[dir];
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...stroke}><path d={d} /></svg>;
}
function Chevron() {
  return <svg className="xp-chev" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...stroke}><path d="M9 6l6 6-6 6" /></svg>;
}
function Caret({ up = false }) {
  return <svg className="xp-caret" viewBox="0 0 10 6" width="8" height="5" aria-hidden="true" {...stroke}><path d={up ? "M1 5l4-4 4 4" : "M1 1l4 4 4-4"} /></svg>;
}
function PcIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...stroke}><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M9 20h6M12 16v4" /></svg>;
}
function HomeIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...stroke}><path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 01-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 014 19.5z" /></svg>;
}
function GridIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...stroke}><rect x="4" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" /></svg>;
}
function SearchIcon() {
  return <svg className="xp-search-ico" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...stroke}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>;
}
function SortIcon() {
  return <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...stroke}><path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5" /></svg>;
}
function PaneIcon() {
  return <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...stroke}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14 4v16" /></svg>;
}
function DetailsIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" {...stroke}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
}
function TilesIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" {...stroke}><rect x="4" y="4" width="7" height="7" rx="1.2" /><rect x="13" y="4" width="7" height="7" rx="1.2" /><rect x="4" y="13" width="7" height="7" rx="1.2" /><rect x="13" y="13" width="7" height="7" rx="1.2" /></svg>;
}
