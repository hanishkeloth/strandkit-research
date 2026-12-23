# Hair mask refinement under occlusion

Hanish Keloth · 23 December 2026 · Technical preprint 01

Read the [PDF](strandkit.pdf) or the [HTML version](https://hanishkeloth.github.io/strandkit-research/paper/). A [BibTeX entry](citation.bib) and [CITATION.cff](../CITATION.cff) are included. The work has no assigned DOI and has not been peer reviewed.

## Rebuild

Use a separate Python 3.12 environment for typesetting. From the repository root run

```sh
python3 -m venv .paper-env
.paper-env/bin/python -m pip install -r paper/requirements.txt
npm run verify
node paper/figures.mjs
.paper-env/bin/python paper/build.py
```

The versioned PNGs are generated from actual study frames and model outputs. The figure generator checks their scores against the saved rows. The typesetter uses built-in fonts, the issue date and the same text and measurements for PDF and HTML. No network calls occur during typesetting. A local draft can be generated with `python paper/build.py runs/strandkit.pdf --draft`. The accompanying HTML uses the stylesheet and figure directory in this folder.

The paper, illustrations and project data are available under [CC BY 4.0](../LICENSE-CC-BY-4.0.txt). The source code that builds them uses [Apache 2.0](../LICENSE).
