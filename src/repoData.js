// Reads everything the repo page shows from GitHub's public API.
// Used by the site (live data) and by scripts/save-repos.mjs (saved copy).

const API = "https://api.github.com/repos";
const MAX_FILES_WITH_COMMITS = 8; // GitHub allows 60 anonymous requests an hour

async function get(url, accept = "application/vnd.github+json") {
  const res = await fetch(url, { headers: { Accept: accept } });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res;
}

const json = async url => (await get(url)).json();

// With per_page=1, the number of the last page is the number of items.
async function count(url) {
  const res = await get(`${url}?per_page=1`);
  const last = res.headers.get("link")?.match(/[?&]page=(\d+)>; rel="last"/)?.[1];
  const items = await res.json();
  return { total: last ? Number(last) : items.length, first: items[0] };
}

const commitInfo = c => c && {
  sha: c.sha,
  message: c.commit.message.split("\n")[0],
  date: c.commit.committer.date,
  login: c.author?.login || c.commit.author.name,
  avatar: c.author?.avatar_url || "",
};

// Anything GitHub doesn't return is left out, so the saved copy fills the gap.
export async function fetchRepo(user, name) {
  const base = `${API}/${user}/${name}`;
  const ok = p => p.catch(() => undefined);

  const [repo, contents, commits, branches, tags, contributors, languages, readmeHtml] = await Promise.all([
    ok(json(base)),
    ok(json(`${base}/contents`)),
    ok(count(`${base}/commits`)),
    ok(count(`${base}/branches`)),
    ok(count(`${base}/tags`)),
    ok(json(`${base}/contributors?per_page=12`)),
    ok(json(`${base}/languages`)),
    ok(get(`${base}/readme`, "application/vnd.github.html").then(r => r.text())),
  ]);

  let files;
  if (Array.isArray(contents)) {
    files = contents
      .map(f => ({ name: f.name, type: f.type }))
      .sort((a, b) => (a.type === "dir" ? 0 : 1) - (b.type === "dir" ? 0 : 1) || a.name.localeCompare(b.name));
    if (files.length <= MAX_FILES_WITH_COMMITS) {
      await Promise.all(files.map(async f => {
        const list = await ok(json(`${base}/commits?per_page=1&path=${encodeURIComponent(f.name)}`));
        f.commit = commitInfo(list?.[0]);
      }));
    }
  }

  const data = {
    description: repo && (repo.description || ""),
    topics: repo?.topics,
    homepage: repo && (repo.homepage || ""),
    license: repo && (repo.license?.name || ""),
    stars: repo?.stargazers_count,
    watching: repo?.subscribers_count,
    forks: repo?.forks_count,
    branch: repo?.default_branch,
    avatar: repo?.owner?.avatar_url,
    commitCount: commits?.total,
    lastCommit: commitInfo(commits?.first),
    branches: branches?.total,
    tags: tags?.total,
    contributors: Array.isArray(contributors) ? contributors.map(c => ({ login: c.login, avatar: c.avatar_url })) : undefined,
    languages,
    files,
    readmeHtml,
  };
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}
