# StrandKit mask explorer

[Open the explorer](https://hanishkeloth.github.io/strandkit-research/explore/) · [Study](https://doi.org/10.5281/zenodo.25569109) · [Measurements](../data/occlusion.csv)

The explorer displays 8,240 precomputed binary masks from 103 reduced synthetic adult portraits. There are eight opaque object tests and ten outputs per test. Base runs once. Standard, Flat and Mixed each use seeds 6217, 6218 and 6219. The original historical model is outside this paired comparison.

The individual images show one seed. The four rows of bars average all available seeds per method and then average the 103 portrait values. The lower plot shows the second patch’s error minus the first patch’s error, in percentage points, for each portrait. Its bars also average seeds within each portrait. A positive value means more of the second patch was mistakenly classified as hair. Neither training seeds nor pixels are extra subjects.

## Sharing a comparison

Use **Copy case link** to reproduce the current portrait, patch pair, model, seed, view and zoom on the public site. This works from the [Hugging Face Space](https://huggingface.co/spaces/Hanish/strandkit-mask-explorer) and from the offline edition. When a browser denies clipboard access the page selects the URL for manual copying.

**Save figure** creates a 1200 × 996 PNG with the two displayed images, model, counts, portrait ID, byline, license and paper DOI. A captioned figure represents one example. Cite the full study for aggregate results.

For travel or a presentation, download the single HTML file on the [data page](https://hanishkeloth.github.io/strandkit-research/data/). To build it yourself, use Node.js from the repository root.

```sh
node tools/offline.mjs
```

Open `runs/StrandKit-Offline.html` directly in a recent desktop browser. It contains the same nine mask packs, portrait previews, CSV, code and licenses. No network access is required for comparisons or exports. External research links open online. `npm run build:site` creates the same offline file under `dist/site/explore/`.

## Reproduce the display

Run `npm start` from the repository root, then open [the local page](http://127.0.0.1:8044/explore/). The app loads a CSV and one small group of masks at a time from the same origin. It uses Canvas, WebP, JavaScript modules and the browser’s DecompressionStream API. No server-side inference, camera or analytics are required. The hash in the URL records the current selection. For example, [B070, Flat training, seed 6217, enlarged errors](https://hanishkeloth.github.io/strandkit-research/explore/#B070/box/Flat/6217/error/zoom).

Each pack starts with little-endian unsigned 32-bit byte offsets. They point to alternating WebP previews and DEFLATE-compressed bit arrays for up to 12 consecutive portraits. The final offset is the file length. WebP compression occurs **after** evaluation and affects only the photographic backdrop. The patch is redrawn at the original coordinates. Each decoded bit array holds 80 planes of 512 × 512 decisions. The order is the eight entries in `conditions` followed by `transfer` taken together in [probes.js](../src/probes.js). For each object, Base comes first, followed by Standard, Flat and Mixed for each seed in ascending order. Pixel `p` is bit `p % 8` in byte `floor(p / 8)` of that plane.

Run `node --test tests/explorer.test.mjs` to independently decode and verify every mask. The test compares the interior error, exterior IoU and exterior recall with the frozen measurement for every row. The browser independently checks core counts against the CSV before showing the selected images.

To regenerate the packs, make `@napi-rs/canvas@1.2.1` available to Node.js for encoding WebP previews. Use a scratch directory, then compare the results with the checked-in files before replacing them.

```sh
npm install --no-save --package-lock=false @napi-rs/canvas@1.2.1
node tools/export-explorer.mjs runs/rebuilt-explorer
node --test tests/explorer.test.mjs
```

The exporter runs the CPU models on the original reduced study inputs and checks all 24,720 metric values before it finishes. The test uses the checked-in files. WebP and DEFLATE byte streams can vary by platform. The binary decisions and measured results are the relevant checks.

The paper, synthetic data and illustrations use [CC BY 4.0](../LICENSE-CC-BY-4.0.txt) to the extent applicable. Credit Hanish Keloth. Original code uses [Apache 2.0](../LICENSE). See the [data notes](../DATA.md) and [study protocol](../research/protocol.md) for limitations.
