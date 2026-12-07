// Saves a copy of each repo in src/repos.js to src/repos/<name>.json.
// The site shows this copy instantly and whenever GitHub can't be reached.
// Run after adding a repo:  npm run save-repos
import { mkdir, writeFile } from "node:fs/promises";
import { GITHUB_USER, REPOS } from "../src/repos.js";
import { fetchRepo } from "../src/repoData.js";

await mkdir("src/repos", { recursive: true });
for (const { name } of REPOS) {
  const data = await fetchRepo(GITHUB_USER, name);
  if (!data.readmeHtml || !data.files) {
    console.error(`${name}: GitHub didn't return everything, kept the old copy`);
    process.exitCode = 1;
    continue;
  }
  await writeFile(`src/repos/${name}.json`, JSON.stringify(data, null, 1) + "\n");
  console.log(`${name}: saved`);
}
