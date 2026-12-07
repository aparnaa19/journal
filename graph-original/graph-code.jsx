// ── Knowledge Graph ───────────────────────────────────────

const CAT_GRAPH_COLORS = {
  "identity-attacks":           "#E7D6B6",
  "endpoint-investigations":    "#5FB6F6",
  "network-traffic-analysis":   "#36CFC9",
  "phishing-incident-response": "#E99A15",
  "vulnerability-management":   "#F59E0B",
  "detection-engineering":      "#8E7CFF",
  "lab-setup":                  "#2BB8AE",
};

const isEndpointCat = cat => cat === "endpoint-investigations";

function hexToRgba(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

const GRAPH_LABEL_ALIASES = [
  [/windows registry forensics/i, "Registry Forensics"],
  [/sysmon event id 13/i, "Sysmon"],
  [/registry run key persistence/i, "Run Key Persistence"],
  [/winlogon shell hijack/i, "Winlogon Hijack"],
  [/evtx log parsing/i, "EVTX Parsing"],
  [/kql threat hunting/i, "KQL Hunting"],
  [/ioc verification/i, "IOC Verification"],
  [/mitre att&ck/i, "MITRE ATT&CK"],
  [/masquerading detection/i, "Masquerading"],
  [/malicious executable path analysis/i, "Path Analysis"],
  [/wazuh/i, "Wazuh"],
  [/elastic.*siem/i, "Elastic SIEM"],
  [/microsoft sentinel/i, "Sentinel"],
  [/windows event logs/i, "Windows Logs"],
  [/privilege escalation/i, "Privilege Escalation"],
  [/failed login/i, "Failed Logins"],
  [/brute force/i, "Brute Force"],
  [/impossible travel/i, "Impossible Travel"],
  [/port scan/i, "Port Scanning"],
  [/packet analysis/i, "Packet Analysis"],
  [/threat hunting/i, "Threat Hunting"],
  [/incident response/i, "Incident Response"],
  [/persistence/i, "Persistence"],
  [/forensics/i, "Forensics"],
  [/powershell/i, "PowerShell"],
  [/python/i, "Python"],
  [/docker/i, "Docker"],
  [/kibana/i, "Kibana"],
  [/elasticsearch/i, "Elasticsearch"],
  [/winlogbeat/i, "Winlogbeat"],
  [/mitre/i, "MITRE ATT&CK"],
  [/dns/i, "DNS"],
];

function graphHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function graphRand(seed, salt = 0) {
  let x = (seed + salt * 374761393) >>> 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  return ((x >>> 0) % 10000) / 10000;
}

function graphLabel(raw) {
  const clean = String(raw || "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/[:;,.]+$/g, "")
    .trim();
  if (!clean) return "";
  const alias = GRAPH_LABEL_ALIASES.find(([pattern]) => pattern.test(clean));
  if (alias) return alias[1];
  return clean
    .replace(/\b(SIEM|EDR|XDR|IAM|IOC|KQL|CVE|EVTX|DNS|MITRE)\b/gi, m => m.toUpperCase())
    .split(" ")
    .slice(0, 4)
    .join(" ");
}

function graphItemsForEntry(entry) {
  const tools = (entry.tools || []).map(graphLabel).filter(Boolean);
  const skills = (entry.skills || []).map(graphLabel).filter(Boolean);
  return [...new Set([...tools, ...skills])].slice(0, 22);
}

function buildKnowledgeGraph() {
  const nodes = [], edges = [];
  const nodeIdx = {};

  // Tool nodes only — categories are used for color only, not as nodes
  sortedCategorySlugs.forEach(slug => {
    (entriesByCategory[slug] || []).forEach(entry => {
      graphItemsForEntry(entry).forEach(label => {
        if (nodeIdx[label] === undefined) {
          const seed = graphHash(`${slug}:${label}`);
          nodeIdx[label] = nodes.length;
          nodes.push({
            id: label, label,
            catSlug: slug, color: CAT_GRAPH_COLORS[slug] || "#C4627A",
            seed,
            nx: 0.08 + graphRand(seed, 1) * 0.84,
            ny: 0.10 + graphRand(seed, 2) * 0.80,
            vx: 0, vy: 0, count: 1, categories: new Set([slug]),
          });
        } else {
          const node = nodes[nodeIdx[label]];
          node.count++;
          node.categories.add(slug);
        }
      });
    });
  });

  // Edges: tools that co-occur in the same entry get connected
  const edgeSet = new Set();
  sortedCategorySlugs.forEach(slug => {
    (entriesByCategory[slug] || []).forEach(entry => {
      const tools = graphItemsForEntry(entry).filter(label => nodeIdx[label] !== undefined);
      for (let i = 0; i < tools.length; i++) {
        for (let j = i + 1; j < tools.length; j++) {
          const a = nodeIdx[tools[i]], b = nodeIdx[tools[j]];
          const key = a < b ? `${a}-${b}` : `${b}-${a}`;
          if (!edgeSet.has(key)) {
            edgeSet.add(key);
            edges.push({ s: a, t: b, weight: 1 });
          } else {
            const edge = edges.find(e => (e.s === a && e.t === b) || (e.s === b && e.t === a));
            if (edge) edge.weight++;
          }
        }
      }
    });
  });

  nodes.forEach(n => { n.degree = 0; });
  edges.forEach(({ s, t }) => { nodes[s].degree++; nodes[t].degree++; });
  nodes.forEach(n => {
    n.categories = Array.from(n.categories);
    if (n.categories.length > 1) n.color = "#E7D6B6";
  });

  return { nodes, edges };
}

function KnowledgeGraph({ navigateTo }) {
  const canvasRef = useRef(null);
  const searchRef = useRef("");
  const [search, setSearch] = useState("");
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => { searchRef.current = search; }, [search]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const DPR = window.devicePixelRatio || 1;
    let W, H;
    const ctx = canvas.getContext("2d");

    function resize() {
      W = canvas.parentElement.offsetWidth || 960;
      H = Math.max(620, Math.min(820, window.innerHeight * 0.72));
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();

    const { nodes, edges } = buildKnowledgeGraph();

    if (nodes.length === 0) {
      ctx.fillStyle = "rgba(215,215,230,0.4)";
      ctx.font = "14px Inter,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("Add tools: in entry frontmatter to populate the graph", W / 2, H / 2);
      return;
    }

    // ── Physics constants (friend's reference values) ────────
    const REP_D = 250, REP_STR = 13800;
    const SPR_REST = 122, SPR_K = 0.0044;
    const CTR_K = 0.0022;
    const DAMP = 0.915, MAX_V = 7.8;
    const ALPHA_DECAY = 0.986;
    const WALL = 64, MOUSE_R = 172;

    // Node sizing — small dots, hubs only slightly larger
    function nodeR(n) {
      return Math.max(4.2, Math.min(16, 4.5 + Math.sqrt(n.degree + n.count) * 1.42));
    }

    // Init positions
    nodes.forEach(n => {
      n.x = n.nx * W; n.y = n.ny * H;
      n.vx = 0; n.vy = 0; n.fx = 0; n.fy = 0;
      n.r = nodeR(n);
      n.showLabel = n.degree > 2 || n.count > 1 || n.label.length <= 14;
    });

    // Hex color to rgb components for edge blending
    function hexRGB(hex) {
      return [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
    }

    // Adjacency list for BFS
    const adj = nodes.map(() => []);
    edges.forEach(({ s, t }) => { adj[s].push(t); adj[t].push(s); });

    // ── Physics tick ─────────────────────────────────────────
    function physicsTick(alpha, dragIdx) {
      nodes.forEach(n => { n.fx = 0; n.fy = 0; });

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
          if (dist < REP_D) {
            const f = alpha * REP_STR * Math.pow(1 - dist / REP_D, 2) / (dist + 8);
            const fx = f * dx / dist, fy = f * dy / dist;
            nodes[i].fx -= fx; nodes[i].fy -= fy;
            nodes[j].fx += fx; nodes[j].fy += fy;
          }
        }
      }

      edges.forEach(({ s, t, weight }) => {
        const a = nodes[s], b = nodes[t];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const rest = SPR_REST - Math.min(34, weight * 6);
        const f = alpha * SPR_K * (dist - rest);
        const fx = f * dx / dist, fy = f * dy / dist;
        a.fx += fx; a.fy += fy; b.fx -= fx; b.fy -= fy;
      });

      nodes.forEach((n, i) => {
        if (i === dragIdx) return;
        n.fx += alpha * CTR_K * (W / 2 - n.x);
        n.fy += alpha * CTR_K * (H / 2 - n.y);
        if (n.x < WALL) n.fx += alpha * 3.8 * (1 - n.x / WALL);
        if (n.x > W - WALL) n.fx -= alpha * 3.8 * (1 - (W - n.x) / WALL);
        if (n.y < WALL) n.fy += alpha * 3.8 * (1 - n.y / WALL);
        if (n.y > H - WALL) n.fy -= alpha * 3.8 * (1 - (H - n.y) / WALL);
        n.vx += n.fx;
        n.vy += n.fy;
        n.vx *= DAMP; n.vy *= DAMP;
        const spd = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (spd > MAX_V) { n.vx = n.vx / spd * MAX_V; n.vy = n.vy / spd * MAX_V; }
        n.x = Math.max(n.r + 8, Math.min(W - n.r - 8, n.x + n.vx));
        n.y = Math.max(n.r + 8, Math.min(H - n.r - 8, n.y + n.vy));
      });
    }

    // 1400 warmup ticks at full alpha, 300 at 0.8
    for (let i = 0; i < 650; i++) physicsTick(0.92, -1);
    for (let i = 0; i < 320; i++) physicsTick(0.45, -1);

    // ── BFS wave reveal from highest-degree hubs ─────────────
    const hubCount = Math.max(3, Math.ceil(nodes.length * 0.15));
    const hubSet = new Set(
      nodes.map((_, i) => i)
        .sort((a, b) => nodes[b].degree - nodes[a].degree)
        .slice(0, hubCount)
    );
    const waveDepth = new Array(nodes.length).fill(-1);
    const bfsQ = [];
    nodes.forEach((_, i) => { if (hubSet.has(i)) { waveDepth[i] = 0; bfsQ.push(i); } });
    for (let head = 0; head < bfsQ.length; head++) {
      adj[bfsQ[head]].forEach(nb => {
        if (waveDepth[nb] === -1) { waveDepth[nb] = waveDepth[bfsQ[head]] + 1; bfsQ.push(nb); }
      });
    }
    waveDepth.forEach((v, i) => { if (v === -1) waveDepth[i] = 4; });

    // Wave timing (reference implementation)
    const WAVE_STARTS  = [0, 260, 1080, 1780, 2260];
    const WAVE_SPREADS = [180, 900, 620, 420, 280];
    const NODE_REVEAL  = 420, EDGE_DRAW = 560;

    const revealAt = nodes.map((_, i) => {
      const w = Math.min(waveDepth[i], 4);
      return WAVE_STARTS[w] + graphRand(nodes[i].seed, 7) * WAVE_SPREADS[w];
    });

    // ── Runtime state ────────────────────────────────────────
    const state = {
      animStart: null, alpha: 0.14,
      hovered: null, clicked: null,
      dragging: null, dragOffX: 0, dragOffY: 0,
      mouseX: -999, mouseY: -999, lastTooltip: null,
    };
    let rafId = null, alive = true;

    function easeOut(t) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3); }
    function clearGraph() {
      const grad = ctx.createRadialGradient(W * 0.52, H * 0.52, 40, W * 0.52, H * 0.52, Math.max(W, H) * 0.72);
      grad.addColorStop(0, "#11100e");
      grad.addColorStop(1, "#090908");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // ── Draw ─────────────────────────────────────────────────
    function draw(ts) {
      if (!alive) return;

      clearGraph();

      const now = ts || performance.now();
      const { animStart, hovered: hov, clicked } = state;
      const q = searchRef.current.trim().toLowerCase();

      const prog = nodes.map((_, i) =>
        animStart ? easeOut((now - animStart - revealAt[i]) / NODE_REVEAL) : 0
      );

      // Active set (click or search filter)
      let activeSet = null;
      if (clicked !== null) {
        activeSet = new Set([clicked]);
        adj[clicked].forEach(nb => activeSet.add(nb));
      }
      if (q) {
        if (!activeSet) activeSet = new Set();
        nodes.forEach((n, i) => {
          if (n.label.toLowerCase().includes(q)) { activeSet.add(i); adj[i].forEach(nb => activeSet.add(nb)); }
        });
      }

      // Edges — reveal after both endpoints appear + EDGE_DRAW delay
      edges.forEach(({ s, t, weight }) => {
        const edgeP = animStart
          ? easeOut((now - animStart - Math.max(revealAt[s], revealAt[t]) - EDGE_DRAW) / EDGE_DRAW)
          : 0;
        if (edgeP <= 0) return;
        const a = nodes[s], b = nodes[t];
        const isLit = hov === s || hov === t || (clicked !== null && (s === clicked || t === clicked));
        const isDim = !!(activeSet && !activeSet.has(s) && !activeSet.has(t));
        const [ra, ga, ba] = hexRGB(a.color), [rb, gb, bb] = hexRGB(b.color);
        const er = (ra+rb)>>1, eg = (ga+gb)>>1, eb = (ba+bb)>>1;
        const eAlpha = isDim ? 0.018 : isLit ? 0.34 : 0.105;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const bend = Math.min(58, 15 + weight * 7);
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const cx = mx + (-dy / len) * bend * (graphRand(a.seed ^ b.seed, 3) > 0.5 ? 1 : -1);
        const cy = my + (dx / len) * bend * (graphRand(a.seed ^ b.seed, 4) > 0.5 ? 1 : -1);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.strokeStyle = `rgba(${er},${eg},${eb},${(eAlpha * edgeP).toFixed(3)})`;
        ctx.lineWidth = isLit ? 1.35 : Math.min(1.1, 0.45 + weight * 0.06);
        ctx.stroke();
      });

      // Nodes
      nodes.forEach((n, i) => {
        const p = prog[i]; if (p <= 0) return;
        const isHov = hov === i;
        const isDim = !!(activeSet && !activeSet.has(i));
        const r = n.r * p * (isHov ? 1.18 : 1);
        const [nr, ng, nb] = hexRGB(n.color);
        ctx.globalAlpha = isDim ? 0.12 * p : p;
        ctx.shadowBlur = isDim ? 0 : isHov ? 22 : Math.max(8, n.r * 1.5);
        ctx.shadowColor = n.color;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isDim
          ? `rgba(${nr},${ng},${nb},0.18)`
          : `rgba(${nr},${ng},${nb},${isHov ? 1 : 0.92})`;
        ctx.fill();
        if (isHov) { ctx.strokeStyle = "rgba(255,255,245,0.95)"; ctx.lineWidth = 1.6; ctx.stroke(); }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;

        // Label (show for visible, non-dimmed nodes)
        if (!isDim && p > 0.5 && (n.showLabel || isHov || q)) {
          ctx.globalAlpha = Math.min(1, (p - 0.5) / 0.5);
          ctx.shadowColor = "rgba(0,0,0,0.94)"; ctx.shadowBlur = 5;
          ctx.fillStyle = isHov ? "#F7EFE1" : "rgba(220,211,196,0.92)";
          ctx.font = `${isHov ? 700 : 600} ${isHov ? 18 : Math.min(17, 12 + n.r * 0.45)}px Inter, system-ui, sans-serif`;
          ctx.textBaseline = "middle";
          // Flip label to left side when near right edge to prevent cutoff
          const labelW = ctx.measureText(n.label).width;
          const nearRight = n.x + r + 10 + labelW > W - 12;
          ctx.textAlign = nearRight ? "right" : "left";
          ctx.fillText(n.label, nearRight ? n.x - r - 8 : n.x + r + 8, n.y);
          ctx.shadowBlur = 0; ctx.globalAlpha = 1;
        }
      });

      // Mouse repulsion
      if (state.mouseX > 0 && state.dragging === null) {
        nodes.forEach(n => {
          const dx = n.x - state.mouseX, dy = n.y - state.mouseY;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < MOUSE_R && dist > 1) {
            const f = 5.2 * Math.pow(1 - dist / MOUSE_R, 2);
            n.vx += f * dx / dist; n.vy += f * dy / dist;
          }
        });
        state.alpha = Math.max(state.alpha, 0.12);
      }

      // Settle physics
      if (state.dragging !== null) {
        nodes[state.dragging].vx = 0; nodes[state.dragging].vy = 0;
      }
      if (state.alpha > 0.001) {
        physicsTick(state.alpha, state.dragging);
        state.alpha *= ALPHA_DECAY;
      }

      rafId = requestAnimationFrame(draw);
    }

    // ── IntersectionObserver — BFS grow-in on scroll ─────────
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !state.animStart)
        state.animStart = performance.now();
    }, { threshold: 0.15 });
    observer.observe(canvas.parentElement);
    rafId = requestAnimationFrame(draw);

    // ── Interaction ──────────────────────────────────────────
    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
    }
    function findNode(x, y) {
      for (let i = nodes.length - 1; i >= 0; i--)
        if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < Math.max(nodes[i].r * 1.9, 15)) return i;
      return null;
    }
    function updateTooltip(i) {
      const next = i === null ? null : {
        label: nodes[i].label,
        connections: nodes[i].degree,
        x: nodes[i].x,
        y: nodes[i].y,
      };
      const prev = state.lastTooltip;
      if ((!prev && !next) || (prev && next && prev.label === next.label && Math.abs(prev.x - next.x) < 2 && Math.abs(prev.y - next.y) < 2)) return;
      state.lastTooltip = next;
      setTooltip(next);
    }
    function onMouseMove(e) {
      const { x, y } = getPos(e);
      state.mouseX = x; state.mouseY = y;
      if (state.dragging !== null) {
        nodes[state.dragging].x = Math.max(nodes[state.dragging].r, Math.min(W - nodes[state.dragging].r, x + state.dragOffX));
        nodes[state.dragging].y = Math.max(nodes[state.dragging].r, Math.min(H - nodes[state.dragging].r, y + state.dragOffY));
        updateTooltip(state.dragging);
        canvas.style.cursor = "grabbing";
      } else {
        state.hovered = findNode(x, y);
        updateTooltip(state.hovered);
        canvas.style.cursor = state.hovered !== null ? "pointer" : "default";
      }
    }
    function onMouseDown(e) {
      const { x, y } = getPos(e);
      const i = findNode(x, y);
      if (i !== null) { state.dragging = i; state.dragOffX = nodes[i].x - x; state.dragOffY = nodes[i].y - y; e.preventDefault(); }
    }
    function onMouseUp() {
      if (state.dragging !== null) { state.alpha = Math.max(state.alpha, 0.12); state.dragging = null; }
    }
    function onClick(e) {
      const { x, y } = getPos(e);
      const i = findNode(x, y);
      if (i !== null) state.clicked = state.clicked === i ? null : i;
      else state.clicked = null;
    }
    function onLeave() { state.hovered = null; state.mouseX = -999; updateTooltip(null); canvas.style.cursor = "default"; }
    function onResize() {
      resize();
      nodes.forEach(n => { n.x = Math.max(n.r+4, Math.min(W-n.r-4, n.x)); n.y = Math.max(n.r+4, Math.min(H-n.r-4, n.y)); });
    }

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("mouseleave", onLeave);
    window.addEventListener("resize", onResize);

    return () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("resize", onResize);
      setTooltip(null);
    };
  }, [navigateTo]);

  const activeCats = sortedCategorySlugs.filter(s => (entriesByCategory[s] || []).length > 0);

  return (
    <div className="graph-section-inner">
      <div className="graph-header-row">
        <div>
          <div className="graph-eyebrow">KNOWLEDGE GRAPH</div>
          <h2 className="graph-title-h2">
            Skills &amp; Expertise
            <span className="graph-tagline">Scroll into view — the graph grows like a web</span>
          </h2>
        </div>
        <div className="graph-right-controls">
          <input
            className="graph-search-input"
            type="text"
            placeholder="Search tools..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button className="graph-reset-btn" onClick={() => setSearch("")} type="button">Reset</button>
        </div>
      </div>
      <div className="graph-canvas-wrap">
        <canvas ref={canvasRef} className="knowledge-graph-canvas" />
        {activeCats.length > 0 && (
          <div className="graph-legend">
            {activeCats.map(slug => (
              <div key={slug} className="graph-legend-item">
                <span className="graph-legend-dot" style={{ background: CAT_GRAPH_COLORS[slug] || "#C4627A" }} />
                <span>{CATEGORY_META[slug].navLabel}</span>
              </div>
            ))}
          </div>
        )}
        {tooltip && (
          <div className="graph-tooltip" style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}>
            <span>{tooltip.label}</span>
            <span>&middot;</span>
            <span>{tooltip.connections} {tooltip.connections === 1 ? "connection" : "connections"}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function KnowledgeGraphReference() {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const searchRef = useRef("");
  const [search, setSearch] = useState("");

  useEffect(() => { searchRef.current = search; }, [search]);

  // Laying out the map is heavy, so it waits until the map is close to the screen.
  // Doing it on page load froze the hero animations for about half a second.
  const [near, setNear] = useState(false);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setNear(true); io.disconnect(); }
    }, { rootMargin: "600px 0px" });
    io.observe(wrap);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const source = buildKnowledgeGraph();
    const graphNodes = source.nodes.map(n => ({
      id: n.label,
      cat: n.catSlug,
      w: Math.max(0.9, Math.min(2.4, 0.75 + Math.sqrt((n.degree || 0) + (n.count || 1)) * 0.18)),
    }));
    const graphEdges = source.edges.map(e => [source.nodes[e.s].label, source.nodes[e.t].label]);
    const nodeIdx = {};
    graphNodes.forEach((s, i) => { nodeIdx[s.id] = i; });

    const catRgb = {};
    Object.entries(CAT_GRAPH_COLORS).forEach(([slug, hex]) => {
      catRgb[slug] = {
        hex,
        r: parseInt(hex.slice(1, 3), 16),
        g: parseInt(hex.slice(3, 5), 16),
        b: parseInt(hex.slice(5, 7), 16),
      };
    });

    const neighborSets = {};
    graphNodes.forEach(s => { neighborSets[s.id] = new Set(); });
    graphEdges.forEach(([a, b]) => {
      if (neighborSets[a]) neighborSets[a].add(b);
      if (neighborSets[b]) neighborSets[b].add(a);
    });

    const hubIds = new Set(
      [...graphNodes]
        .sort((a, b) => (neighborSets[b.id]?.size || 0) - (neighborSets[a.id]?.size || 0))
        .slice(0, Math.min(8, graphNodes.length))
        .map(n => n.id)
    );

    const totalEntryMs = 6000;
    const nodeRevealMs = 380;
    const edgeDrawMs = 460;
    const alphaDecay = 0.992;
    const alphaMin = 0.001;
    const alphaMouse = 0.22;
    const baseR = 3.0;

    let W = 0, H = 0, dpr = 1;
    let nodes = [];
    let mouse = { x: -9999, y: -9999, active: false };
    let selectedId = null;
    let hoveredId = null;
    let rafId = null;
    let alpha = 1.0;
    let entryProgress = 0;
    let entryStartTime = null;
    let entryElapsed = 0;
    let entryTriggered = false;
    let dragId = null, dragOffX = 0, dragOffY = 0, didDrag = false;
    let edgeSignals = [];
    let ripples = [];
    let searchIds = new Set();
    let resizeTimer = null;
    let observer = null;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function nodeRevealP(n) {
      if (entryProgress >= 1) return 1;
      return Math.min(1, Math.max(0, (entryElapsed - (n._revealAt || 0)) / nodeRevealMs));
    }

    function nodeRevealEase(n) {
      const p = nodeRevealP(n);
      return p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.pow(1 - p, 3);
    }

    function edgeRevealP(na, nb) {
      if (entryProgress >= 1) return 1;
      const drawAt = Math.max(na._revealAt || 0, nb._revealAt || 0) + nodeRevealMs * 0.5;
      return Math.min(1, Math.max(0, (entryElapsed - drawAt) / edgeDrawMs));
    }

    function tick(forceAlpha) {
      const ca = forceAlpha != null ? forceAlpha : mouse.active ? Math.max(alpha, alphaMouse) : alpha;
      if (ca < alphaMin) return;

      const N = nodes.length;
      const maxV = 1.6, damp = 0.88;
      const repD = 320, repStr = 4200;
      const sprRest = 205, sprK = 0.002;
      const ctrK = 0.0022;
      const mouseR = 165, mouseF = 2.0;

      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const dx = nodes[j].x - nodes[i].x;
          const dy = nodes[j].y - nodes[i].y;
          const d2 = dx * dx + dy * dy;
          const endpointPair = isEndpointCat(nodes[i].cat) && isEndpointCat(nodes[j].cat);
          const pairRepD = endpointPair ? 390 : repD;
          if (d2 > pairRepD * pairRepD) continue;
          const d3 = Math.sqrt(d2) * d2 || 1;
          const f = ca * (endpointPair ? 7200 : repStr) / d3;
          nodes[i].vx -= dx * f; nodes[i].vy -= dy * f;
          nodes[j].vx += dx * f; nodes[j].vy += dy * f;
        }
      }

      graphEdges.forEach(([eA, eB]) => {
        const ni = nodeIdx[eA], nj = nodeIdx[eB];
        if (ni == null || nj == null) return;
        const na = nodes[ni], nb = nodes[nj];
        const dx = nb.x - na.x, dy = nb.y - na.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const endpointEdge = isEndpointCat(na.cat) && isEndpointCat(nb.cat);
        const f = ca * (endpointEdge ? sprK * 0.76 : sprK) * (d - (endpointEdge ? sprRest + 18 : sprRest)) / d;
        na.vx += dx * f; na.vy += dy * f;
        nb.vx -= dx * f; nb.vy -= dy * f;
      });

      const cx = W / 2 - 120, cy = H * 0.48;
      nodes.forEach(n => {
        n.vx += (cx - n.x) * ctrK * ca;
        n.vy += (cy - n.y) * ctrK * ca;
      });
      nodes.forEach(n => {
        if (!n.rightWing) return;
        n.vx += (W * 0.76 - n.x) * 0.0017 * ca;
        n.vy += (H * 0.50 - n.y) * 0.00035 * ca;
      });
      nodes.forEach(n => {
        if (!isEndpointCat(n.cat)) return;
        n.vx += (W * 0.58 - n.x) * 0.00065 * ca;
        n.vy += (H * 0.58 - n.y) * 0.00028 * ca;
      });

      const catK = forceAlpha != null ? 0.006 : 0;
      if (catK > 0) {
        const catSum = {};
        nodes.forEach(n => {
          if (!catSum[n.cat]) catSum[n.cat] = { sx: 0, sy: 0, cnt: 0 };
          catSum[n.cat].sx += n.x; catSum[n.cat].sy += n.y; catSum[n.cat].cnt++;
        });
        nodes.forEach(n => {
          const s = catSum[n.cat];
          if (!s || s.cnt < 2) return;
          n.vx += (s.sx / s.cnt - n.x) * catK * ca;
          n.vy += (s.sy / s.cnt - n.y) * catK * ca;
        });
      }

      if (mouse.active) {
        nodes.forEach(n => {
          const dx = n.x - mouse.x, dy = n.y - mouse.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          if (d < mouseR) {
            const f = mouseF * (1 - d / mouseR) / d;
            n.vx += dx * f; n.vy += dy * f;
          }
        });
      }

      const wallZone = 150, wallK = 2.2;
      nodes.forEach(n => {
        if (n.x < wallZone) n.vx += wallK * Math.pow(1 - n.x / wallZone, 2) * ca;
        if (n.x > W - wallZone) n.vx -= wallK * Math.pow(1 - (W - n.x) / wallZone, 2) * ca;
        if (n.y < wallZone) n.vy += wallK * Math.pow(1 - n.y / wallZone, 2) * ca;
        if (n.y > H - wallZone) n.vy -= wallK * Math.pow(1 - (H - n.y) / wallZone, 2) * ca;
      });

      nodes.forEach(n => {
        n.vx *= damp; n.vy *= damp;
        const spd = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (spd > maxV) { n.vx *= maxV / spd; n.vy *= maxV / spd; }
        n.x += n.vx; n.y += n.vy;
        const hard = 20;
        if (n.x < hard) { n.x = hard; if (n.vx < 0) n.vx *= -0.3; }
        if (n.x > W - hard) { n.x = W - hard; if (n.vx > 0) n.vx *= -0.3; }
        if (n.y < hard) { n.y = hard; if (n.vy < 0) n.vy *= -0.3; }
        if (n.y > H - hard) { n.y = H - hard; if (n.vy > 0) n.vy *= -0.3; }
      });

      if (forceAlpha == null && !mouse.active) alpha = Math.max(alpha * alphaDecay, 0);
    }

    function initNodes() {
      const cx = W / 2 - 120, cy = H * 0.48;
      const spreadX = W * 0.52;
      const spreadY = H * 0.32;
      const N = graphNodes.length;
      nodes = graphNodes.map((s, i) => {
        const angle = (i / N) * Math.PI * 2;
        const r = 0.35 + graphRand(graphHash(s.id), 2) * 0.65;
        return {
          id: s.id,
          cat: s.cat,
          x: cx + Math.cos(angle) * spreadX * r,
          y: cy + Math.sin(angle) * spreadY * r,
          vx: 0,
          vy: 0,
          radius: baseR * Math.max(0.85, Math.min(2.8, 0.55 + (neighborSets[s.id]?.size || 1) * 0.11)),
        };
      });

      for (let i = 0; i < 1400; i++) tick(1.0);
      const edgeBand = 150;
      nodes.forEach(n => {
        if (n.y < edgeBand) n.y = edgeBand + graphRand(graphHash(n.id), 3) * 60;
        if (n.y > H - edgeBand) n.y = H - edgeBand - graphRand(graphHash(n.id), 4) * 60;
      });
      for (let i = 0; i < 300; i++) tick(0.8);
      nodes.forEach(n => {
        n.rightWing = n.x > W * 0.43;
        if (n.rightWing) n.x = Math.min(W - 42, n.x + W * 0.13);
      });
      alpha = 0;

      nodes.forEach(n => { n._wave = null; });
      const bfsQ = [];
      [...hubIds].forEach(id => {
        const n = nodes[nodeIdx[id]];
        if (n && n._wave == null) { n._wave = 0; bfsQ.push(id); }
      });
      let bfsI = 0;
      while (bfsI < bfsQ.length) {
        const currId = bfsQ[bfsI++];
        const currWave = nodes[nodeIdx[currId]]._wave;
        (neighborSets[currId] || new Set()).forEach(nbId => {
          const nb = nodes[nodeIdx[nbId]];
          if (nb && nb._wave == null) { nb._wave = currWave + 1; bfsQ.push(nbId); }
        });
      }
      nodes.forEach(n => { if (n._wave == null) n._wave = 6; });

      const waveGroups = {};
      nodes.forEach(n => { if (!waveGroups[n._wave]) waveGroups[n._wave] = []; waveGroups[n._wave].push(n); });
      const waveStarts = [0, 630, 3580, 4780, 5270];
      const waveSpreads = [260, 2850, 1100, 415, 185];
      Object.keys(waveGroups).map(Number).sort((a, b) => a - b).forEach((w, wi) => {
        const group = waveGroups[w];
        const start = waveStarts[Math.min(wi, waveStarts.length - 1)];
        const spread = waveSpreads[Math.min(wi, waveSpreads.length - 1)];
        group.forEach((n, i) => { n._revealAt = start + (group.length > 1 ? (i / (group.length - 1)) * spread : 0); });
      });
    }

    function resize() {
      if (!entryTriggered) { entryProgress = 0; entryStartTime = null; entryElapsed = 0; }
      W = wrap.clientWidth || 800;
      H = wrap.clientHeight || 540;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initNodes();
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const hasSel = selectedId !== null;
      const cx0 = W / 2 - 120, cy0 = H / 2;
      const isGraphLight = false;

      graphEdges.forEach(([a, b]) => {
        const ni = nodeIdx[a], nj = nodeIdx[b];
        if (ni == null || nj == null) return;
        const na = nodes[ni], nb = nodes[nj];
        const aeE = nodeRevealEase(na), beE = nodeRevealEase(nb);
        const ep = edgeRevealP(na, nb);
        if (ep <= 0) return;

        let edgeAlpha;
        if (hasSel) edgeAlpha = (a === selectedId || b === selectedId) ? 0.55 : 0.04;
        else {
          const d = Math.hypot(nb.x - na.x, nb.y - na.y);
          edgeAlpha = 0.24 * Math.max(0, 1 - d / 420);
          if (edgeAlpha < 0.006) return;
        }

        const isHubEdge = hubIds.has(a) && hubIds.has(b);
        const isSemiHub = hubIds.has(a) || hubIds.has(b);
        ctx.lineWidth = isGraphLight
          ? (isHubEdge ? 2.6 : isSemiHub ? 2.0 : 1.35)
          : (isHubEdge ? 2.0 : isSemiHub ? 1.5 : 1.0);
        const cat = catRgb[na.cat] || { r: 196, g: 149, b: 106 };
        const visibleEdgeAlpha = Math.min(0.72, edgeAlpha * 2.25);
        ctx.strokeStyle = isGraphLight
          ? `rgba(${cat.r},${cat.g},${cat.b},${visibleEdgeAlpha})`
          : `rgba(${Math.min(255, cat.r + 50)},${Math.min(255, cat.g + 50)},${Math.min(255, cat.b + 50)},${edgeAlpha})`;

        const ax = cx0 + (na.x - cx0) * aeE, ay = cy0 + (na.y - cy0) * aeE;
        const bx = cx0 + (nb.x - cx0) * beE, by = cy0 + (nb.y - cy0) * beE;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const curve = ((ni + nj) % 2 === 0) ? 14 : -14;
        const cpx = mx - (by - ay) / len * curve, cpy = my + (bx - ax) / len * curve;

        ctx.beginPath();
        if (ep >= 1) {
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(cpx, cpy, bx, by);
          ctx.stroke();
        } else {
          const fwd = (na._revealAt || 0) <= (nb._revealAt || 0);
          const sx = fwd ? ax : bx, sy = fwd ? ay : by;
          const ex = fwd ? bx : ax, ey = fwd ? by : ay;
          const q0x = sx + (cpx - sx) * ep, q0y = sy + (cpy - sy) * ep;
          const q1x = cpx + (ex - cpx) * ep, q1y = cpy + (ey - cpy) * ep;
          const rx = q0x + (q1x - q0x) * ep, ry = q0y + (q1y - q0y) * ep;
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(q0x, q0y, rx, ry);
          ctx.stroke();
          const grd = ctx.createRadialGradient(rx, ry, 0, rx, ry, 5);
          grd.addColorStop(0, `rgba(${Math.min(255, cat.r + 80)},${Math.min(255, cat.g + 80)},${Math.min(255, cat.b + 80)},0.95)`);
          grd.addColorStop(1, `rgba(${cat.r},${cat.g},${cat.b},0)`);
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(rx, ry, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      if (entryProgress >= 1) {
        edgeSignals.forEach(sig => {
          const ni = nodeIdx[sig.a], nj = nodeIdx[sig.b];
          if (ni == null || nj == null) return;
          const na = nodes[ni], nb = nodes[nj];
          const ax = cx0 + (na.x - cx0) * nodeRevealEase(na), ay = cy0 + (na.y - cy0) * nodeRevealEase(na);
          const bx = cx0 + (nb.x - cx0) * nodeRevealEase(nb), by = cy0 + (nb.y - cy0) * nodeRevealEase(nb);
          const emx = (ax + bx) / 2, emy = (ay + by) / 2;
          const elen = Math.hypot(bx - ax, by - ay) || 1;
          const ecurve = ((ni + nj) % 2 === 0) ? 14 : -14;
          const cpx = emx - (by - ay) / elen * ecurve;
          const cpy = emy + (bx - ax) / elen * ecurve;
          const t = sig.t;
          const px = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cpx + t * t * bx;
          const py = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * cpy + t * t * by;
          const cat = catRgb[na.cat] || { r: 196, g: 149, b: 106 };
          const grd = ctx.createRadialGradient(px, py, 0, px, py, 3.5);
          grd.addColorStop(0, `rgba(${cat.r},${cat.g},${cat.b},0.95)`);
          grd.addColorStop(1, `rgba(${cat.r},${cat.g},${cat.b},0)`);
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      ctx.textBaseline = "middle";
      const pulseT = Date.now() / 1000;
      const idleGlow = !mouse.active && entryProgress >= 1 && !hasSel;
      const activeSearch = searchIds.size > 0;
      const labelQueue = [];

      nodes.forEach(n => {
        const cat = catRgb[n.cat] || { hex: "#D8C8A8", r: 216, g: 200, b: 168 };
        const isSel = n.id === selectedId;
        const isNeighbor = hasSel && neighborSets[selectedId]?.has(n.id);
        const dimmed = hasSel && !(isSel || isNeighbor);
        const isHub = hubIds.has(n.id);
        const nEase = nodeRevealEase(n);
        const nProg = nodeRevealP(n);
        const drawX = cx0 + (n.x - cx0) * nEase;
        const drawY = cy0 + (n.y - cy0) * nEase;
        const entryScale = nProg < 1 ? 0.2 + 0.8 * nProg : 1;
        const dotR = (isSel ? n.radius * 1.65 : n.radius) * entryScale;
        const hubPulse = isHub && idleGlow ? 1 + (Math.sin(pulseT * 1.5 + n.x * 0.008) * 0.5 + 0.5) * 0.65 : 1;
        const isSearchMatch = searchIds.has(n.id);
        const glowMult = activeSearch ? (isSearchMatch ? 2.6 : 0.32) : 1;

        if (!dimmed) {
          const glowBase = dotR * (isSel ? 5.5 : isNeighbor ? 4.5 : isHub ? 4.0 : 3.0);
          const glowR = glowBase * (isHub && idleGlow ? hubPulse : 1) * (isSearchMatch ? 1.5 : 1);
          const glowA = (isSel ? 0.34 : isNeighbor ? 0.22 : isHub ? 0.20 : 0.12) * entryScale * glowMult;
          const grd = ctx.createRadialGradient(drawX, drawY, 0, drawX, drawY, glowR);
          grd.addColorStop(0, `rgba(${cat.r},${cat.g},${cat.b},${glowA})`);
          grd.addColorStop(1, `rgba(${cat.r},${cat.g},${cat.b},0)`);
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(drawX, drawY, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = dimmed ? 0.12 : (activeSearch && !isSearchMatch ? entryScale * 0.55 : entryScale);
        ctx.fillStyle = cat.hex;
        ctx.beginPath();
        ctx.arc(drawX, drawY, dotR, 0, Math.PI * 2);
        ctx.fill();
        if (isSel) {
          ctx.globalAlpha = 0.6;
          ctx.strokeStyle = cat.hex;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(drawX, drawY, dotR + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
        ctx.globalAlpha = 1;

        // Labels are placed after all dots, most important first, skipping any that would overlap
        if (nProg > 0.55 && !dimmed) {
          const priority = isSel ? 5 : n.id === hoveredId ? 4 : isSearchMatch ? 3 : isNeighbor ? 2 : isHub ? 1 : 0;
          labelQueue.push({ n, drawX, drawY, dotR, isHub, priority, fade: Math.min(1, (nProg - 0.55) / 0.35) });
        }
      });

      labelQueue.sort((a, b) => b.priority - a.priority || b.n.radius - a.n.radius);
      const placed = [];
      for (const L of labelQueue) {
        const strong = L.priority > 0;
        ctx.font = strong ? "700 13px Inter,system-ui,sans-serif" : "500 12px Inter,system-ui,sans-serif";
        const tw = ctx.measureText(L.n.id).width;
        let lx = L.drawX + L.dotR + 6;
        if (lx + tw > W - 10) lx = L.drawX - L.dotR - 6 - tw;
        const box = { x: lx - 4, y: L.drawY - 9, w: tw + 8, h: 18 };
        const hits = placed.some(b => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y);
        if (hits && L.priority < 2) continue;
        placed.push(box);
        ctx.globalAlpha = 0.72 * L.fade;
        ctx.fillStyle = isGraphLight ? "rgba(255,252,247,0.9)" : "rgba(16,13,10,0.78)";
        ctx.beginPath();
        ctx.roundRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = isGraphLight ? `rgba(42,23,32,${0.9 * L.fade})` : `rgba(240,228,210,${0.9 * L.fade})`;
        ctx.fillText(L.n.id, lx, L.drawY);
      }
      ctx.globalAlpha = 1;

      if (searchIds.size > 0) {
        const pulse = Math.sin(pulseT * 3.0) * 0.5 + 0.5;
        searchIds.forEach(sid => {
          const sn = nodes[nodeIdx[sid]];
          if (!sn) return;
          const rx = cx0 + (sn.x - cx0) * nodeRevealEase(sn);
          const ry = cy0 + (sn.y - cy0) * nodeRevealEase(sn);
          const cat = catRgb[sn.cat] || { r: 216, g: 200, b: 168 };
          ctx.globalAlpha = 0.28 + pulse * 0.55;
          ctx.strokeStyle = `rgba(${Math.min(255, cat.r + 90)},${Math.min(255, cat.g + 90)},${Math.min(255, cat.b + 90)},1)`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rx, ry, sn.radius + 4 + pulse * 6, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      }

      ripples.forEach(rip => {
        const n = nodes[nodeIdx[rip.id]];
        if (!n) return;
        const rx = cx0 + (n.x - cx0) * nodeRevealEase(n);
        const ry = cy0 + (n.y - cy0) * nodeRevealEase(n);
        const cat = catRgb[n.cat] || { r: 216, g: 200, b: 168 };
        const ease = 1 - Math.pow(1 - rip.t, 2);
        [[ease, 0.78, 2.0, 58], [Math.pow(rip.t, 0.7), 0.28, 1.0, 90]].forEach(([e, maxA, lw, spread]) => {
          const a = maxA * (1 - e);
          if (a < 0.01) return;
          ctx.globalAlpha = a;
          ctx.strokeStyle = `rgba(${Math.min(255, cat.r + 90)},${Math.min(255, cat.g + 90)},${Math.min(255, cat.b + 90)},1)`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.arc(rx, ry, n.radius + spread * e, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      });

      if (hoveredId !== null && !hasSel && entryProgress >= 1) {
        const n = nodes[nodeIdx[hoveredId]];
        if (n) {
          const tdx = cx0 + (n.x - cx0) * nodeRevealEase(n);
          const tdy = cy0 + (n.y - cy0) * nodeRevealEase(n);
          const count = neighborSets[hoveredId]?.size ?? 0;
          const label = `${n.id}  \u00b7  ${count} connection${count !== 1 ? "s" : ""}`;
          ctx.font = "500 11px Inter, system-ui, sans-serif";
          const tw = ctx.measureText(label).width;
          const px = 10, py = 5;
          let tx = tdx + n.radius + 12;
          let ty = tdy - 16;
          if (tx + tw + px * 2 > W - 6) tx = tdx - tw - px * 2 - n.radius - 12;
          if (ty - py < 4) ty = tdy + 12;
          ctx.fillStyle = isGraphLight ? "rgba(42,23,32,0.92)" : "rgba(255,252,245,0.92)";
          ctx.beginPath();
          ctx.roundRect(tx - px, ty - py, tw + px * 2, 22, 6);
          ctx.fill();
          ctx.fillStyle = isGraphLight ? "rgba(255,252,245,1)" : "rgba(20,16,10,1)";
          ctx.fillText(label, tx, ty + 6);
        }
      }
    }

    let onScreen = true;

    function idleGlowActive() {
      return !mouse.active && entryProgress >= 1 && selectedId === null;
    }

    function loop() {
      if (!entryTriggered || !onScreen) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      if (entryStartTime === null) entryStartTime = performance.now();
      entryElapsed = Math.min(totalEntryMs, performance.now() - entryStartTime);
      entryProgress = entryElapsed / totalEntryMs;
      const cur = mouse.active ? Math.max(alpha, alphaMouse) : alpha;
      if (cur >= alphaMin || entryProgress < 1 || idleGlowActive()) tick();
      if (entryProgress >= 1) {
        if (Math.random() < 0.10 && edgeSignals.length < 22) {
          const idx = Math.floor(Math.random() * graphEdges.length);
          const [ea, eb] = graphEdges[idx];
          if (nodeIdx[ea] != null && nodeIdx[eb] != null) edgeSignals.push({ a: ea, b: eb, t: 0, spd: 0.0008 + Math.random() * 0.0012 });
        }
        edgeSignals = edgeSignals.filter(s => { s.t += s.spd; return s.t < 1.0; });
      }
      ripples = ripples.filter(r => { r.t += 0.025; return r.t < 1.0; });
      draw();
      rafId = requestAnimationFrame(loop);
    }

    function findDrawNode(mx, my, loose = 50) {
      let found = null, minD = Infinity;
      nodes.forEach(n => {
        const dx = W / 2 + (n.x - W / 2) * nodeRevealEase(n);
        const dy = H / 2 + (n.y - H / 2) * nodeRevealEase(n);
        const d = Math.hypot(dx - mx, dy - my);
        if (d < n.radius + loose && d < minD) { minD = d; found = n; }
      });
      return found;
    }

    function onMouseMove(e) {
      const rect = wrap.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      if (!mouse.active) alpha = Math.max(alpha, alphaMouse);
      mouse.active = true;

      if (dragId !== null) {
        const dn = nodes[nodeIdx[dragId]];
        if (dn) { dn.x = mouse.x + dragOffX; dn.y = mouse.y + dragOffY; dn.vx = 0; dn.vy = 0; }
        alpha = Math.max(alpha, 0.08);
        didDrag = true;
        wrap.style.cursor = "grabbing";
        return;
      }
      if (entryProgress < 1) { hoveredId = null; return; }
      let found = findDrawNode(mouse.x, mouse.y, 50)?.id || null;
      if (!found && hoveredId) {
        const hn = nodes[nodeIdx[hoveredId]];
        if (hn) {
          const hx = W / 2 + (hn.x - W / 2) * nodeRevealEase(hn);
          const hy = H / 2 + (hn.y - H / 2) * nodeRevealEase(hn);
          if (Math.hypot(hx - mouse.x, hy - mouse.y) < 110) found = hoveredId;
        }
      }
      hoveredId = found;
      wrap.style.cursor = found ? "grab" : "crosshair";
    }

    function onMouseLeave() {
      mouse.active = false;
      hoveredId = null;
      dragId = null;
      wrap.style.cursor = "crosshair";
    }

    function onMouseDown(e) {
      if (entryProgress < 1) return;
      const rect = wrap.getBoundingClientRect();
      const closest = findDrawNode(e.clientX - rect.left, e.clientY - rect.top, 14);
      if (closest) {
        dragId = closest.id;
        dragOffX = closest.x - (e.clientX - rect.left);
        dragOffY = closest.y - (e.clientY - rect.top);
        didDrag = false;
        e.preventDefault();
      }
    }

    function onMouseUp() { dragId = null; }

    function onClick(e) {
      if (didDrag) { didDrag = false; return; }
      const rect = wrap.getBoundingClientRect();
      let clicked = hoveredId;
      if (!clicked) clicked = findDrawNode(e.clientX - rect.left, e.clientY - rect.top, 50)?.id || null;
      if (clicked) ripples.push({ id: clicked, t: 0 });
      selectedId = clicked === selectedId ? null : clicked;
    }

    function onVisibilityChange() {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!rafId) {
        rafId = requestAnimationFrame(loop);
      }
    }

    function onResize() {
      cancelAnimationFrame(rafId);
      rafId = null;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        rafId = requestAnimationFrame(loop);
      }, 120);
    }

    function onGraphSearch(event) {
      const q = String(event.detail || "").trim().toLowerCase();
      if (!q) {
        searchIds = new Set();
        return;
      }
      searchIds = new Set(graphNodes.filter(s => s.id.toLowerCase().includes(q)).map(s => s.id));
      if (searchIds.size > 0) alpha = Math.max(alpha, 0.1);
    }

    wrap.addEventListener("mousemove", onMouseMove);
    wrap.addEventListener("mouseleave", onMouseLeave);
    wrap.addEventListener("mousedown", onMouseDown);
    wrap.addEventListener("mouseup", onMouseUp);
    wrap.addEventListener("click", onClick);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("resize", onResize);
    window.addEventListener("knowledge-graph-search", onGraphSearch);

    resize();
    if (prefersReduced) {
      entryTriggered = true;
      entryProgress = 1;
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries[0].isIntersecting && !entryTriggered) {
          entryTriggered = true;
          entryProgress = 0;
          observer.disconnect();
        }
      }, { threshold: 0.15 });
      observer.observe(wrap);
    }
    // The map rests while it's out of view or only its edge is showing
    const screenObserver = new IntersectionObserver(entries => {
      const e = entries[entries.length - 1];
      onScreen = e.intersectionRatio >= 0.12 || e.intersectionRect.height > window.innerHeight * 0.4;
    }, { threshold: [0, 0.06, 0.12, 0.2, 0.4] });
    screenObserver.observe(wrap);
    rafId = requestAnimationFrame(loop);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      screenObserver.disconnect();
      clearTimeout(resizeTimer);
      wrap.removeEventListener("mousemove", onMouseMove);
      wrap.removeEventListener("mouseleave", onMouseLeave);
      wrap.removeEventListener("mousedown", onMouseDown);
      wrap.removeEventListener("mouseup", onMouseUp);
      wrap.removeEventListener("click", onClick);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("knowledge-graph-search", onGraphSearch);
    };
  }, [near]);

  useEffect(() => {
    // Search is read by the canvas loop without forcing React re-renders per frame.
  }, [search]);

  return (
    <div className="graph-section-inner">
      <div className="graph-header-row">
        <div />
        <div className="graph-right-controls">
          <input
            className="graph-search-input"
            type="text"
            placeholder="Search Tools"
            value={search}
            onChange={e => {
              const value = e.target.value;
              setSearch(value);
              const q = value.trim().toLowerCase();
              searchRef.current = value;
              window.dispatchEvent(new CustomEvent("knowledge-graph-search", { detail: q }));
            }}
            onKeyDown={e => {
              if (e.key === "Escape") {
                setSearch("");
                window.dispatchEvent(new CustomEvent("knowledge-graph-search", { detail: "" }));
              }
            }}
            aria-label="Search tools"
          />
        </div>
      </div>
      <div className="graph-canvas-wrap" ref={wrapRef}>
        <canvas ref={canvasRef} className="knowledge-graph-canvas" />
      </div>
    </div>
  );
}
