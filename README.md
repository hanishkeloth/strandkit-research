# StrandKit Research

**Can a more accurate hair mask make a worse mistake?** A small CPU model recovered hair the base segmenter missed. It also painted over an opaque object. You can reproduce both results in a browser.

[**Try the demo**](https://hanishkeloth.github.io/strandkit-research/) · [Read the preprint](https://hanishkeloth.github.io/strandkit-research/paper/) · [Download the PDF](https://hanishkeloth.github.io/strandkit-research/paper/strandkit.pdf) · [Reproduce the experiments](research/README.md)

**Hanish Keloth** · Technical preprint · 23 December 2026 · [DOI 10.5281/zenodo.25569109](https://doi.org/10.5281/zenodo.25569109) · [alphaXiv AI Track](https://www.alphaxiv.org/abs/2612.hair-mask-refinement-occlusion)

[Run the striped rectangle test](https://hanishkeloth.github.io/strandkit-research/#stripes) · [Explore 8,240 measurements](https://hanishkeloth.github.io/strandkit-research/data/) · [Author and publications](https://hanishkeloth.github.io/strandkit-research/publications/)

[Watch the 27-second film or read the transcript](https://hanishkeloth.github.io/strandkit-research/film/) · [Model weights on Hugging Face](https://huggingface.co/Hanish/strandkit-hair-mask-refiner) · [Dataset on Hugging Face](https://huggingface.co/datasets/Hanish/strandkit-occlusion)

[One-page research brief with QR demo](https://hanishkeloth.github.io/strandkit-research/film/brief.pdf) · [Rebuild the 3D films and brief](film/README.md)

[**Inspect all 8,240 masks**](https://hanishkeloth.github.io/strandkit-research/explore/) · Compare paired objects, change the portrait and see which pixels were counted. The explorer uses precomputed mask decisions, with display copies of the synthetic inputs. The separate CPU demo above runs inference in your browser.

For a slide or code review, choose **Save figure** or **Copy case link** in the [Hugging Face Space](https://huggingface.co/spaces/Hanish/strandkit-mask-explorer). For a presentation without internet access, [download the offline explorer](https://hanishkeloth.github.io/strandkit-research/data/) or [build it with Node](explore/README.md#sharing-a-comparison).

| Synthetic portrait B055 | MediaPipe | StrandKit | Reference cutout |
|:--:|:--:|:--:|:--:|
| ![Synthetic adult with upright locks](paper/figures/B055-rgb.png) | ![Several small disconnected regions](paper/figures/B055-base.png) | ![Most of the silhouette recovered](paper/figures/B055-guarded.png) | ![Estimated target silhouette](paper/figures/B055-target.png) |
| Largest gain of 103 | IoU 0.1081 | IoU 0.8326 | Estimated mask |

B055 was the largest improvement. [B070](paper/figures/B070-rgb.png) had the largest loss, from 0.9477 to 0.9225. The [paper](paper/strandkit.pdf) shows both cases and the full distribution summary.

## Quick start

Use [the hosted demo](https://hanishkeloth.github.io/strandkit-research/) or run it locally with Node.js 22.12 or newer. The prebuilt runtime, sample portraits and model weights are included. Running the demo requires no package installation, API key or GPU.

```sh
git clone --depth 1 https://github.com/hanishkeloth/strandkit-research.git
cd strandkit-research
npm start
```

Open [localhost](http://127.0.0.1:8044/). Choose **B070 · Fringe**, open **Occlusion test** and select **Dark rectangle**. Compare **Standard**, **Flat** and **Mixed**, then change the object to **Striped rectangle**. The reported percentage measures how much of the opaque interior is incorrectly labeled hair. The demo shows one fixed training seed, 6217.

**Hair mask** compares the base and historical refiner on a still photo. **Skin appearance** samples visible color, highlights and contrast. **Live skin** starts only after an explicit click and camera permission. The demo runs in a worker on the visitor's device. No frames are sent to an inference service. [Privacy and API details](docs/sdk.md)

## What the experiments found

On 103 additional synthetic portraits, mean overlap with estimated hair cutouts rose from **0.8555 to 0.9005** using the historical refiner. The median change was **+0.0026**. Of the 103 masks, 59 improved, 39 tied and 5 got worse. These scores depend on the reference-generation pipeline.

Nine new CPU training runs explored why dark objects are selected. The numbers below average three matched seeds per training recipe. Each column uses the same 103 portraits.

| Test | Base | Standard fit | Flat covers | Mixed covers |
|---|---:|---:|---:|---:|
| Clean overlap, higher is better | 0.8555 | 0.9003 | 0.8992 | 0.8970 |
| Dark rectangle error, lower is better | 51.86% | 86.42% | 12.15% | 63.19% |
| Solid tilted rectangle error | 11.38% | 72.35% | 1.78% | 20.80% |
| Striped rectangle error | 27.79% | 80.97% | 60.26% | 45.77% |
| Checkerboard error | 0.13% | 46.20% | 50.29% | 24.26% |

The solid tilted and striped rectangles have matching geometry. With Flat training, changing only the pattern raised mean error from 1.78% to 60.26%. The dark rectangle is a separate test with a different position and angle. [Inspect the full table and CSV](https://hanishkeloth.github.io/strandkit-research/data/#results). No recipe won every test.

The refiner has **20,237 parameters** and an **83,760-byte** exported file. It requires a separate base segmenter and eye coordinates. The historical refiner took a median 9.23 ms on an Apple M5 Max, with 47.19 ms for segmentation and correction together. Detection, display and camera work are excluded. Phone performance and real-user accuracy remain unmeasured.

## Run a check

```sh
npm test
npm run verify
npm run reproduce
```

The first command runs model and sampler tests. Browser tests run when Playwright and Chromium are installed. The second checks hashes, split membership, model exports and statistics offline. The last reruns the five sets of inference measurements under `runs/reproduced/`. See the [research guide](research/README.md) to retrain on CPU.

| Resource | Contents |
| --- | --- |
| [Model card](MODEL_CARD.md) | Inputs, variants, failure modes and limits |
| [Dataset notes](DATA.md) | 133 training, 8 development and 123 evaluation examples |
| [Experiment protocol](research/protocol.md) | Decisions, probes, uncertainty and order of analysis |
| [SDK examples](docs/sdk.md) | Node, browser workers and live appearance sampling |
| [Paper source](paper/README.md) | PDF, HTML, figure generation and citation |
| [Third-party notices](THIRD_PARTY.md) | MediaPipe, LiteRT, XNNPACK and YuNet |

This is a segmentation and appearance research project. It does not generate hairstyles, diagnose skin or validate a commercial try-on system. The technical preprint is AI-assisted and has not been peer reviewed.

## Cite and reuse

Hanish Keloth. *Hair mask refinement under occlusion*. StrandKit Research, technical preprint 01, 2026. [Zenodo](https://doi.org/10.5281/zenodo.25569109) · [BibTeX](paper/citation.bib) · [Citation metadata](CITATION.cff)

Original software and StrandKit refiner weights use [Apache 2.0](LICENSE). The paper, research measurements, figures and synthetic project data use [CC BY 4.0](LICENSE-CC-BY-4.0.txt) where applicable. Third-party files retain their own terms. Keep the [notice](NOTICE) and [attributions](THIRD_PARTY.md) with redistributions.

[Contributions](CONTRIBUTING.md) are welcome, especially reproducible failure cases using synthetic images.
