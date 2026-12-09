// Plain-HTML copies of every page, written into dist/ at the end of the build (staticPages in vite.config.js).
//
// The site is a single-page app: index.html is an empty <div id="root"> and everything is drawn
// by JavaScript. Tools that read a page without running JavaScript (AI assistants such as Claude
// or ChatGPT reading a link, link previews, some search bots) used to see nothing. Each address
// now has its own .html file holding the same text: intro, write-up lists, full write-ups, the
// ATT&CK coverage. Browsers that run JavaScript hide it straight away and the app draws the page
// as before, so visitors never see it.
//
// Also writes llms.txt (a plain index for AI tools) and, on Netlify (which sets URL), sitemap.xml
// and robots.txt.
//
// No dates anywhere (owner's choice: write-ups are done one day and pushed another).
// Phone number and email are left out on purpose, so scrapers don't collect them.

import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";

const NAME = "Aparnaa Mahalaxmi Arulljothi";
const SITE_TITLE = `${NAME} · SOC Analyst Journal`;
// the about-me.txt window on the home page (src/main.jsx HomePage)
const INTRO = [
  "Hi, I'm Aparnaa. I learn by doing, and I document it all.",
  "Real attacks run in my home lab, investigated step by step and written up so you can follow along.",
];
const LINKS = [["GitHub", "https://github.com/aparnaa19"], ["LinkedIn", "https://www.linkedin.com/in/aparnaa19/"]];

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const titleCase = slug => slug.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const plain = html => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// ── area and subfolder names and descriptions, read from src/main.jsx so they stay in step ──
function readMeta(root) {
  const src = readFileSync(join(root, "src/main.jsx"), "utf8");
  const block = name => src.slice(src.indexOf(`const ${name} = {`), src.indexOf("};", src.indexOf(`const ${name} = {`)));
  const areas = [];
  for (const line of block("CATEGORY_META").split("\n")) {
    const m = line.match(/^\s*"([a-z0-9-]+)":\s*\{\s*label:\s*"([^"]+)"/);
    if (!m) continue;
    areas.push({
      slug: m[1], label: m[2],
      order: +(line.match(/navOrder:\s*(\d+)/)?.[1] || 99),
      groups: (line.match(/groups:\s*\[([^\]]*)\]/)?.[1] || "").match(/"[^"]+"/g)?.map(s => s.slice(1, -1)) || [],
      desc: line.match(/desc:\s*"([^"]*)"/)?.[1] || "",
    });
  }
  const groupDesc = {};
  for (const line of block("GROUP_META").split("\n")) {
    const m = line.match(/^\s*"([a-z0-9-]+)":\s*\{\s*desc:\s*"([^"]*)"/);
    if (m) groupDesc[m[1]] = m[2];
  }
  return { areas: areas.sort((a, b) => a.order - b.order), groupDesc };
}

// ── write-ups: the same reading as parseEntry in src/main.jsx ──
const DATE_PART = /^(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]* \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/i;
const md = unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw).use(rehypeStringify);

