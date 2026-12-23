# Synthetic portrait data

The study freezes 264 synthetic adult examples from one hairstyle project. No customer uploads, camera recordings, account photos, private benchmark outputs or real user portraits form part of these inputs. The example in `demo/portrait.webp` is a separate synthetic demonstration portrait. B055 and B070 are lossless browser exports of two evaluation inputs.

| Split | Count | Conservative source groups | Origin |
| --- | ---: | ---: | --- |
| Training | 133 | 99 | 83 text generations, 32 edits, 15 sheet crops and 3 replacements |
| Development | 8 | 8 | 8 text generations |
| Original evaluation | 20 | 20 | 19 text generations and 1 replacement |
| Extension | 103 | 103 | All other eligible text generations |

## Sources and lineage

Most inputs came from a local distilled [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) image-generation workflow. The local implementation used a quantized generator, a Qwen3 text encoder and a FLUX.2 decoder. The inputs also include OpenAI-generated synthetic material. The data indexes record prompts and seeds where retained, and short descriptions for replacement inputs. They are provenance records, with no promise of identical images from a repeated generative prompt. The original full-resolution generator and portrait library are outside this release.

An edit and its recorded parent belong to the same group. Two replacement cases keep the earlier parent assignment conservatively. A sheet crop has its own source key. This audit detects recorded parent overlap and duplicate source hashes where available. A distinct key cannot guarantee a distinct synthetic identity. Common prompts, pose, generators, lighting and shared construction methods limit independence. The 20-image set had already been inspected during development and is reported separately. The extension consists of the remaining eligible synthetic portraits in the source manifest. It is a retrospective sample. The additional interventions reused these portraits after earlier results were seen.

## Label construction

A hair-only segmentation and a multi-class person mask were combined with face landmarks, local lighting and edge rules. Style-specific corrections were applied to some cutouts. The stored alpha channel is an estimated opacity target. It shares information with the base segmenter and can contain mistakes, including around ears, tips and accessories. This makes clean overlap a measure of agreement with these cutouts. The opaque-object tests use known negatives inside the inserted shapes. Exterior agreement still uses estimated labels.

## Frozen formats

- [Training packs](training/data/index.json) contain 16 compressed NumPy archives, up to nine examples each. They store float32 arrays `rgb` (192 by 192 by 3), `prior` and `alpha` (192 by 192), and normalized `eyes` (2 by 2). Pixel values and probabilities use the range 0 to 1. The prior was produced at 320 pixels before reduction. Archives require no pickle. [The split](training/matte-split.json) fixes order. The historical file was created before several inputs and mask details changed. Use the refit for training reproduction.
- [Evaluation index](research/data/index.json) records each key, group, original source digest, case digest, block, byte offset and compressed length. Each raw DEFLATE record contains 384 by 384 RGB bytes encoded as horizontal differences per channel (reset at each row, modulo 256), followed by a row-major 512 by 512 unsigned alpha plane. [The decoder](research/data.mjs) verifies hashes and returns RGBA plus the target. These are reduced images and targets. They contain no editable hairstyle-layer RGB.
- The [protocol](research/protocol.md) specifies which comparisons are exploratory. Test objects are generated numerically using [probes.js](src/probes.js). Each score uses one portrait as the sampling unit. None of the reported intervals quantify real-world accuracy.

## Use and credit

Synthetic study inputs, project measurements, paper, demo portraits and figures are offered under [Creative Commons Attribution 4.0 International](LICENSE-CC-BY-4.0.txt) to the extent the publisher holds applicable rights. Attribute **Hanish Keloth, StrandKit Research 0.1.0**, link to the [source](https://github.com/hanishkeloth/strandkit-research) and [license](https://creativecommons.org/licenses/by/4.0/), and identify changes. The license applies to the rights held in these materials. It does not grant rights to unrelated models, marks or any individual's likeness.

Prompts reflect the original generation instructions. Appearance and demographic descriptions are synthetic, unverified and unsuitable as identity or demographic labels. Please report suspected data issues by case ID without posting personal photos.
