import React, { useEffect, useMemo, useRef, useState } from "react";
import VAULT from "./graphify/portfolio-vault.json";
import { liveVault, nameTechniques } from "./graphify/liveVault.js";
import "./globe-graph.css";

// The Knowledge Brain: the same graph Obsidian shows for the portfolio's Graphify vault, in its own
// section below the original knowledge graph (which is not changed).
//   - The data (src/graphify/portfolio-vault.json) is made from the vault by .graphify/export_site.py:
//     one dot per note, named by its file name, one line per [[link]], colours from the vault's
//     colour groups (one per Graphify cluster), and the vault's own graph settings as the defaults.
//   - Graphify built the vault from the write-ups only (content/), so every dot is something real
//     from a write-up: the write-up itself, or a tool, ATT&CK technique, event ID or finding in it.
//   - It is drawn like Obsidian's graph view: flat dots on #1e1e1e, thin grey lines, bigger dots for
//     notes with more links, names that fade in with zoom, hover lights a note and its neighbours,
//     dots can be dragged, and a ⚙ panel with Obsidian's Display and Forces sliders and Animate.
// Obsidian's renderer is part of the closed Obsidian app, so this is a copy drawn with force-graph.

const OB = {
  bg: "#1e1e1e",
  text: "#dadada",
  note: "#b3b3b3",   // plain notes (here: Graphify's cluster index notes)
  accent: "#8a5cf5", // Obsidian's default accent, for the hovered note and its lines
};
const S = VAULT.settings || {};
const DEFAULTS = {
  textFade: S.textFadeMultiplier ?? 0,
  nodeSize: S.nodeSizeMultiplier ?? 1,
  lineSize: S.lineSizeMultiplier ?? 1,
  center: S.centerStrength ?? 0.52,
  repel: S.repelStrength ?? 10,
  linkForce: S.linkStrength ?? 1,
  linkDistance: S.linkDistance ?? 250,
};
const FONT = 'Inter, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

