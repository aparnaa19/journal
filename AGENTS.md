# Notes for AI agents working on this repo

## Never delete the original knowledge graph

The home page's original knowledge graph (the dark, Obsidian-style map of tools and skills) must
**never be deleted, rewritten or "cleaned up"**, even though it is not shown on the site right now.
It was made for the owner as a gift, and the owner wants to keep it so it can be brought back any time.

What belongs to it, and must stay in the code exactly as it is:

- `src/main.jsx`: everything from `// ── Knowledge Graph ──` up to `function HomePage(`
  (the colours, label aliases, graph builder and the `KnowledgeGraphReference` component).
- `src/main.jsx`: the `SHOW_ORIGINAL_GRAPH` switch near the top, and the
  `<section className="graph-section"><KnowledgeGraphReference /></section>` mount in `HomePage`.
- `src/styles.css`: the `/* ── Knowledge graph section ── */` block.
- `graph-original/`: a frozen copy of all of the above, with `check.py` and a README on restoring it.
  Never edit these files.

It is hidden only because `SHOW_ORIGINAL_GRAPH` is `false`. The code may look unused; it is not dead
code. Do not remove it, do not remove the switch, and do not let tidy-up, lint or "remove unused
code" work touch it.

**To show it again:** set `const SHOW_ORIGINAL_GRAPH = true;` in `src/main.jsx`.

After any change to `src/main.jsx` or `src/styles.css`, run `python graph-original/check.py`.
All three lines must print `True`.

The "Knowledge Brain" graph (`src/GlobeGraph.jsx`, `src/graphify/`) is a separate, newer graph.
Changing it does not touch the original.
