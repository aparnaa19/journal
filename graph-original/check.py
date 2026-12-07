# Confirms the live knowledge graph still matches the saved original.
# Run from the repo root:  python graph-original/check.py
import os
here = os.path.dirname(os.path.abspath(__file__))
read = lambda p: open(p, encoding="utf8").read().replace("\r\n", "\n")
main, styles = read("src/main.jsx"), read("src/styles.css")
code, css = read(os.path.join(here, "graph-code.jsx")), read(os.path.join(here, "graph-styles.css"))
print("graph code in src/main.jsx matches original:", code.rstrip("\n") in main)
print("graph styles in src/styles.css match original:", css.rstrip("\n") in styles)
print("graph mounted on the home page:", '<section className="graph-section">\n        <KnowledgeGraphReference />\n      </section>' in main)
