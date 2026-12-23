# Model card

## StrandKit hair mask refiner 0.1.0

Hanish Keloth · 23 December 2026 · [Technical preprint](paper/strandkit.pdf)

The refiner estimates visible hair in a portrait with one upright face. It can recover missing regions and trim some false positives in a base mask. It does not synthesize a haircut, identify a person, reconstruct hidden skin or analyze health. The skin demonstration uses separate geometry, segmentation and measurements.

### Inputs and output

The JS engine accepts an upright RGBA frame, 240 to 768 pixels on each axis. The base is Google's MediaPipe Hair Segmenter, 512 by 512, with zero previous-mask input. A face detector provides two eye points. The refiner uses NHWC float32 input `[1,96,96,8]`. Its channels are normalized RGB, luminance relative to the central face, 3 by 3 luminance range, absolute horizontal and signed vertical eye-relative positions, and normalized prior probability. The full formulas and orientation checks are in [correction.js](src/correction.js).

An encoder-decoder with two skip connections outputs a sigmoid probability map `[1,96,96,1]`. The 20,237 trainable parameters refer to the PyTorch module before folding batch normalization. Each LiteRT refiner is 83,760 bytes. Additional face, segmentation and runtime files are required. Guided reconstruction and a support test blend the map into 512 by 512 probabilities. The JS SDK returns the base and guarded results. A passing face check does not guarantee a usable mask.

### Weight provenance

| SDK variant | File | Interpretation |
| --- | --- | --- |
| `historical` | [Original model](assets/correction.tflite) | Default. Original build, predating the frozen data snapshot. |
| `refit` | [Standard](research/pairs/6217-refit/correction.tflite) | Refit on the released training tensors. |
| `covers` | [Flat](research/pairs/6217-covers/correction.tflite) | Additional solid rectangles with discordant priors. |
| `mixed` | [Mixed](research/pairs/6217-mixed/correction.tflite) | Varies texture in 75% of those extra rectangles. |

The interactive variants fix the first study seed for demonstration. The [paired directories](research/pairs/) include the same three arms at seeds 6217, 6218 and 6219. Each holds the exported file, training history, best validation record, digest and export parity check. [refit.tflite](research/refit.tflite) is an exact duplicate of 6217-refit for the single-model benchmark. No serialized Python checkpoint needs to be loaded to evaluate the results.

### Evaluation and limitations

The [dataset](DATA.md) consists of synthetic adults. The proxy masks depend in part on the base model. Historical guarded mean IoU on the 103-image extension was 0.90045 versus 0.85545 for the prior. The mean paired difference was 0.04500 with a descriptive portrait bootstrap interval of [0.02580, 0.06830]. The median difference was 0.00257. The always-on guided blend reached 0.92594 but also marked more pixels on the opaque test patches.

Flat training substantially reduced the fraction of a solid dark patch labeled as hair. Striped surfaces, patterned obstacles and unfamiliar lighting remain failure cases. The mixed recipe gave up some of the solid-cover improvement. Examine [individual measurements](research/mixed.json) before selecting a recipe. Confidence outputs have no calibration guarantee.

The system may miss light strands, very sparse hair, textured edges, braids, cropped silhouettes, headwear and accessories. It may select parts of ears, clothing or backgrounds. Do not use the benchmark to assert fairness, clinical validity, video stability, product superiority or performance on people. Before use with a new camera or population, evaluate with consented material and independent annotations. The demo provides a retake path, and the library may return an empty mask with insufficient crown support.

The [license](LICENSE) for these original weights is Apache 2.0. [Upstream notices](THIRD_PARTY.md) cover the supporting models and runtime.
