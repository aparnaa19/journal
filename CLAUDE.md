@AGENTS.md

## The original knowledge graph: hidden, never deleted

The original knowledge graph (`KnowledgeGraphReference` in `src/main.jsx`, its styles in
`src/styles.css`, and the frozen copy in `graph-original/`) must never be deleted or changed. It is
hidden from the site only by `const SHOW_ORIGINAL_GRAPH = false;` in `src/main.jsx`; set it to `true`
to bring it back. Run `python graph-original/check.py` after editing `src/main.jsx` or
`src/styles.css`; all three lines must print `True`. Full notes are in `AGENTS.md`.
