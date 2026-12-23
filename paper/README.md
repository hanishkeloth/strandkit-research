# Hair mask refinement under occlusion

Hanish Keloth · 23 December 2026 · Technical preprint 01

Read the [PDF](strandkit.pdf) or the [HTML version](https://hanishkeloth.github.io/strandkit-research/paper/). The archived preprint is [DOI 10.5281/zenodo.25569109](https://doi.org/10.5281/zenodo.25569109). The [BibTeX entry](citation.bib), [RIS record](citation.ris) and [CITATION.cff](../CITATION.cff) cite this version. It has not been peer reviewed.

## Rebuild

Use a separate Python 3.12 environment for typesetting. From the repository root run

```sh
python3 -m venv .paper-env
.paper-env/bin/python -m pip install -r paper/requirements.txt
npm run verify
node paper/figures.mjs
.paper-env/bin/python paper/discovery.py
.paper-env/bin/python paper/build.py
npm run build:site
```

The versioned PNGs are generated from actual study frames and model outputs. The figure generator checks their scores against the saved rows. The typesetter uses built-in fonts, the issue date and the same text and measurements for PDF and HTML. No network calls occur during typesetting. A local draft can be generated with `python paper/build.py runs/strandkit.pdf --draft`. The accompanying HTML uses the stylesheet and figure directory in this folder.

The standard-library script `paper/discovery.py` exports the paired measurements to CSV, the data and publications pages, RIS citation, sitemap and metadata. The HTML companion reads the same metadata through `paper/web.py`. The checked-in social preview uses the B070 inputs. To regenerate it, install the optional `@napi-rs/canvas@1.2.1` package and run `node tools/preview.mjs` with Georgia and Arial available. Text rasterization may vary by platform.

The paper, illustrations and project data are available under [CC BY 4.0](../LICENSE-CC-BY-4.0.txt). The source code that builds them uses [Apache 2.0](../LICENSE).

The [short film and visual transcript](https://hanishkeloth.github.io/strandkit-research/film/) illustrate the B070 experiment. The two MP4s, poster and English description track are fixed media files. The discovery script checks the example, cohort and training comparison values against the frozen measurements before generating the watch page.
