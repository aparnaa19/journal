// GitHub repos shown under "Projects & Code" on the homepage.
// To add one, copy a block below and change the values. Order here = order on the page.
// After adding one, run "npm run save-repos" to store the copy shown when GitHub is unreachable.
//   updated  -> saved copy; refreshed from GitHub when possible
//   preview  -> optional code box, quoting lines of a file at a fixed commit
export const GITHUB_USER = "aparnaa19";

export const REPOS = [
  {
    name: "sigma-cheatsheet",
    title: "Mirror of my GitHub",
    updated: "2026-11-05",
    preview: {
      file: "README.md",
      commit: "4a1142a",
      firstLine: 402,
      code: `title: SSH Brute Force - Many Failures from One IP
correlation:
  type: event_count
  rules: [ssh_failed_password]
  group-by: [src_ip]
  timespan: 5m
  condition:
    gte: 10
tags: [attack.credential_access, attack.t1110.001]
level: high`,
    },
  },
];
