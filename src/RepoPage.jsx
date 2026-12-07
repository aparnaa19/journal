// A copy of a GitHub repo page: header, file list, README and About panel.
// Loaded only when someone opens a project, so it doesn't slow the rest of the site.
import React, { useEffect, useMemo, useRef, useState } from "react";
import "github-markdown-css/github-markdown-dark-dimmed.css";
import "./repo-page.css";
import { GITHUB_USER } from "./repos.js";
import { fetchRepo } from "./repoData.js";
import { ICONS } from "./repoIcons.js";

const snapshots = import.meta.glob("./repos/*.json", { import: "default", eager: true });

const LANGUAGE_COLORS = {
  Python: "#3572A5", JavaScript: "#f1e05a", TypeScript: "#3178c6", HTML: "#e34c26", CSS: "#663399",
  Shell: "#89e051", PowerShell: "#012456", Go: "#00ADD8", Java: "#b07219", C: "#555555", "C++": "#f34b7d",
  "C#": "#178600", Rust: "#dea584", YARA: "#220000", "Jupyter Notebook": "#DA5B0B", Dockerfile: "#384d54",
};

function Icon({ name, size = 16, className = "" }) {
  return (
    <svg className={`gh-icon ${className}`} width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {ICONS[name].map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

function useRepo(name) {
  const [data, setData] = useState(() => ({ ...snapshots[`./repos/${name}.json`] }));

  useEffect(() => {
    let cancelled = false;
    const key = `repo-page:${name}`;
    const apply = d => { if (!cancelled) setData(old => ({ ...old, ...d })); };
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved) { apply(saved); return; }
    } catch { /* storage unavailable: just fetch */ }
    fetchRepo(GITHUB_USER, name).then(d => {
      apply(d);
      if (!d.readmeHtml) return;
      try { sessionStorage.setItem(key, JSON.stringify(d)); } catch { /* ignore */ }
    }).catch(() => { /* keep the saved copy */ });
    return () => { cancelled = true; };
  }, [name]);

  return data;
}

const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);

// ── README ───────────────────────────────────────────────

const looseId = s => s.toLowerCase().replace(/^user-content-/, "").replace(/-+/g, "-");

// GitHub's own HTML, with relative links made absolute and diagrams/code prepared.
function prepareReadme(html, name) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const article = doc.querySelector("article") || doc.body;
  const repo = `https://github.com/${GITHUB_USER}/${name}`;
  const relative = url => url && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);
  const clean = url => url.replace(/^(\.?\/)+/, "");
  const diagrams = [];

  article.querySelectorAll("img").forEach(img => {
    const src = img.getAttribute("src");
    if (src?.startsWith("/")) img.setAttribute("src", `https://github.com${src}`);
    else if (relative(src)) img.setAttribute("src", `https://raw.githubusercontent.com/${GITHUB_USER}/${name}/HEAD/${clean(src)}`);
  });
  article.querySelectorAll("a[href]").forEach(a => {
    const href = a.getAttribute("href");
    if (href.startsWith("#")) return;
    if (href.startsWith("/")) a.setAttribute("href", `https://github.com${href}`);
    else if (relative(href)) a.setAttribute("href", `${repo}/blob/HEAD/${clean(href)}`);
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  });
  article.querySelectorAll('section[data-type="mermaid"]').forEach(section => {
    const code = section.querySelector("pre")?.textContent || "";
    const slot = doc.createElement("div");
    slot.className = "gh-mermaid";
    slot.dataset.diagram = diagrams.push(code) - 1;
    section.replaceWith(slot);
  });
  article.querySelectorAll("div.highlight, :scope > pre").forEach(block => {
    const wrap = doc.createElement("div");
    wrap.className = "gh-code";
    block.replaceWith(wrap);
    wrap.append(block);
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "gh-copy";
    button.setAttribute("aria-label", "Copy");
    button.innerHTML = iconHtml("copy");
    wrap.append(button);
  });

  return { html: article.innerHTML, diagrams };
}