// active: when the graph sits in a desktop window (the home page's scroll-step apps), it loads the first
// time the window opens and pauses whenever the window is closed. Left out, it loads on scrolling near.
export default function GlobeGraph({ entries = [], navigateTo, active }) {
  const wrapRef = useRef(null);
  const mountRef = useRef(null);
  const apiRef = useRef(null);
  const [search, setSearch] = useState("");
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState(false);
  const [open, setOpen] = useState({ display: true, forces: true });
  const [cfg, setCfg] = useState(DEFAULTS);
  // the snapshot, brought up to date with the write-ups on the site (new ones added, removed ones taken out)
  const sources = entries.map(e => e.source).join("|");
  const graph = useMemo(() => liveVault(VAULT, entries), [sources]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRef = useRef(active);
  activeRef.current = active;

  // Load the graph library only when its window opens, or when the section is close to the screen
  useEffect(() => {
    if (active !== undefined) { if (active) setNear(true); return; }
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [active]);
  // a closed window's graph stops drawing and moving; it picks up again when the window opens
  useEffect(() => {
    if (active === undefined || !ready) return;
    if (active) apiRef.current?.resume(); else apiRef.current?.pause();
  }, [active, ready]);

  useEffect(() => {
    if (!near) return;
    let fg, ro, io, cancelled = false;
    const cleanups = [];
    (async () => {
      const [{ default: ForceGraph }, attack] = await Promise.all([
        import("force-graph"),
        graph.nodes.some(n => n.tech) ? import("./attack/enterprise.json") : null,
      ]);
      if (cancelled) return;
      const wrap = wrapRef.current, mount = mountRef.current;

      // write-up notes open their page: match the note's source file to the entry's file
      const pageOf = {};
      entries.forEach(e => { if (e.source) pageOf[e.source.replace(/^content\//, "")] = e.link; });
      if (attack) nameTechniques(graph.nodes, (attack.default || attack).techniques);
      const nodes = graph.nodes.map((v, id) => ({
        id, name: v.n, writeup: !!v.w, link: v.w ? pageOf[v.w] : null,
        fill: v.g >= 0 ? VAULT.groups[v.g].color : OB.note, a: 1,
      }));
      const links = graph.links.map(([source, target]) => ({ source, target }));
      const nbr = nodes.map(() => new Set());
      links.forEach(l => { nbr[l.source].add(l.target); nbr[l.target].add(l.source); });
      // Obsidian: a note's dot grows with its number of links
      nodes.forEach(n => { n.deg = nbr[n.id].size; n.base = 3.4 + Math.sqrt(n.deg) * 1.9; });

      let s = { ...DEFAULTS };
      const labelOrder = [...nodes].sort((a, b) => b.deg - a.deg);
      let hover = null, pinned = null, fitK = 1;
      const focus = () => pinned || hover;
      // ff eases the whole hover fade in and out (dots and lines together), and lastF keeps the
      // note that was lit so its lines can fade back out instead of snapping
      let ff = 0, lastF = null;
      // every fade and glide is timed in milliseconds, not frames, so it feels the same on a 60 Hz
      // laptop and a 144 Hz monitor: ease(ms) is how far to move this frame for that time constant
      let fadeStep = 0.14;
      const ease = (ms, dt) => 1 - Math.exp(-dt / ms);
      let lastDraw = performance.now();
      const lit = n => { const f = focus(); return !f || n.id === f.id || nbr[f.id].has(n.id); };
      const endId = e => (typeof e === "object" ? e.id : e);
      const linkLit = l => { const f = focus(); return f && (endId(l.source) === f.id || endId(l.target) === f.id); };
      const touch = window.matchMedia("(hover: none)").matches;
      const rOf = n => n.base * s.nodeSize;

      // Obsidian's first-open look: every note starts bunched in the middle and blooms outward
      const seed = () => nodes.forEach(n => {
        const r = Math.sqrt(Math.random()) * 30, t = Math.random() * Math.PI * 2;
        n.x = Math.cos(t) * r; n.y = Math.sin(t) * r; n.vx = n.vy = 0; n.fx = n.fy = undefined;
      });
      seed();

      mount.innerHTML = ""; // never two graphs on top of each other
      fg = ForceGraph()(mount)
        .width(wrap.clientWidth)
        .height(wrap.clientHeight)
        .backgroundColor(OB.bg)
        .graphData({ nodes, links })
        .autoPauseRedraw(false) // keep drawing so hover fades are smooth
        // the wheel is handled below (smooth, eased zoom), so d3's own stepped wheel zoom is off;
        // dragging the background still pans
        .enableZoomInteraction(e => !touch && e.type !== "wheel")
        .enablePanInteraction(!touch)
        .enableNodeDrag(!touch)
        .nodeLabel(null)
        .nodeCanvasObjectMode(() => "replace")
        .nodeCanvasObject((n, ctx) => {
          n.a += ((lit(n) ? 1 : 0.15) - n.a) * fadeStep; // Obsidian's soft fade on hover
          const f = focus();
          ctx.globalAlpha = n.a;
          ctx.beginPath();
          ctx.arc(n.x, n.y, rOf(n), 0, Math.PI * 2);
          ctx.fillStyle = f && f.id === n.id ? OB.accent : n.fill;
          ctx.fill();
          ctx.globalAlpha = 1;
        })
        .onRenderFramePost((ctx, k) => {
          // Obsidian's names: small grey text under every dot, sized with the graph, fading in with
          // zoom; "Text fade threshold" moves the point where they appear (negative = earlier)
          const f = focus();
          const t = Math.min(1, Math.max(0, (Math.log2(k / fitK) - s.textFade) / 1.2));
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          if (f && labelOrder[0] !== f) { labelOrder.splice(labelOrder.indexOf(f), 1); labelOrder.unshift(f); }
          for (const n of labelOrder) {
            const isF = f && f.id === n.id;
            const show = isF ? 1 : f ? (lit(n) ? Math.max(t, 0.85) : t * 0.12) : t;
            if (show < 0.03) continue;
            // sized in graph units, so names grow as you zoom in, and read at about 9px on the full view
            const size = isF ? Math.max(9.5 / fitK, 13 / k) : 8.6 / fitK;
            ctx.font = `${isF ? 600 : 400} ${size}px ${FONT}`;
            ctx.globalAlpha = show * (isF ? 1 : 0.85) * Math.min(1, n.a + 0.15);
            ctx.fillStyle = OB.text;
            ctx.fillText(n.name, n.x, n.y + rOf(n) + 2 / fitK);
          }
          ctx.globalAlpha = 1;
        })
        // the hover and click area: much bigger than the dot (up to ~13px round it on screen), but never
        // past halfway to the nearest other dot, so the closest dot always wins. Without this the
        // small dots were only ~5px targets and the mouse slid past most of them.
        .nodePointerAreaPaint((n, color, ctx, k) => {
          let nn = Infinity;
          for (const m of nodes) {
            if (m === n) continue;
            const d = Math.hypot(m.x - n.x, m.y - n.y);
            if (d < nn) nn = d;
          }
          const r = Math.max(rOf(n) + 1 / k, Math.min(13 / k, nn / 2));
          ctx.fillStyle = color;
          ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        })
        // lines are drawn here in one pass (one path for all of them, one for the lit ones), not one
        // by one: with ~1,000 lines this is most of the drawing time
        .linkVisibility(false)
        .onRenderFramePre((ctx, k) => {
          const now = performance.now();
          fadeStep = ease(110, Math.min(64, now - lastDraw));
          lastDraw = now;
          const f = focus();
          if (f) lastF = f;
          ff += ((f ? 1 : 0) - ff) * fadeStep;
          const g = ff > 0.003 ? lastF : null;
          // each line's ends are looked up among the dots being drawn right now (by id), so a line can
          // never point at a stale copy of a dot and drift away from it
          const drawn = fg.graphData().nodes;
          for (const l of links) { l.a = drawn[endId(l.source)]; l.b = drawn[endId(l.target)]; }
          const isLit = l => g && (l.a.id === g.id || l.b.id === g.id);
          ctx.lineWidth = (0.7 * s.lineSize) / k;
          ctx.strokeStyle = `rgba(110,110,110,${0.42 - 0.34 * ff})`;
          ctx.beginPath();
          for (const l of links) {
            if (!l.a || !l.b || isLit(l)) continue;
            ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y);
          }
          ctx.stroke();
          if (g) {
            ctx.globalAlpha = ff;
            ctx.lineWidth = (1.3 * s.lineSize) / k;
            ctx.strokeStyle = OB.accent;
            ctx.beginPath();
            for (const l of links) if (l.a && l.b && isLit(l)) { ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); }
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        })
        .d3AlphaDecay(0.014)
        .d3VelocityDecay(0.35)
        .warmupTicks(import.meta.env.DEV && new URLSearchParams(location.search).get("warm") ? Number(new URLSearchParams(location.search).get("warm")) : 0)
        .cooldownTicks(Infinity)
        .cooldownTime(20000)
        // hover and click go to the dot nearest the cursor (within ~14px of its edge), worked out
        // here rather than from force-graph's hit map, so there are no dead gaps between dots
        .onNodeClick((n, e) => clickAt(e, n))
        .onBackgroundClick(e => clickAt(e, null));

      const nearestAt = (clientX, clientY) => {
        const r = mount.getBoundingClientRect();
        const g = fg.screen2GraphCoords(clientX - r.left, clientY - r.top), k = fg.zoom();
        let best = null, bd = Infinity;
        for (const n of nodes) {
          const d = Math.hypot(n.x - g.x, n.y - g.y) - rOf(n);
          if (d < bd) { bd = d; best = n; }
        }
        return bd <= 14 / k ? best : null;
      };
      const clickAt = (e, hit) => {
        const n = (e && nearestAt(e.clientX, e.clientY)) || hit;
        if (!n) { pinned = null; return; }
        if (n.writeup && n.link && navigateTo) { navigateTo(n.link); return; }
        pinned = pinned === n ? null : n;
      };
      const onMove = e => {
        if (touch || e.buttons) return; // leave dragging and panning alone
        const n = nearestAt(e.clientX, e.clientY);
        if (n !== hover) { hover = n; mount.style.cursor = n ? "pointer" : "grab"; }
      };
      const onLeave = () => { hover = null; };
      mount.addEventListener("pointermove", onMove);
      mount.addEventListener("pointerleave", onLeave);
      cleanups.push(() => { mount.removeEventListener("pointermove", onMove); mount.removeEventListener("pointerleave", onLeave); });

      if (import.meta.env.DEV) { window.__fg = fg; window.__hovered = () => hover && hover.name; window.__pinned = () => pinned && pinned.name; } // dev only: lets the headless checks measure drawing cost

      // forces, driven by the Forces sliders (same names and ranges as Obsidian's): every note pushes
      // the others away, a pull draws them to the middle, and links act as springs
      fg.d3Force("center", null);
      fg.d3Force("pull", alpha => {
        const k = 0.06 * s.center * alpha;
        for (const n of nodes) { n.vx -= n.x * k; n.vy -= n.y * k; }
      });
      const applyForces = () => {
        fg.d3Force("charge").strength(-s.repel * 6).distanceMax(400).theta(0.9);
        fg.d3Force("link").distance(s.linkDistance).strength(s.linkForce * 0.25);
      };
      applyForces();

      // The camera. Two eased motions run every frame, so nothing ever jumps:
      //  - framing: while the graph blooms (or after Fit / Animate), the view glides to keep the whole
      //    graph in frame, until you take over by zooming, panning or dragging
      //  - zoom: the wheel, a pinch and the + / - buttons set a target zoom, and the view eases
      //    toward it, keeping the point under the cursor still
      // Like an embedded map, a plain wheel scrolls the page; Ctrl + wheel (or a pinch) zooms, and
      // the plain wheel zooms in full screen.
      const W = () => wrap.clientWidth, H = () => wrap.clientHeight;
      fg.centerAt(0, 0).zoom(Math.min(W(), H()) / 260);
      fitK = fg.zoom();
      let framing = true, frameUntil = Infinity, targetK = null, anchor = null, raf = 0, lastStep = performance.now();
      const clampK = z => Math.min(14, Math.max(0.08, z));
      const takeOver = () => { framing = false; };
      const zoomTo = (z, ax, ay) => { takeOver(); targetK = clampK(z); anchor = { x: ax ?? W() / 2, y: ay ?? H() / 2 }; };
      const frameAll = ms => { targetK = null; framing = true; frameUntil = performance.now() + ms; };
      const step = () => {
        raf = requestAnimationFrame(step);
        const now = performance.now(), dt = Math.min(64, now - lastStep);
        lastStep = now;
        if (activeRef.current === false) return; // its window is closed
        if (framing) {
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (const n of nodes) { if (n.x < x0) x0 = n.x; if (n.x > x1) x1 = n.x; if (n.y < y0) y0 = n.y; if (n.y > y1) y1 = n.y; }
          if (!Number.isFinite(x0)) return;
          const want = clampK(Math.min((W() - 72) / Math.max(40, x1 - x0), (H() - 72) / Math.max(40, y1 - y0)));
          const c = fg.centerAt(), k0 = fg.zoom();
          fg.zoom(k0 + (want - k0) * ease(220, dt));
          const m = ease(180, dt);
          fg.centerAt(c.x + ((x0 + x1) / 2 - c.x) * m, c.y + ((y0 + y1) / 2 - c.y) * m);
          fitK = fg.zoom();
          if (performance.now() > frameUntil) framing = false;
        } else if (targetK != null) {
          const k0 = fg.zoom();
          if (Math.abs(targetK - k0) / targetK < 0.003) { targetK = null; return; }
          const before = fg.screen2GraphCoords(anchor.x, anchor.y);
          fg.zoom(k0 + (targetK - k0) * ease(75, dt));
          const after = fg.screen2GraphCoords(anchor.x, anchor.y), c = fg.centerAt();
          fg.centerAt(c.x + before.x - after.x, c.y + before.y - after.y);
        }
      };
      raf = requestAnimationFrame(step);
      // the bloom has settled a few seconds after the forces stop; let the framing ease out then
      fg.onEngineStop(() => { if (framing && frameUntil === Infinity) frameUntil = performance.now() + 1200; });
      const onWheel = e => {
        if (touch || !(e.ctrlKey || e.metaKey || document.fullscreenElement)) return; // let the page scroll
        e.preventDefault(); e.stopPropagation();
        const r = mount.getBoundingClientRect();
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        // a pinch sends small steps with Ctrl held; a mouse wheel sends big ones
        const rate = e.ctrlKey && Math.abs(dy) < 40 ? 0.012 : 0.0022;
        zoomTo((targetK ?? fg.zoom()) * Math.exp(-dy * rate), e.clientX - r.left, e.clientY - r.top);
      };
      mount.addEventListener("wheel", onWheel, { passive: false, capture: true });
      mount.addEventListener("pointerdown", takeOver);
      cleanups.push(() => { cancelAnimationFrame(raf); mount.removeEventListener("wheel", onWheel, { capture: true }); mount.removeEventListener("pointerdown", takeOver); });

      apiRef.current = {
        pause: () => fg.pauseAnimation(),
        resume: () => fg.resumeAnimation(),
        zoomIn: () => zoomTo((targetK ?? fg.zoom()) * 1.6),
        zoomOut: () => zoomTo((targetK ?? fg.zoom()) / 1.6),
        fit: () => { pinned = null; frameAll(1400); },
        set(next) {
          const forcesChanged = ["center", "repel", "linkForce", "linkDistance"].some(k => next[k] !== s[k]);
          s = { ...next };
          if (forcesChanged) { applyForces(); fg.d3ReheatSimulation(); }
        },
        animate() {
          pinned = null; hover = null;
          seed();
          frameAll(Infinity);
          fg.d3ReheatSimulation();
        },
        find(q) {
          q = q.trim().toLowerCase();
          if (!q) { if (pinned) { pinned = null; frameAll(1400); } return; }
          const n = nodes.filter(x => x.name.toLowerCase().includes(q))
            .sort((a, b) => b.writeup - a.writeup || b.deg - a.deg)[0];
          if (!n) return;
          pinned = n;
          takeOver(); targetK = null;
          fg.centerAt(n.x, n.y, 900);
          fg.zoom(Math.max(fg.zoom(), fitK * 2.6), 900);
        },
      };

      // keep the right size, and only draw while on screen
      ro = new ResizeObserver(() => fg.width(wrap.clientWidth).height(wrap.clientHeight));
      ro.observe(wrap);
      io = new IntersectionObserver(([e]) => (e.isIntersecting && activeRef.current !== false ? fg.resumeAnimation() : fg.pauseAnimation()), { threshold: 0 });
      io.observe(wrap);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      cleanups.forEach(f => f());
      ro?.disconnect(); io?.disconnect();
      apiRef.current = null;
      fg?._destructor?.();
      if (mountRef.current) mountRef.current.innerHTML = "";
    };
  }, [near, graph]);

  useEffect(() => { if (ready) apiRef.current?.find(search); }, [search, ready]);
  useEffect(() => { if (ready) apiRef.current?.set(cfg); }, [cfg, ready]);

  const slider = (key, label, min, max, step) => (
    <label className="ob-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={cfg[key]}
        onChange={e => setCfg(c => ({ ...c, [key]: Number(e.target.value) }))} />
    </label>
  );
  const section = (key, title, body) => (
    <div className={`ob-section${open[key] ? " is-open" : ""}`}>
      <button type="button" className="ob-section-head" aria-expanded={open[key]} onClick={() => setOpen(o => ({ ...o, [key]: !o[key] }))}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>{title}
      </button>
      {open[key] && <div className="ob-section-body">{body}</div>}
    </div>
  );
  const writeups = graph.nodes.filter(n => n.w).length;

  return (
    <div className="globe-inner">
      <div className="globe-toolbar">
        <label className="globe-search">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.6" /><path d="M10.3 10.3L14 14" /></svg>
          <input type="search" placeholder="Search write-ups, tools, event IDs" value={search}
            onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setSearch(""); }}
            aria-label="Find a write-up, tool, technique or event ID in the graph" />
        </label>
        <span className="globe-hint">Hover to highlight · drag dots · Ctrl + scroll to zoom · click a write-up to open it</span>
        <div className="globe-zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => apiRef.current?.zoomOut()} aria-label="Zoom out">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" /></svg>
          </button>
          <button type="button" onClick={() => apiRef.current?.zoomIn()} aria-label="Zoom in">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" /></svg>
          </button>
          <button type="button" onClick={() => apiRef.current?.fit()} aria-label="Fit the whole graph">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" /></svg>
          </button>
        </div>
      </div>
      <div className="globe-canvas-wrap" ref={wrapRef}>
        <div className="globe-mount" ref={mountRef} role="img" aria-label="Knowledge graph of the write-ups, built with Graphify: each write-up linked to the tools, ATT&CK techniques, event IDs and findings in it" />
        {!ready && <div className="globe-loading">Loading the graph…</div>}

        {/* Obsidian's graph settings: a gear that opens Display and Forces */}
        {ready && !panel && (
          <button type="button" className="ob-gear" onClick={() => setPanel(true)} aria-label="Open graph settings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
          </button>
        )}
        {panel && (
          <div className="ob-panel" role="dialog" aria-label="Graph settings">
            <div className="ob-panel-top">
              <button type="button" onClick={() => setCfg(DEFAULTS)} aria-label="Restore default settings" title="Restore default settings">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
              </button>
              <button type="button" onClick={() => setPanel(false)} aria-label="Close graph settings">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
            {section("display", "Display", <>
              {slider("textFade", "Text fade threshold", -3, 3, 0.1)}
              {slider("nodeSize", "Node size", 0.1, 5, 0.05)}
              {slider("lineSize", "Link thickness", 0.1, 5, 0.05)}
              <button type="button" className="ob-animate" onClick={() => apiRef.current?.animate()}>Animate</button>
            </>)}
            {section("forces", "Forces", <>
              {slider("center", "Center force", 0, 1, 0.01)}
              {slider("repel", "Repel force", 0, 20, 0.1)}
              {slider("linkForce", "Link force", 0, 1, 0.01)}
              {slider("linkDistance", "Link distance", 30, 500, 1)}
            </>)}
          </div>
        )}
      </div>
      <div className="globe-status">
        <span className="globe-legend">
          {VAULT.groups.map(g => (
            <span key={g.name} className="globe-legend-item"><i style={{ background: g.color }} />{g.name}</span>
          ))}
          <span className="globe-legend-item"><i style={{ background: OB.note }} />Cluster index notes</span>
        </span>
        <span className="globe-count">{`${graph.nodes.length} notes · ${graph.links.length} links · ${writeups} write-ups · built with Graphify`}</span>
      </div>
    </div>
  );
}