function readWriteup(file, contentDir) {
  const parts = relative(contentDir, file).split(sep);
  const slug = parts.pop().replace(/\.md$/, "");
  const [area, group = ""] = parts;
  let text = readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
  const head = text.split("\n").slice(0, 15);
  const field = name => head.map(l => l.match(new RegExp(`^${name}:\\s*(.+)$`, "i"))?.[1]?.trim()).find(Boolean) || "";
  const heading = text.match(/^#\s+(.+)$/m)?.[1].trim() || "";
  const title = field("display_title") || heading || titleCase(slug);
  const list = s => s ? s.split(/,(?![^()]*\))/).map(x => x.trim()).filter(Boolean) : [];

  let body = text
    .replace(/^(skills|tools|date|display_title|summary):\s*.*$/gim, "")
    .replace(/^\*\*(LAB|WRITEUP|CVE REPORT)\*\*\s*$/gim, "")
    .replace(/^(\*\*[A-Z][A-Z &-]*\*\*)((?: · [^\n]*)?)$/gm, (line, kind, rest) =>
      [kind, ...rest.split(" · ").slice(1).filter(p => !DATE_PART.test(p.trim()))].join(" · "));
  if (heading) body = body.replace(new RegExp(`^#\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m"), "");
  let html = String(md.processSync(body)).replace(/(<img[^>]*\ssrc=")media\//g, "$1/media/");
  // a title repeated as the first bold line (converted Word files) is dropped, it is the <h1> already
  html = html.replace(/^\s*<p><strong>([\s\S]*?)<\/strong>\s*<\/p>/, (m, b) => (plain(b).toLowerCase() === title.toLowerCase() ? "" : m));

  const words = plain(html).split(" ");
  const summary = field("summary") || (plain(html).split(/(?<=[.!?])\s+/).find(s => s.length > 60 && !/^(severity|status|mitre)\b/i.test(s)) || "").slice(0, 220);
  return {
    title, area, group, slug, summary,
    skills: list(field("skills")), tools: list(field("tools")),
    techniques: [...new Set((text.match(/\bT1\d{3}(?:\.\d{3})?\b/g) || []))].sort(),
    readTime: Math.max(1, Math.round(words.length / 220)),
    html,
    path: `/${area}${group ? `/${group}` : ""}/${slug}`,
  };
}

function readSigma(file, contentDir) {
  const yaml = readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
  const top = key => yaml.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^['"]|['"]$/g, "") || "";
  const slug = file.split(sep).pop().replace(/\.ya?ml$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const title = top("title") || slug;
  const description = top("description");
  return {
    title, area: "detection-engineering", group: "sigma-rules", slug, summary: description,
    skills: ["Sigma Rule Writing", "Detection Engineering"], tools: ["Sigma"],
    techniques: [...new Set((yaml.match(/\bt1\d{3}(?:\.\d{3})?\b/gi) || []).map(t => t.toUpperCase()))].sort(),
    readTime: 1,
    html: `${description ? `<p>${esc(description)}</p>` : ""}<h2>Rule</h2><pre><code>${esc(yaml.trim())}</code></pre>`,
    path: `/detection-engineering/sigma-rules/${slug}`,
  };
}

// ── page building ──
function page(template, { path, title, description, body, site }) {
  const full = title ? `${title} · ${SITE_TITLE}` : SITE_TITLE;
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(full)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(full)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(description)}$2`);
  const head = [
    site ? `<link rel="canonical" href="${esc(site + (path === "/" ? "/" : path))}" />` : "",
    // the app draws the page when JavaScript runs; the plain copy below is for readers that don't run it
    `<script>document.documentElement.classList.add("js")</script>`,
    `<style>.js #static-page{display:none}#static-page{max-width:760px;margin:0 auto;padding:32px 20px;font:16px/1.6 system-ui,sans-serif}#static-page img{max-width:100%;height:auto}#static-page pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>`,
  ].filter(Boolean).join("\n    ");
  html = html.replace("</head>", `    ${head}\n  </head>`);
  return html.replace('<div id="root"></div>', `<div id="root"><div id="static-page">\n${body}\n</div></div>`);
}

const nav = `<nav><a href="/">Home</a> · <a href="/write-ups">All write-ups</a> · <a href="/attack">MITRE ATT&amp;CK coverage</a></nav>`;
const footer = `<footer><p>${LINKS.map(([n, h]) => `<a href="${h}">${n}</a>`).join(" · ")}</p></footer>`;
const item = w => `<li><a href="${w.path}">${esc(w.title)}</a>${w.summary ? ` – ${esc(w.summary)}` : ""}</li>`;

export function writeStaticPages({ root = process.cwd(), outDir = "dist", site = (process.env.URL || "").replace(/\/$/, "") } = {}) {
  const dist = resolve(root, outDir);
  const template = readFileSync(join(dist, "index.html"), "utf8");
  const contentDir = join(root, "content");
  const { areas, groupDesc } = readMeta(root);
  const files = walk(contentDir);
  const writeups = [
    ...files.filter(f => f.endsWith(".md")).map(f => readWriteup(f, contentDir)),
    ...files.filter(f => /sigma-rules/.test(f) && /\.ya?ml$/i.test(f)).map(f => readSigma(f, contentDir)),
  ].sort((a, b) => a.path.localeCompare(b.path));
  const areaOf = Object.fromEntries(areas.map(a => [a.slug, a]));
  const inArea = slug => writeups.filter(w => w.area === slug);
  const groupsOf = a => [...new Set(inArea(a.slug).map(w => w.group).filter(Boolean))]
    .sort((x, y) => (a.groups.indexOf(x) + 1 || 99) - (a.groups.indexOf(y) + 1 || 99) || x.localeCompare(y));

  const out = [];
  const emit = (path, title, description, body) => {
    const file = path === "/" ? join(dist, "index.html") : join(dist, ...path.split("/").filter(Boolean)) + ".html";
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, page(template, { path, title, description, body: `${nav}\n${body}\n${footer}`, site }));
    out.push(path);
  };

  const areaList = (level = "h2") => areas.filter(a => inArea(a.slug).length).map(a => {
    const loose = inArea(a.slug).filter(w => !w.group);
    return `<section><${level}><a href="/${a.slug}">${esc(a.label)}</a></${level}>${a.desc ? `<p>${esc(a.desc)}</p>` : ""}
${groupsOf(a).map(g => `<h3><a href="/${a.slug}/${g}">${esc(titleCase(g))}</a></h3><ul>${inArea(a.slug).filter(w => w.group === g).map(item).join("")}</ul>`).join("\n")}
${loose.length ? `<ul>${loose.map(item).join("")}</ul>` : ""}</section>`;
  }).join("\n");

  // home and the write-ups folder
  const homeDesc = "Security investigations, detection engineering and home-lab write-ups by Aparnaa Mahalaxmi Arulljothi, SOC analyst. Mapped to MITRE ATT&CK.";
  emit("/", "", homeDesc, `<h1>${esc(NAME)} · SOC Analyst Journal</h1>\n${INTRO.map(p => `<p>${esc(p)}</p>`).join("\n")}\n<p>${writeups.length} write-ups across ${areas.filter(a => inArea(a.slug).length).length} areas of practice.</p>\n<h2>Write-ups</h2>\n${areaList("h3")}`);
  emit("/write-ups", "Write-ups", `Every write-up by ${NAME}, grouped by area of practice.`, `<h1>Write-ups</h1>\n<p>Every write-up, grouped by area of practice.</p>\n${areaList()}`);

  // areas and their subfolders
  for (const a of areas) {
    const list = inArea(a.slug);
    if (!list.length) continue;
    const loose = list.filter(w => !w.group);
    emit(`/${a.slug}`, a.label, a.desc || `${a.label} write-ups`, `<h1>${esc(a.label)}</h1>\n${a.desc ? `<p>${esc(a.desc)}</p>` : ""}
${groupsOf(a).map(g => `<h2><a href="/${a.slug}/${g}">${esc(titleCase(g))}</a></h2>${groupDesc[g] ? `<p>${esc(groupDesc[g])}</p>` : ""}<ul>${list.filter(w => w.group === g).map(item).join("")}</ul>`).join("\n")}
${loose.length ? `<ul>${loose.map(item).join("")}</ul>` : ""}`);
    for (const g of groupsOf(a)) {
      emit(`/${a.slug}/${g}`, `${titleCase(g)} · ${a.label}`, groupDesc[g] || `${titleCase(g)} write-ups`,
        `<p><a href="/${a.slug}">← ${esc(a.label)}</a></p>\n<h1>${esc(titleCase(g))}</h1>\n${groupDesc[g] ? `<p>${esc(groupDesc[g])}</p>` : ""}\n<ul>${list.filter(w => w.group === g).map(item).join("")}</ul>`);
    }
  }

  // every write-up, in full
  for (const w of writeups) {
    const a = areaOf[w.area];
    const back = w.group ? `<a href="/${w.area}">${esc(a?.label || titleCase(w.area))}</a> / <a href="/${w.area}/${w.group}">${esc(titleCase(w.group))}</a>` : `<a href="/${w.area}">${esc(a?.label || titleCase(w.area))}</a>`;
    emit(w.path, w.title, w.summary || `${w.title}, a write-up by ${NAME}.`, `<p>${back}</p>
<article>
<h1>${esc(w.title)}</h1>
<p>By ${esc(NAME)} · ${w.readTime} min read</p>
${w.skills.length ? `<p><strong>Skills:</strong> ${w.skills.map(esc).join(", ")}</p>` : ""}
${w.tools.length ? `<p><strong>Tools:</strong> ${w.tools.map(esc).join(", ")}</p>` : ""}
${w.techniques.length ? `<p><strong>MITRE ATT&amp;CK:</strong> ${w.techniques.join(", ")}</p>` : ""}
${w.html}
</article>`);
  }

  // ATT&CK coverage
  let names = {};
  try { names = JSON.parse(readFileSync(join(root, "src/attack/enterprise.json"), "utf8")).techniques || {}; } catch { /* names are optional */ }
  const byTech = {};
  for (const w of writeups) for (const t of w.techniques) (byTech[t] ||= []).push(w);
  const techName = t => (t.includes(".") && names[t.split(".")[0]] ? `${names[t.split(".")[0]].n}: ` : "") + (names[t]?.n || "");
  emit("/attack", "MITRE ATT&CK coverage", `The MITRE ATT&CK techniques covered in ${NAME}'s write-ups.`, `<h1>MITRE ATT&amp;CK coverage</h1>
<p>${Object.keys(byTech).length} techniques and sub-techniques covered across ${new Set(Object.values(byTech).flat().map(w => w.path)).size} write-ups.</p>
<ul>${Object.keys(byTech).sort().map(t => `<li><strong>${t}</strong> ${esc(techName(t))}: ${byTech[t].map(w => `<a href="${w.path}">${esc(w.title)}</a>`).join(", ")}</li>`).join("")}</ul>
<p>MITRE ATT&amp;CK® is a registered trademark of The MITRE Corporation.</p>`);

  // llms.txt: a short plain index for AI tools
  const abs = p => (site ? site + p : p);
  writeFileSync(join(dist, "llms.txt"), [
    `# ${SITE_TITLE}`, "", `> ${homeDesc}`, "", ...INTRO, "",
    ...areas.filter(a => inArea(a.slug).length).flatMap(a => [`## ${a.label}`, "", ...(a.desc ? [a.desc, ""] : []),
      ...inArea(a.slug).map(w => `- [${w.title}](${abs(w.path)})${w.summary ? `: ${w.summary}` : ""}`), ""]),
    "## More", "", `- [MITRE ATT&CK coverage](${abs("/attack")})`, ...LINKS.map(([n, h]) => `- [${n}](${h})`), "",
  ].join("\n"));

  // sitemap and robots need the site's full address, which Netlify provides as URL
  if (site) {
    writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${out.map(p => `  <url><loc>${esc(site + p)}</loc></url>`).join("\n")}\n</urlset>\n`);
    if (!existsSync(join(root, "public/robots.txt"))) writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
  }
  return out;
}