function iconHtml(name) {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ICONS[name].map(d => `<path d="${d}"/>`).join("")}</svg>`;
}

let mermaidReady;
function loadMermaid() {
  mermaidReady ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "dark" });
    return mermaid;
  });
  return mermaidReady;
}

let diagramCount = 0;

function Readme({ html, name }) {
  const ref = useRef(null);
  const ready = useMemo(() => prepareReadme(html, name), [html, name]);

  useEffect(() => {
    let cancelled = false;
    if (ready.diagrams.length === 0) return;
    (async () => {
      const mermaid = await loadMermaid().catch(() => null);
      for (const [i, code] of ready.diagrams.entries()) {
        if (cancelled) return;
        const slot = ref.current?.querySelector(`[data-diagram="${i}"]`);
        if (!slot) continue;
        const id = `gh-mermaid-${++diagramCount}`;
        try {
          const { svg } = await mermaid.render(id, code);
          if (!cancelled) slot.innerHTML = svg;
        } catch {
          document.getElementById(`d${id}`)?.remove();
          const pre = document.createElement("pre");
          pre.textContent = code;
          slot.replaceChildren(pre);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [ready]);

  function handleClick(e) {
    const copy = e.target.closest(".gh-copy");
    if (copy) {
      const text = copy.parentElement.querySelector("pre")?.textContent || "";
      navigator.clipboard?.writeText(text).then(() => {
        copy.innerHTML = iconHtml("check");
        copy.classList.add("copied");
        setTimeout(() => { copy.innerHTML = iconHtml("copy"); copy.classList.remove("copied"); }, 2000);
      }).catch(() => {});
      return;
    }
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;
    e.preventDefault();
    const wanted = looseId(decodeURIComponent(link.getAttribute("href").slice(1)));
    const target = [...ref.current.querySelectorAll('[id^="user-content-"]')].find(el => looseId(el.id) === wanted);
    (target?.closest(".markdown-heading") || target)?.scrollIntoView();
  }

  return <article className="markdown-body" ref={ref} onClick={handleClick} dangerouslySetInnerHTML={{ __html: ready.html }} />;
}

// ── Page ─────────────────────────────────────────────────

export default function RepoPage({ repo, navigateTo }) {
  const { name } = repo;
  const d = useRepo(name);
  const url = `https://github.com/${GITHUB_USER}/${name}`;
  const branch = d.branch || "main";
  const ext = { target: "_blank", rel: "noopener noreferrer" };

  const languages = Object.entries(d.languages || {});
  const bytes = languages.reduce((s, [, n]) => s + n, 0);

  return (
    <div className="gh">
      <div className="gh-note">
        <button type="button" onClick={() => navigateTo("/")}>← Back to portfolio</button>
        <span>Live copy of <a href={url} {...ext}>github.com/{GITHUB_USER}/{name}</a></span>
      </div>

      <div className="gh-frame">
        <div className="gh-body">
          <div className="gh-head">
            <div className="gh-name">
              {d.avatar && <img src={d.avatar} alt="" width="24" height="24" />}
              <h1><a href={url} {...ext}>{name}</a></h1>
              <span className="gh-badge">Public</span>
            </div>
            <div className="gh-actions">
              <a className="gh-btn" href={`${url}/watchers`} {...ext}><Icon name="eye" />Watch <b>{d.watching ?? 0}</b></a>
              <a className="gh-btn" href={`${url}/forks`} {...ext}><Icon name="repo-forked" />Fork <b>{d.forks ?? 0}</b></a>
              <a className="gh-btn" href={`${url}/stargazers`} {...ext}><Icon name="star" />Star <b>{d.stars ?? 0}</b></a>
            </div>
          </div>

          <div className="gh-grid">
            <div className="gh-main">
              <div className="gh-bar">
                <a className="gh-btn" href={`${url}/tree/${branch}`} {...ext}><Icon name="git-branch" />{branch}<Icon name="triangle-down" /></a>
                <a className="gh-stat" href={`${url}/branches`} {...ext}><Icon name="git-branch" /><b>{d.branches ?? 1}</b> {plural(d.branches ?? 1, "Branch", "Branches")}</a>
                <a className="gh-stat" href={`${url}/tags`} {...ext}><Icon name="tag" /><b>{d.tags ?? 0}</b> {plural(d.tags ?? 0, "Tag")}</a>
                <a className="gh-btn gh-btn-code" href={url} {...ext}><Icon name="code" />Code<Icon name="triangle-down" /></a>
              </div>

              {d.files && (
                <div className="gh-box gh-files">
                  <div className="gh-commit">
                    {d.lastCommit && <>
                      {d.lastCommit.avatar && <img src={d.lastCommit.avatar} alt="" width="20" height="20" />}
                      <a href={`https://github.com/${d.lastCommit.login}`} {...ext}><b>{d.lastCommit.login}</b></a>
                      <a className="gh-muted gh-clip" href={`${url}/commit/${d.lastCommit.sha}`} {...ext}>{d.lastCommit.message}</a>
                      <span className="gh-commit-right">
                        <span className="gh-muted gh-sha">{d.lastCommit.sha.slice(0, 7)}</span>
                        <a href={`${url}/commits/${branch}`} {...ext}><Icon name="history" /><b>{d.commitCount} {plural(d.commitCount, "Commit")}</b></a>
                      </span>
                    </>}
                  </div>
                  {d.files.map(f => (
                    <div className="gh-file" key={f.name}>
                      <a className="gh-clip" href={`${url}/${f.type === "dir" ? "tree" : "blob"}/${branch}/${f.name}`} {...ext}>
                        <Icon name={f.type === "dir" ? "file-directory-fill" : "file"} className={f.type} />{f.name}
                      </a>
                      <span className="gh-muted gh-clip">{f.commit?.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="gh-box gh-readme">
                <div className="gh-readme-tab"><span><Icon name="book" />README</span></div>
                <div className="gh-readme-body">
                  {d.readmeHtml
                    ? <Readme html={d.readmeHtml} name={name} />
                    : <p className="gh-muted">Loading README… You can also <a href={url} {...ext}>read it on GitHub</a>.</p>}
                </div>
              </div>
            </div>

            <aside className="gh-side">
              <section>
                <h2>About</h2>
                {d.description && <p>{d.description}</p>}
                {d.homepage && <p className="gh-home"><Icon name="link" /><a href={d.homepage} {...ext}>{d.homepage.replace(/^https?:\/\//, "")}</a></p>}
                {d.topics?.length > 0 && (
                  <div className="gh-topics">
                    {d.topics.map(t => <a key={t} href={`https://github.com/topics/${t}`} {...ext}>{t}</a>)}
                  </div>
                )}
                <ul>
                  <li><a href={`${url}#readme`} {...ext}><Icon name="book" />Readme</a></li>
                  {d.license && <li><Icon name="shield" />{d.license}</li>}
                  <li><a href={`${url}/activity`} {...ext}><Icon name="pulse" />Activity</a></li>
                  <li><a href={`${url}/stargazers`} {...ext}><Icon name="star" /><b>{d.stars ?? 0}</b> {plural(d.stars ?? 0, "star")}</a></li>
                  <li><a href={`${url}/watchers`} {...ext}><Icon name="eye" /><b>{d.watching ?? 0}</b> watching</a></li>
                  <li><a href={`${url}/forks`} {...ext}><Icon name="repo-forked" /><b>{d.forks ?? 0}</b> {plural(d.forks ?? 0, "fork")}</a></li>
                </ul>
              </section>
              {d.contributors?.length > 0 && (
                <section>
                  <h2>Contributors <span className="gh-count">{d.contributors.length}</span></h2>
                  {d.contributors.map(c => (
                    <a className="gh-person" key={c.login} href={`https://github.com/${c.login}`} {...ext}>
                      <img src={c.avatar} alt="" width="32" height="32" /><b>{c.login}</b>
                    </a>
                  ))}
                </section>
              )}
              {languages.length > 0 && (
                <section>
                  <h2>Languages</h2>
                  <div className="gh-langbar">
                    {languages.map(([l, n]) => <span key={l} style={{ width: `${(n / bytes) * 100}%`, background: LANGUAGE_COLORS[l] || "#9198a1" }} />)}
                  </div>
                  <ul className="gh-langs">
                    {languages.map(([l, n]) => (
                      <li key={l}><i style={{ background: LANGUAGE_COLORS[l] || "#9198a1" }} /><b>{l}</b> {((n / bytes) * 100).toFixed(1)}%</li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
