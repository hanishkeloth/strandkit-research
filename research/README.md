# Reproducing the experiments

Run commands from the project root. No GPU, remote API or camera is required for any experiment. The frozen evaluation inputs and training tensors ship with this release. Reproduction begins at those tensors. The original generator and the earlier private production source data are unnecessary.

## Three levels of verification

1. `npm run verify` checks the frozen data, model hashes, selection of all nine checkpoints and 492 latency records. It recomputes the five summary files from their per-case records.
2. `npm run reproduce` runs every saved comparison on CPU, including both single-model benchmarks, the paired intervention, exterior masks and texture follow-up. It writes under `runs/reproduced/`. It reports the largest absolute change against the published per-case rows and stops for differences above 0.001. This tolerance detects a discrepancy. It is not a guarantee of portability. Rerun wall-clock measurements separately.
3. The Python recipe below trains new weights. Platform kernels, thread schedules and package versions can change the result. Compare metrics and the checkpoint step alongside file digests.

## CPU training

The reference machine used Python 3.12.13 on macOS arm64 with four PyTorch threads per process. The requirements pin direct dependencies for the recorded environment. Other platforms may need compatible OS-specific wheels.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r training/requirements.txt
python -m training.matte --target runs/standard --seed 6217
python -m training.export_matte runs/standard
node research/benchmark.mjs runs/new.json runs/standard/correction.tflite
node research/analyze.mjs runs/new.json runs/new-summary.json
```

The trainer samples 133 examples, evaluates on eight and saves the earliest checkpoint with the best rounded development IoU. A four-thread run used 2,700 updates and batches of eight. A repeated 6217 standard export matched `research/refit.tflite` on the recorded machine. The older `assets/correction.tflite` predates the current training snapshot. Its exact bytes are supplied for evaluation. Do not expect its original weights from a new training run.

The export script fuses convolution and batch normalization, serializes LiteRT operators and compares against PyTorch on ten seeded random inputs. Only load your own local training checkpoints. No Python pickle is provided in this release.

### Run all nine fits

```sh
sh research/train-pairs.sh
sh research/train-mixed.sh
node research/pairs.mjs runs/pairs runs/paired.json
node research/compare.mjs runs/paired.json runs/comparison.json
node research/context.mjs runs/pairs runs/context.json
node research/analyze-context.mjs runs/context.json runs/paired.json runs/context-summary.json
node research/context.mjs runs/pairs runs/mixed.json --mixed
node research/analyze-mixed.mjs runs/mixed.json runs/context.json runs/paired.json runs/mixed-summary.json
```

Both scripts accept selected seeds for a smaller trial, as in `sh research/train-pairs.sh 6217`. The analyses require every listed seed. Run scripts sequentially for the simplest setup. Training time records reflect differing machine loads, including concurrent runs. They are not controlled speed comparisons.

## Map from paper to files

| Question | Per-portrait records | Aggregate |
| --- | --- | --- |
| Historical model and four inference rules | [results.json](results.json) | [summary.json](summary.json) |
| Current standard model, first seed | [refit.json](refit.json) | [refit-summary.json](refit-summary.json) |
| Three matched standard and flat pairs | [paired.json](paired.json) | [comparison.json](comparison.json) |
| Size-matched objects and exterior agreement | [context.json](context.json) | [context-summary.json](context-summary.json) |
| Three recipes and two transfer probes | [mixed.json](mixed.json) | [mixed-summary.json](mixed-summary.json) |
| Warm latency on one device | [timing.json](timing.json) | Same file, `summary` |

Each measurement uses case IDs from the [evaluation index](data/index.json). Cases A001 through A020 are the original evaluation set. B001 through B103 form the extension. For the latter, study filenames call standard training `refit`, flat training `covers` and varied textures `mixed`. The recipe effects are averaged by seed within each portrait before resampling portraits. The scripts never treat individual pixels as independent subjects.

Read [protocol.md](protocol.md) for the order of the exploratory analyses. The original 20 were seen before this experiment. The 103-image extension also informed later follow-ups. All accuracy comparisons use synthetic material, with proxy targets except inside opaque controls.

## Timing and optional builds

```sh
node research/timing.mjs runs/timing.json
node tools/examples.mjs
node paper/figures.mjs
npm run build:site
```

Only the first command measures inference latency. The next two regenerate browser and paper samples. The final command creates a minimal static site in `dist/site` without the research archives. The demo requires a secure context or localhost to use camera features. [THIRD_PARTY.md](../THIRD_PARTY.md) covers the optional runtime rebuild. [Paper instructions](../paper/README.md) cover PDF and HTML generation.
