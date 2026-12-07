import { execSync } from "node:child_process";

// Date each write-up first appeared in git, for the ATT&CK coverage timeline.
// Files not committed yet count as today.
function contentDates() {
  const id = "virtual:content-dates";
  const git = cmd => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

  function read() {
    const dates = {};
    try {
      // Hosts that clone only the latest commit would date everything as today
      if (git("git rev-parse --is-shallow-repository").trim() === "true") git("git fetch --unshallow --quiet");
    } catch { /* keep what we have */ }
    try {
      // Oldest commit first. A moved or renamed file keeps the date it was first added.
      let date = "";
      const log = git("git log --reverse --find-renames --name-status --diff-filter=AR --format=@%ad --date=short -- content");
      for (const line of log.split("\n")) {
        if (line.startsWith("@")) { date = line.slice(1); continue; }
        const [status, from, to] = line.split("\t");
        if (status === "A") dates[from] ??= date;
        else if (status?.startsWith("R")) dates[to] = dates[from] ?? date;
      }
      // Moves made but not committed yet
      for (const line of git("git status --porcelain -- content").split("\n")) {
        const m = line.match(/^R. (.+) -> (.+)$/);
        if (m) dates[m[2].replace(/^"|"$/g, "")] = dates[m[1].replace(/^"|"$/g, "")];
      }
    } catch { /* no git: everything counts as today */ }
    return dates;
  }

  return {
    name: "content-dates",
    resolveId: source => (source === id ? "\0" + id : null),
    load: file => (file === "\0" + id ? `export default ${JSON.stringify(read())};` : null),
  };
}

export default {
  base: "/",
  plugins: [contentDates()],
};
