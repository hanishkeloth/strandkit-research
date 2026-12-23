# When stripes look like hair

**Hanish Keloth** · StrandKit Research · 23 December 2026

[Watch with the transcript](https://hanishkeloth.github.io/strandkit-research/film/) · [One-page PDF](brief.pdf) · [Inspect the case](https://hanishkeloth.github.io/strandkit-research/explore/#B070/box/Flat/6217/error) · [Preprint DOI](https://doi.org/10.5281/zenodo.25569109)

A procedural 3D lock of hair introduces a question. How often does a hair mask select a striped object that covers the hair? The illustration is separate from the experiment. The flat and striped panels use one synthetic portrait, B070, the Flat refiner and seed 6217. Both rectangles have 3,438 measured interior pixels. The model labeled 12 pixels as hair on the solid rectangle and 2,947 on the striped one.

The film then switches to means over 103 synthetic adult portraits and three matched seeds. The share of the patch mislabeled as hair rose from 1.78% to 60.26%. The widescreen film also compares the Flat and Mixed training recipes. These results do not establish camera accuracy. The [AI-assisted technical preprint](../paper/strandkit.pdf) describes the methods and limitations. It has not been peer reviewed.

## Watch or present

| File | Contents |
| --- | --- |
| [Widescreen](strandkit-wide.mp4) | 27 s, 1920 × 1080, 30 fps |
| [Vertical](strandkit-portrait.mp4) | 19 s, 1080 × 1920, 30 fps |
| [Brief](brief.pdf) | A4 handout with one portrait, the aggregate chart and a QR code to the interactive example |
| [Description track](descriptions.vtt) | English visual descriptions for the widescreen version |

The two MP4s use H.264 and an original stereo instrumental score. Text is on screen. For an offline presentation, download the single HTML file from the [data page](https://hanishkeloth.github.io/strandkit-research/data/).

## Rebuild the films

Use Node.js 22.12 or newer, npm, Chromium for Playwright and FFmpeg with libx264 and AAC. Start in the repository root. Installation downloads the pinned packages and browser if needed. The preview and render steps use a local server on a temporary loopback port.

```sh
cd film/source
npm ci --ignore-scripts
npx playwright install chromium
npm test
npm run render
```

The tests write sample frames to `source/proofs/` inside the film folder. The render writes the two movies to `film/rendered/`, keeping the published copies intact. Font availability, graphics drivers and encoder versions can affect rendering. The scene uses Three.js geometry and shaders. [The audio generator](source/soundtrack.mjs) makes the soundtrack locally.

The four study images and [score file](source/plates/scores.json) are included. To recreate them with CPU inference, run `npm run inputs` from `film/source` in a scratch checkout. This updates the files in `plates/`. It checks the case against the measurements from [the paired experiment](../research/mixed.json). The root `npm test` also checks the numbers in the film against the published study.

## Rebuild the handout

Use the Python environment from [the paper instructions](../paper/README.md). From the repository root run the following command.

```sh
python film/source/brief.py
```

The script reads the four study images and the [8,240 measurements](../data/occlusion.csv) and writes `film/rendered/StrandKit-Brief.pdf`. It computes each model's rates by averaging seeds for each portrait first. Base has one observation per portrait and object. The print layout uses Georgia and Arial when present and otherwise falls back to Times and Helvetica.

## Reuse

Original source code is available under [Apache 2.0](../LICENSE). The research figures, brief and study data are available under [CC BY 4.0](../LICENSE-CC-BY-4.0.txt) to the extent applicable. Credit Hanish Keloth, link to the source and indicate changes. See [study data](../DATA.md) and [third-party notices](../THIRD_PARTY.md).

The optional renderer uses [Three.js](https://github.com/mrdoob/three.js/blob/r181/LICENSE), [Canvas](https://github.com/Brooooooklyn/canvas), [Playwright](https://github.com/microsoft/playwright) and an installed [FFmpeg](https://ffmpeg.org/legal.html). The handout uses ReportLab and Pillow. These tools are installed separately.
