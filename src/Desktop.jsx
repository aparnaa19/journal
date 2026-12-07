import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./desktop.css";

// The home page's first screen as a small desktop: wallpaper, desktop icons,
// two app windows you can drag, focus, minimise, maximise and close, and a
// taskbar with a Start menu and clock. The content inside the windows is the
// same intro and skills chart as before.

const APPS = {
  about: { title: "about-me.txt", icon: "notepad" },
  radar: { title: "skills-radar.exe", icon: "radar" },
};
const TECH_RE = /\bT1\d{3}(?:\.\d{3})?\b/gi;
const WIDE = "(min-width: 1024px) and (hover: hover)";

export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(t);
  }, []);
  return now;
}

// desktops currently filling the screen (the home page has two)
const ONSCREEN = new Set();

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export default function Desktop({ data, about, radar, navigateTo, attackCount, projectsPath, userName, contacts = [], theme, onToggleTheme, extra = [], page = null, dock = "journal", backdrop = false }) {
  // page: another page's window (the write-ups explorer) shown on this desktop instead of the home apps
  // dock: the desktop icon the page window opens out of (the Write-ups folder, or the ATT&CK folder)
  // backdrop: just the wallpaper, icons and taskbar, fixed behind a page that scrolls as normal (the write-up notebook)
  const away = !!page || backdrop;
  // apps that open on top, one per scroll step (This PC, attack-coverage.exe)
  const extraKeys = extra.map(x => x.key);
  const apps = { ...APPS, ...Object.fromEntries(extra.map(x => [x.key, x])) };
  const { areas, meta, entriesByCategory, dates, CategoryIcon } = data;
  const wide = useWide();
  const now = useClock();
  const deskRef = useRef(null);
  const startRef = useRef(null);
  const startBtnRef = useRef(null);
  const searchRef = useRef(null);

  const [wins, setWins] = useState(() => ({
    about: { state: away ? "closed" : "open", max: false, dx: 0, dy: 0 },
    radar: { state: away ? "closed" : "open", max: false, dx: 0, dy: 0 },
    ...Object.fromEntries(extraKeys.map(k => [k, { state: wide ? "closed" : "open", max: false, dx: 0, dy: 0 }])),
  }));
  const [order, setOrder] = useState(() => [...extraKeys, "radar", "about"]); // last one is in front
  const [opens, setOpens] = useState({}); // bumps each time an app opens, so its content plays its intro again
  const [picked, setPicked] = useState(null);
  const [startOpen, setStartOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  // While the full-screen desktop is on screen, the contact icons live on its taskbar
  useEffect(() => {
    const el = deskRef.current, root = document.documentElement;
    if (!wide || !el || !("IntersectionObserver" in window)) return;
    const sync = () => root.classList.toggle("dt-onscreen", ONSCREEN.size > 0);
    // decide right away from where the desktop sits, so the side icons never flash in while the observer warms up
    const r = el.getBoundingClientRect();
    const seen = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)) / Math.max(1, r.height);
    if (away || seen > 0.35) { ONSCREEN.add(el); sync(); }
    if (backdrop) return () => { ONSCREEN.delete(el); requestAnimationFrame(sync); }; // always on screen
    const io = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio > 0.35) ONSCREEN.add(el); else ONSCREEN.delete(el);
      sync();
    }, { threshold: [0, 0.35, 0.6, 1] });
    io.observe(el);
    // on leaving, wait a frame: the next page's desktop may be about to take over
    return () => { io.disconnect(); ONSCREEN.delete(el); requestAnimationFrame(sync); };
  }, [wide]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  function copyContact(c) {
    navigator.clipboard?.writeText(c.value).catch(() => {});
    clearTimeout(toastTimer.current);
    setToast({ ...c, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }

  // Mac-style: windows rise out of their desktop icon and shrink back into it.
  // geo holds how far each window's centre is from its icon.
  const winRefs = { about: useRef(null), radar: useRef(null), pc: useRef(null), attack: useRef(null), page: useRef(null) };
  const tbRefs = { about: useRef(null), radar: useRef(null), journal: useRef(null), attack: useRef(null) };
  // apps opened by scrolling rise out of the taskbar: This PC from Start, ATT&CK from its widget
  const widgetRef = useRef(null);
  // apps pinned to the taskbar (pin: true) rise out of their own taskbar icon
  const pinRefs = useRef({});
  const xWinRefs = useRef({});
  const winEl = k => winRefs[k]?.current || xWinRefs.current[k];
  const dockRefs = { pc: startBtnRef, about: startBtnRef, radar: startBtnRef, attack: widgetRef, page: tbRefs[dock] || tbRefs.journal }; // the explorer comes out of its folder
  const [geo, setGeo] = useState({});
  // the window animations play for everyone, even when the computer asks for less motion (owner's choice)
  const calm = () => !wide;
  const [boot, setBoot] = useState(() => (calm() || away ? {} : { about: true, radar: true }));
  useLayoutEffect(() => {
    const measure = () => {
      const desk = deskRef.current?.getBoundingClientRect();
      if (!desk) return;
      const next = {};
      for (const k of ["about", "radar", ...extraKeys, ...(page ? ["page"] : [])]) {
        const w = winEl(k), t = (dockRefs[k] || tbRefs[k])?.current || pinRefs.current[k];
        if (!w || !t) continue;
        // aim for the icon tile itself, not the whole button with its label
        const r = (t.querySelector(".dt-app") || t).getBoundingClientRect();
        const ww = w.offsetWidth, wh = w.offsetHeight;
        // centred apps are pulled back by half their size (CSS translate), so their centre is their offset
        const centred = extraKeys.includes(k) && !w.classList.contains("is-max");
        const left = centred ? w.offsetLeft - ww / 2 : w.offsetLeft;
        const top = centred ? w.offsetTop - wh / 2 : w.offsetTop;
        const ix = r.left + r.width / 2 - desk.left, iy = r.top + r.height / 2 - desk.top;
        next[k] = {
          x: Math.round(ix - (left + ww / 2)),
          y: Math.round(iy - (top + wh / 2)),
          sx: +(r.width / ww).toFixed(4),
          sy: +(r.height / wh).toFixed(4),
          fx: Math.round(clamp(((ix - left) / ww) * 100, 8, 92)), // where along the bottom edge the funnel points
          l: Math.round(left), t: Math.round(top), // the window's resting corner, for its desktop note
        };
      }
      setGeo(next);
    };
    measure();
    window.addEventListener("resize", measure);
    // the explorer changes size when it's maximised
    const ro = page && winRefs.page.current && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(winRefs.page.current);
    return () => { window.removeEventListener("resize", measure); ro?.disconnect(); };
  }, [wide, wins]);

  // The explorer window opens out of its folder icon, and minimise or close sends it back in before going home
  const [pg, setPg] = useState(page ? "docked" : "open");
  useEffect(() => {
    if (!page) return;
    let t, t0 = Date.now();
    const start = () => {
      if (document.documentElement.hasAttribute("data-vt") && Date.now() - t0 < 1500) { t = setTimeout(start, 60); return; }
      t = setTimeout(() => setPg("open"), 140);
    };
    start();
    return () => clearTimeout(t);
  }, []);
  const closeTimer = useRef(0);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const onPageClick = e => {
    const b = e.target.closest?.(".xp-winctl button, .am-dw .dw-ctl button");
    if (!b || !/^(Minimise|Close)/.test(b.getAttribute("aria-label") || "")) return;
    e.preventDefault();
    e.stopPropagation();
    setPg("hidden");
    closeTimer.current = setTimeout(() => navigateTo("/"), 560);
  };
  useEffect(() => {
    if (!boot.about && !boot.radar) return;
    // after a page change, wait for the page cross-fade to finish first
    let t1, t2, t0 = Date.now();
    const start = () => {
      if (document.documentElement.hasAttribute("data-vt") && Date.now() - t0 < 1500) { t1 = setTimeout(start, 60); return; }
      t1 = setTimeout(() => setBoot(b => ({ ...b, about: false })), 260);
      t2 = setTimeout(() => setBoot(b => ({ ...b, radar: false })), 500);
    };
    start();
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const front = [...order].reverse().find(k => wins[k].state === "open") || null;
  // while an app opened by scrolling is up, everything behind the front window softly blurs
  const focusMode = wide && extraKeys.some(k => wins[k].state === "open");
  const patch = (k, p) => setWins(w => ({ ...w, [k]: { ...w[k], ...p } }));
  const focus = k => setOrder(o => (o[o.length - 1] === k ? o : [...o.filter(x => x !== k), k]));
  const openWin = k => {
    if (extraKeys.includes(k) && wins[k].state !== "open") setOpens(o => ({ ...o, [k]: (o[k] || 0) + 1 }));
    patch(k, { state: "open" });
    focus(k);
  };

  // On a computer the desktop stays pinned while the page scrolls, and each step of
  // scrolling opens the next app on top, like launching apps; scrolling back closes them.
  const stepRef = useRef(-1);
  useEffect(() => {
    if (!extraKeys.length) return;
    if (!wide) {
      setWins(w => ({ ...w, ...Object.fromEntries(extraKeys.map(k => [k, { ...w[k], state: "open", max: false, dx: 0, dy: 0 }])) }));
      return;
    }
    const stage = deskRef.current?.closest(".dt-stage");
    if (!stage) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const p = -stage.getBoundingClientRect().top / window.innerHeight;
      const step = clamp(Math.floor(p + 0.4), 0, extraKeys.length);
      const prev = stepRef.current;
      if (step === prev) return;
      stepRef.current = step;
      setWins(w => {
        const n = { ...w };
        extraKeys.forEach((k, i) => {
          const want = i < step;
          if (want && (prev < 0 || i >= prev)) n[k] = { ...n[k], state: "open" };
          if (!want && n[k].state !== "closed") n[k] = { ...n[k], state: "closed", max: false, dx: 0, dy: 0 };
        });
        return n;
      });
      extraKeys.forEach((k, i) => {
        if (i < step && (prev < 0 || i >= prev)) { setOpens(o => ({ ...o, [k]: (o[k] || 0) + 1 })); focus(k); }
      });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(apply); };
    apply();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", on); window.removeEventListener("resize", on); stepRef.current = -1; };
  }, [wide]);

  // While the desktop is pinned, one scroll gesture (or Page Down / arrow / Space) moves exactly
  // one app: it glides to that step and ignores the rest of the flick until the app has opened,
  // so a fast scroll can't skip past This PC. Past the last app the page scrolls on as normal.
  useEffect(() => {
    if (!wide || !extraKeys.length) return;
    const stage = deskRef.current?.closest(".dt-stage");
    if (!stage) return;
    const n = extraKeys.length;
    let lockUntil = 0, quietUntil = 0;
    const vh = () => window.innerHeight;
    const stageTop = () => stage.getBoundingClientRect().top + window.scrollY;
    const step = (dir, e) => {
      const t = stageTop(), pos = (window.scrollY - t) / vh(); // 0 = first screen, 1 = This PC, ...
      if (pos < -0.01 || pos >= n + 1) return; // desktop not on screen: normal scrolling
      const now = performance.now();
      // the rest of a flick (and any pause shorter than this) is swallowed after each step
      if (now < lockUntil || now < quietUntil) { quietUntil = now + 400; e.preventDefault(); return; }
      const next = dir > 0 ? Math.floor(pos + 0.02) + 1 : Math.ceil(pos - 0.02) - 1;
      if (next < 0 || next > n) return; // off the top of the page, or on to the graph below
      e.preventDefault();
      window.scrollTo({ top: t + next * vh(), behavior: "smooth" });
      lockUntil = now + 900;
      quietUntil = now + 400;
    };
    const onWheel = e => { if (e.ctrlKey || Math.abs(e.deltaY) < 2) return; step(e.deltaY > 0 ? 1 : -1, e); };
    const onKey = e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (["PageDown", "ArrowDown"].includes(e.key) || (e.key === " " && !e.shiftKey)) step(1, e);
      else if (["PageUp", "ArrowUp"].includes(e.key) || (e.key === " " && e.shiftKey)) step(-1, e);
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("wheel", onWheel); window.removeEventListener("keydown", onKey); };
  }, [wide]);

  // "Browse Work" asks for This PC: scroll to its step (computer) or open it in the stack (phone)
  useEffect(() => {
    const on = e => {
      const k = e.detail, i = extraKeys.indexOf(k);
      if (i < 0) { if (APPS[k]) openWin(k); return; }
      const stage = deskRef.current?.closest(".dt-stage");
      if (wide && stage) {
        if (stepRef.current > i) openWin(k);
        else window.scrollTo({ top: window.scrollY + stage.getBoundingClientRect().top + (i + 1) * window.innerHeight, behavior: "smooth" });
        return;
      }
      openWin(k);
      setTimeout(() => winEl(k)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    };
    window.addEventListener("desktop:open", on);
    return () => window.removeEventListener("desktop:open", on);
  });

  // Start menu closes on Escape or a click elsewhere
  useEffect(() => {
    if (!startOpen) return;
    const down = e => {
      if (!startRef.current?.contains(e.target) && !startBtnRef.current?.contains(e.target)) setStartOpen(false);
    };
    const key = e => { if (e.key === "Escape") setStartOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [startOpen]);
  useEffect(() => { if (!startOpen) setQuery(""); }, [startOpen]);

  // Windows move by their title bar, kept inside the desktop
  function startDrag(k, e) {
    if (!wide || wins[k].max || e.button !== 0 || e.target.closest("button")) return;
    focus(k);
    const win = e.currentTarget.closest(".dw");
    const desk = deskRef.current.getBoundingClientRect();
    const r = win.getBoundingClientRect();
    const { dx, dy } = wins[k];
    const sx = e.clientX, sy = e.clientY;
    const lim = {
      x0: dx - (r.left - desk.left) - r.width * 0.6, x1: dx + (desk.right - r.right) + r.width * 0.6,
      y0: dy - (r.top - desk.top), y1: dy + (desk.bottom - 48 - 34 - r.top),
    };
    const move = ev => patch(k, { dx: clamp(dx + ev.clientX - sx, lim.x0, lim.x1), dy: clamp(dy + ev.clientY - sy, lim.y0, lim.y1) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.documentElement.classList.remove("dw-dragging");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    document.documentElement.classList.add("dw-dragging");
    e.preventDefault();
  }

  // ── Data for the Start menu ──
  const all = useMemo(() => areas.flatMap(s => entriesByCategory[s] || []), [areas, entriesByCategory]);
  const dateOf = e => dates[e.source] || new Date().toISOString().slice(0, 10);
  const recent = useMemo(() => [...all].sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.title.localeCompare(b.title)).slice(0, 4), [all]);
  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return all.filter(e => {
      const hay = [e.displayTitle, e.title, ...e.tools, ...e.skills, ...(e.content.match(TECH_RE) || []), meta[e.categorySlug]?.label]
        .filter(Boolean).join(" ").toLowerCase();
      return words.every(w => hay.includes(w));
    }).slice(0, 6);
  }, [query, all]);
  const go = path => { setStartOpen(false); navigateTo(path); };

  // ── Desktop icons and taskbar apps ──
  const icons = [
    // away from home, one Home folder takes the place of about-me.txt and skills-radar.exe
    away && { key: "home", label: "Home", kind: "folder-home", run: () => navigateTo("/") },
    { key: "journal", label: "Write-ups", kind: "folder", run: () => navigateTo("/write-ups") },
    { key: "attack", label: "ATT&CK", kind: "folder-attack", run: () => navigateTo("/attack") },
    // about-me.txt and skills-radar.exe have no desktop icons (owner's choice): they open by themselves on
    // the home page, come out of and go back into Start, and are pinned in the Start menu
    projectsPath && { key: "projects", label: "Projects", kind: "code", run: () => navigateTo(projectsPath) },
  ].filter(Boolean);

  const touchLike = () => window.matchMedia("(hover: none)").matches;
  const iconProps = icon => ({
    type: "button",
    className: `dt-icon${picked === icon.key ? " is-picked" : ""}`,
    onClick: e => {
      if (e.detail === 0 || touchLike()) icon.run();
      else setPicked(icon.key);
    },
    onDoubleClick: () => { setPicked(null); icon.run(); },
  });

  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = now.toLocaleDateString();

  return (
    <div className={`dt${page ? " is-page" : ""}${backdrop ? " is-backdrop" : ""}`} ref={deskRef} onPointerDown={e => { if (e.target === e.currentTarget || e.target.closest(".dt-wall")) setPicked(null); }}>
      <Wallpaper />

      <div className="dt-icons" role="group" aria-label="Desktop">
        {icons.map(icon => (
          <button key={icon.key} ref={tbRefs[icon.key]} {...iconProps(icon)} aria-label={`Open ${icon.label}`}>
            <AppIcon kind={icon.kind} size="big" CategoryIcon={CategoryIcon} />
            <span>{icon.label}</span>
          </button>
        ))}
      </div>

      {page && (() => {
        const g = geo.page || { x: 0, y: 420, sx: 0.06, sy: 0.04, fx: 50 };
        return (
          <div ref={winRefs.page} className={`dt-page${pg === "docked" ? " is-docked" : pg === "hidden" ? " is-hidden" : ""}`} onClickCapture={onPageClick}
            style={{ "--gx": `${g.x}px`, "--gy": `${g.y}px`, "--gsx": g.sx, "--gsy": g.sy, "--gf": `${g.fx}%` }}>
            {page}
          </div>
        );
      })()}

      {!away && ["about", "radar", ...extraKeys].map(k => {
        const w = wins[k];
        const hidden = w.state !== "open";
        const g = geo[k] || { x: 0, y: 420, sx: 0.06, sy: 0.04, fx: 50 };
        return (
          <section
            key={k}
            ref={winRefs[k] || (el => { xWinRefs.current[k] = el; })}
            className={`dw dw-${k}${extraKeys.includes(k) ? " dw-x" : ""}${hidden ? " is-hidden" : ""}${boot[k] ? " is-docked" : ""}${w.max ? " is-max" : ""}${front === k ? " is-active" : ""}${focusMode && !hidden && front !== k ? " is-behind" : ""}`}
            style={{ zIndex: order.indexOf(k) + 2, "--dx": `${w.dx}px`, "--dy": `${w.dy}px`, "--gx": `${g.x}px`, "--gy": `${g.y}px`, "--gsx": g.sx, "--gsy": g.sy, "--gf": `${g.fx}%` }}
            aria-label={apps[k].title}
            aria-hidden={hidden || undefined}
            inert={hidden ? true : undefined}
            onPointerDown={() => focus(k)}
          >
            <div className="dw-titlebar" onPointerDown={e => startDrag(k, e)} onDoubleClick={e => { if (wide && !e.target.closest("button")) patch(k, { max: !w.max }); }}>
              <span className="dw-title"><AppIcon kind={apps[k].icon} />{apps[k].title}</span>
              <div className="dw-ctl">
                <button type="button" aria-label={`Minimise ${apps[k].title}`} onClick={() => patch(k, { state: "min" })}>
                  <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5h8" /></svg>
                </button>
                <button type="button" className="dw-maxbtn" aria-label={w.max ? "Restore down" : "Maximise"} onClick={() => patch(k, { max: !w.max })}>
                  {w.max
                    ? <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2.5V1.5h5.5V7H7.5M1.5 3h5.5v5.5H1.5z" /></svg>
                    : <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1.5" width="7" height="7" rx="0.8" /></svg>}
                </button>
                <button type="button" className="dw-close" aria-label={`Close ${apps[k].title}`} onClick={() => patch(k, { state: "closed", max: false, dx: 0, dy: 0 })}>
                  <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
                </button>
              </div>
            </div>
            {k === "about" && (
              <div className="dw-menubar" aria-hidden="true"><span>File</span><span>Edit</span><span>View</span></div>
            )}
            <div className="dw-body">{k === "about" ? about : k === "radar" ? radar : React.cloneElement(typeof apps[k].content === "function" ? apps[k].content(w.state === "open") : apps[k].content, { key: opens[k] || 0 })}</div>
            {k === "about" && (
              <div className="dw-statusbar" aria-hidden="true">
                <span>Ln 1, Col 1</span><span>100%</span><span>Windows (CRLF)</span><span>UTF-8</span>
              </div>
            )}
          </section>
        );
      })}

      {/* handwritten notes on the desktop, just above an app while it's the one in front */}
      {wide && extra.filter(x => x.note).map(x => {
        const k = x.key, w = wins[k], g = geo[k];
        if (!g || w.state !== "open" || w.max || front !== k) return null;
        return (
          <span key={`${k}-${opens[k] || 0}`} className="dt-note" aria-hidden="true"
            style={{ left: g.l + 34, top: g.t, "--dx": `${w.dx}px`, "--dy": `${w.dy}px`, "--arrow-at": `${150 + [...x.note].length * 8 + 30}ms` }}>
            <Handwrite text={x.note} delay={150} speed={8} />
            <svg viewBox="0 0 60 50" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9 C 30 3, 47 14, 51 43" />
              <path d="M44 35 L51.5 44.5 L57.5 34" />
            </svg>
          </span>
        );
      })}

      {startOpen && (
        <div className="dt-start" ref={startRef} role="dialog" aria-label="Start">
          <label className="dt-sm-search">
            <SearchGlyph />
            <span className="dt-sr">Search write-ups</span>
            <input ref={searchRef} autoFocus type="search" placeholder="Search write-ups, tools and techniques"
              value={query} onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && results[0]) go(results[0].link); }} />
          </label>
          {query ? (
            <div className="dt-sm-section">
              <div className="dt-sm-head"><span>Best matches</span></div>
              {results.length === 0 && <p className="dt-sm-empty">No write-ups match “{query}”.</p>}
              <div className="dt-sm-list">
                {results.map(e => (
                  <button key={e.link} type="button" onClick={() => go(e.link)}>
                    <AppIcon kind="doc" />
                    <span><b>{e.displayTitle || e.title}</b><small>{meta[e.categorySlug]?.label}</small></span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="dt-sm-section">
                <div className="dt-sm-head">
                  <span>Pinned</span>
                  <button type="button" onClick={() => go("/write-ups")}>All write-ups <span aria-hidden="true">›</span></button>
                </div>
                <div className="dt-sm-pinned">
                  {areas.map(slug => (
                    <button key={slug} type="button" onClick={() => go(`/${slug}`)}>
                      <span className="dt-pin"><CategoryIcon slug={slug} /></span>
                      <span>{meta[slug].label}</span>
                    </button>
                  ))}
                  <button type="button" onClick={() => go("/attack")}>
                    <span className="dt-pin is-matrix"><MatrixGlyph /></span>
                    <span>ATT&amp;CK Tracker</span>
                  </button>
                  {!away && ["about", "radar"].map(k => (
                    <button key={k} type="button" onClick={() => { setStartOpen(false); openWin(k); }}>
                      <span className="dt-pin is-app"><AppIcon kind={k === "about" ? "notepad" : "radar"} /></span>
                      <span>{k === "about" ? "about-me.txt" : "skills-radar.exe"}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="dt-sm-section">
                <div className="dt-sm-head"><span>Recommended</span></div>
                <div className="dt-sm-list is-two">
                  {recent.map(e => (
                    <button key={e.link} type="button" onClick={() => go(e.link)}>
                      <AppIcon kind="doc" />
                      <span><b>{e.displayTitle || e.title}</b><small>{meta[e.categorySlug]?.label}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="dt-sm-foot">
            <span className="dt-user"><span className="dt-avatar" aria-hidden="true">{userName.charAt(0)}</span>{userName}</span>
            <button type="button" className="dt-power" aria-label="Close Start" onClick={() => setStartOpen(false)}><PowerGlyph /></button>
          </div>
        </div>
      )}

      {toast && (
        <div className="dt-toast" key={toast.at} role="status">
          <span className={`dt-ct-tile is-${toast.kind}`}>{toast.icon}</span>
          <span className="dt-toast-text">
            <b>{toast.label} copied to clipboard</b>
            <span>{toast.value}</span>
          </span>
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
            <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
          </button>
        </div>
      )}

      <div className="dt-taskbar">
        <div className="dt-tb-left">
          {attackCount > 0 && (
            <button type="button" ref={widgetRef} className="dt-widget" onClick={() => navigateTo("/attack")} aria-label={`${attackCount} ATT&CK techniques mapped. Open the tracker`}>
              <ShieldGlyph />
              <span><b>{attackCount} techniques</b><small>ATT&amp;CK coverage</small></span>
            </button>
          )}
        </div>
        <div className="dt-tb-center">
          <button type="button" ref={startBtnRef} className={`dt-tb dt-startbtn${startOpen ? " is-on" : ""}`} aria-label="Start" aria-expanded={startOpen}
            onClick={() => setStartOpen(o => !o)}>
            <AppIcon kind="start" />
          </button>
          <button type="button" className="dt-searchpill" onClick={() => setStartOpen(true)}>
            <SearchGlyph /><span>Search</span>
          </button>
          {extra.filter(x => x.pin).map(x => (
            <button key={x.key} type="button" ref={el => { pinRefs.current[x.key] = el; }}
              className={`dt-tb dt-pin-app${wins[x.key]?.state === "open" ? " is-on" : ""}`} title={x.title} aria-label={`Open ${x.title}`}
              onClick={() => (wins[x.key]?.state === "open" ? focus(x.key) : window.dispatchEvent(new CustomEvent("desktop:open", { detail: x.key })))}>
              <AppIcon kind={x.icon} />
            </button>
          ))}
          {contacts.length > 0 && (
            <div className="dt-contacts" role="group" aria-label="Contact me">
              {!away && <span className="dt-callout" aria-hidden="true" style={{ "--arrow-at": `${1100 + 10 * 75 + 120}ms` }}>
                <Handwrite text="contact me" delay={1100} speed={75} />
                <svg viewBox="0 0 120 64" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 20 C 40 6, 92 4, 104 50" />
                  <path d="M96 42 L104.5 52 L111 40" />
                </svg>
              </span>}
              {contacts.map(c => c.type === "link" ? (
                <a key={c.label} className={`dt-tb dt-contact is-${c.kind}`} href={c.href} target="_blank" rel="noopener noreferrer" title={c.label} aria-label={`${c.label} (opens in a new tab)`}>
                  <span className="dt-ct-tile">{c.icon}</span>
                </a>
              ) : (
                <button key={c.label} type="button" className={`dt-tb dt-contact is-${c.kind}`} title={`Copy ${c.label.toLowerCase()}`} aria-label={`Copy ${c.label.toLowerCase()}: ${c.value}`} onClick={() => copyContact(c)}>
                  <span className="dt-ct-tile">{c.icon}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="dt-tb-right">
          {onToggleTheme && (
            <button type="button" className="dt-tb dt-themebtn" onClick={onToggleTheme} aria-pressed={theme === "dark"}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}>
              {theme === "dark" ? <SunGlyph /> : <MoonGlyph />}
            </button>
          )}
          <span className="dt-tray" aria-hidden="true"><WifiGlyph /><VolumeGlyph /><BatteryGlyph /></span>
          <time className="dt-clock" dateTime={now.toISOString()}><span>{time}</span><span>{day}</span></time>
        </div>
      </div>
    </div>
  );
}

// ── Handwriting: letters appear one after another as a pencil moves along the line ──

function Handwrite({ text, delay = 0, speed = 40 }) {
  const chars = [...text];
  return (
    <span className="hw" style={{ "--step": `${speed}ms` }}>
      {chars.map((ch, i) => (
        // each letter carries the pencil while it is being written
        <span key={i} className="hw-ch" style={{ "--d": `${delay + i * speed}ms` }}><span className="hw-ink">{ch}</span></span>
      ))}
    </span>
  );
}

// ── Wallpaper (drawn for this site) ──

export function Wallpaper() {
  return (
    <svg className="dt-wall" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="dtw-base" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="dtw-b0" />
          <stop offset="0.55" className="dtw-b1" />
          <stop offset="1" className="dtw-b2" />
        </linearGradient>
        <linearGradient id="dtw-r1" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="dtw-r1a" />
          <stop offset="1" className="dtw-r1b" />
        </linearGradient>
        <linearGradient id="dtw-r2" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" className="dtw-r2a" />
          <stop offset="1" className="dtw-r2b" />
        </linearGradient>
        <radialGradient id="dtw-glow" cx="0.68" cy="0.52" r="0.5">
          <stop offset="0" className="dtw-g0" />
          <stop offset="1" className="dtw-g1" />
        </radialGradient>
        <filter id="dtw-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="14" /></filter>
      </defs>
      <rect width="1600" height="900" fill="url(#dtw-base)" />
      <rect width="1600" height="900" fill="url(#dtw-glow)" />
      <g filter="url(#dtw-soft)">
        <path d="M-100 640 C 260 470, 520 760, 860 560 S 1380 300, 1720 420 L 1720 1000 L -100 1000 Z" fill="url(#dtw-r1)" opacity="0.85" />
        <path d="M-100 760 C 300 600, 640 860, 1000 700 S 1460 520, 1720 600 L 1720 1000 L -100 1000 Z" fill="url(#dtw-r2)" opacity="0.9" />
        <path d="M600 -60 C 760 160, 1040 120, 1180 320 S 1360 620, 1700 560 L 1700 -60 Z" fill="url(#dtw-r1)" opacity="0.35" />
      </g>
      <path className="dtw-line" d="M-100 610 C 260 450, 520 740, 860 540 S 1380 280, 1720 400" fill="none" />
      <path className="dtw-line" d="M-100 735 C 300 575, 640 835, 1000 675 S 1460 495, 1720 575" fill="none" />
    </svg>
  );
}

// ── Icons (drawn for this site) ──

function AppIcon({ kind, size = "small", CategoryIcon }) {
  const big = size === "big";
  if (kind === "folder" || kind === "folder-attack" || kind === "folder-home") {
    return (
      <span className={`dt-app dt-app-folder${big ? " is-big" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 32 32">
          <path fill="#DDA033" d="M3 8.5A2.5 2.5 0 015.5 6h6.4c.7 0 1.4.3 1.9.8L16 9h10.5A2.5 2.5 0 0129 11.5V24a2.5 2.5 0 01-2.5 2.5h-21A2.5 2.5 0 013 24z" />
          <path fill="#F5C452" d="M3 13a2.5 2.5 0 012.5-2.5h21A2.5 2.5 0 0129 13v11a2.5 2.5 0 01-2.5 2.5h-21A2.5 2.5 0 013 24z" />
          {kind === "folder-home" && (
            <g>
              <rect x="17" y="16" width="12" height="12" rx="3" fill="#0F6CBD" stroke="#fff" strokeWidth="1.2" />
              <path d="M19.6 22.2L23 19.2l3.4 3v3.6h-2.3v-2.3h-2.2v2.3h-2.3z" fill="#fff" />
            </g>
          )}
          {kind === "folder-attack" && (
            <g>
              <rect x="17" y="16" width="12" height="12" rx="3" fill="#C07A1C" stroke="#fff" strokeWidth="1.2" />
              <g fill="#fff">
                <rect x="19.4" y="18.4" width="3" height="3" rx=".6" /><rect x="23.6" y="18.4" width="3" height="3" rx=".6" />
                <rect x="19.4" y="22.6" width="3" height="3" rx=".6" /><rect x="23.6" y="22.6" width="3" height="3" rx=".6" />
              </g>
            </g>
          )}
        </svg>
      </span>
    );
  }
  if (kind === "doc") {
    return (
      <span className="dt-app dt-app-doc" aria-hidden="true">
        <svg viewBox="0 0 32 32">
          <path fill="#fff" stroke="rgba(40,20,28,.3)" d="M8.5 3H19l7 7v17.5a1.5 1.5 0 01-1.5 1.5h-16A1.5 1.5 0 017 27.5v-23A1.5 1.5 0 018.5 3z" />
          <path fill="#ECE5E1" stroke="rgba(40,20,28,.3)" d="M19 3v5.5A1.5 1.5 0 0020.5 10H26" />
          <rect x="10" y="9" width="6" height="3" rx="1" fill="#9B2C50" />
          <rect x="10" y="15" width="12" height="1.6" rx=".8" fill="rgba(40,20,28,.22)" />
          <rect x="10" y="19" width="12" height="1.6" rx=".8" fill="rgba(40,20,28,.22)" />
          <rect x="10" y="23" width="8" height="1.6" rx=".8" fill="rgba(40,20,28,.22)" />
        </svg>
      </span>
    );
  }
  const glyph = {
    notepad: <><path d="M7 4.5h10a2 2 0 012 2v13a2 2 0 01-2 2H7a2 2 0 01-2-2v-13a2 2 0 012-2z" fill="#fff" stroke="none" /><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4.5" stroke="#3E6CD0" /></>,
    radar: <><path d="M12 4l7 5-2.7 8.5H7.7L5 9z" /><path d="M12 8.5l3.3 2.4-1.3 4H10l-1.3-4z" /></>,
    matrix: <><rect x="5" y="5" width="5.5" height="5.5" rx="1" /><rect x="13.5" y="5" width="5.5" height="5.5" rx="1" /><rect x="5" y="13.5" width="5.5" height="5.5" rx="1" /><rect x="13.5" y="13.5" width="5.5" height="5.5" rx="1" /></>,
    code: <><path d="M9 8l-4 4 4 4M15 8l4 4-4 4" /></>,
    pc: <><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M9.5 19.5h5M12 16v3.5" /></>,
    graph: <><circle cx="12" cy="12" r="2.4" /><circle cx="5.5" cy="7" r="1.6" /><circle cx="18.5" cy="6.5" r="1.6" /><circle cx="17.5" cy="18" r="1.6" /><circle cx="6.5" cy="17.5" r="1.6" /><path d="M7 8l3.2 2.6M17.1 7.6l-3.4 2.8M16.3 16.8l-2.6-3.1M7.9 16.4l2.4-2.7" /></>,
    start: null,
  }[kind];
  if (kind === "start") {
    return (
      <span className="dt-app dt-app-start" aria-hidden="true">
        <svg viewBox="0 0 24 24"><text x="12" y="17" textAnchor="middle">A</text></svg>
      </span>
    );
  }
  return (
    <span className={`dt-app dt-app-${kind}${big ? " is-big" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{glyph}</svg>
    </span>
  );
}

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };
function SearchGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" aria-hidden="true" {...line}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>; }
function PowerGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M12 3v8M6.6 6.6a7.5 7.5 0 1010.8 0" /></svg>; }
function ShieldGlyph() { return <svg className="dt-glyph dt-shield" viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M12 21s7.5-3.6 7.5-9.4V5.5L12 3 4.5 5.5v6.1C4.5 17.4 12 21 12 21z" /><path d="M9 12l2 2 4-4" /></svg>; }
function MatrixGlyph() { return <svg viewBox="0 0 24 24" aria-hidden="true" {...line}><rect x="4" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" /></svg>; }
function MoonGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" aria-hidden="true" {...line}><path d="M19.5 14.5A7.5 7.5 0 019.5 4.5a7.5 7.5 0 1010 10z" /></svg>; }
function SunGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" aria-hidden="true" {...line}><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></svg>; }
function WifiGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" {...line}><path d="M3 9.5a13 13 0 0118 0M6 13a8.5 8.5 0 0112 0M9 16.5a4 4 0 016 0" /><circle cx="12" cy="19.5" r=".6" /></svg>; }
function VolumeGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" {...line}><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" /><path d="M15.5 9.5a3.5 3.5 0 010 5M18 7a7 7 0 010 10" /></svg>; }
function BatteryGlyph() { return <svg className="dt-glyph" viewBox="0 0 24 24" {...line}><rect x="3" y="7.5" width="16" height="9" rx="2" /><path d="M21 10.5v3" /><rect x="5.5" y="10" width="9" height="4" rx=".8" fill="currentColor" stroke="none" /></svg>; }
