# Knowledge graph: saved original

This folder is a frozen copy of the home page's Obsidian-style knowledge graph,
taken on 2026-12-06 before trying out any new graph ideas. Nothing here is
imported by the site; it only exists so the original can always be restored.

| File | What it is |
|---|---|
| `graph-code.jsx` | Everything from `// ── Knowledge Graph ──` up to (not including) `function HomePage(` in `src/main.jsx`: the colours, label aliases, graph builder, and the `KnowledgeGraphReference` component the home page renders. |
| `graph-styles.css` | The `/* ── Knowledge graph section ── */` block of `src/styles.css`, up to the `/* ── Home grid ── */` comment. |
| `check.py` | Tells you whether the live site still uses the original. |

The home page mounts it in `HomePage` in `src/main.jsx`:

```jsx
      <section className="graph-section">
        <KnowledgeGraphReference />
      </section>
```

## Restoring the original

1. In `src/main.jsx`, replace everything from `// ── Knowledge Graph ──` up to
   `function HomePage(` with the contents of `graph-code.jsx`.
2. In `src/styles.css`, replace the block from `/* ── Knowledge graph section ── */`
   up to `/* ── Home grid (featured + latest) ── */` with `graph-styles.css`.
3. Make sure `HomePage` mounts `<KnowledgeGraphReference />` as shown above, and
   remove any experimental graph files.
4. Run `python graph-original/check.py`: all three lines should say `True`.

Do not edit the files in this folder.
