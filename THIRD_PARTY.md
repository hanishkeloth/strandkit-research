# Third-party software and model notices

The executable SDK uses files from the following upstream projects. Keep the notices and license files with redistributions. The full asset manifest is in [assets/sha256.json](assets/sha256.json). The upstream license texts govern their respective components. The [project notice](NOTICE) describes the remaining files.

## Google LiteRT and XNNPACK

- Google LLC, [LiteRT.js](https://developers.google.com/edge/litert/web/index), [@litertjs/core 2.6.0](https://www.npmjs.com/package/@litertjs/core/v/2.6.0), [source](https://github.com/google-ai-edge/LiteRT/tree/main/litert/js/packages/core). See [Apache License 2.0](assets/LICENSE.LITERT.txt).
- The binary `assets/wasm/litert_wasm_compat_internal.wasm` is unchanged from [the npm tarball](https://registry.npmjs.org/@litertjs/core/-/core-2.6.0.tgz). It includes [XNNPACK](https://github.com/google/XNNPACK). Copyright (c) Facebook, Inc. and its affiliates. All rights reserved. Copyright 2019 Google LLC. See the [BSD license and disclaimer](assets/LICENSE.XNNPACK.txt).
- StrandKit modified `dist/index.js` and `wasm/litert_wasm_compat_internal.js` to use a static ESM loader for the local compatibility build. The adapter disables the automatic GPU probe, fixes module-relative path handling, filters informational messages, drops a source map reference and provides Node ESM support for offline tests. The SDK explicitly requests single-threaded WASM inference.

## Google MediaPipe models

The linked LiteRT Community model cards list Apache 2.0. See the [MediaPipe license](assets/LICENSE.MEDIAPIPE.txt). The weights come from Google's versioned MediaPipe distribution.

| Component | Download | Local modification |
| --- | --- | --- |
| [Hair Segmenter](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Hair) | [Float32 v1](https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/1/hair_segmenter.tflite) | None |
| [Selfie Multiclass](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass) | [Float32 v1](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite) | File renamed. The skin example uses the face class. Weights are unchanged. |
| [BlazeFace Short Range](https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range) | [Float16 v1](https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite) | None |
| [Face Landmarker](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) | [Float16 v1 bundle](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) | Only `face_landmarks_detector.tflite` is extracted. StrandKit fixes dynamic batch signatures from −1 to 1 for single-frame execution. Tensor shapes already have a batch size of 1. Learned weights are unchanged. |

## OpenCV Zoo YuNet

[YuNet, March 2023](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet) is copyright 2020 Shiqi Yu. See the [MIT license and disclaimer](assets/LICENSE.YUNET.txt).
The source graph is stored as `assets/yunet.onnx`. StrandKit converted it to `assets/yunet.tflite` with fixed BGR input and retained only the box and score outputs. It helps screen for additional people. The paper uses a fixed benchmark face check documented in [research/protocol.md](research/protocol.md).

## Model and data boundaries

StrandKit trained the small mask correctors. They require a separate prior and eye positions. The refiner is independent of the unmodified Google weights. The training code can run a copy of the base graph at a reduced spatial resolution in memory, with the same weight tensors. The package includes the 512-pixel Google graph.

The synthetic inputs used [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) and OpenAI image generation. The package includes no image generator. [DATA.md](DATA.md) describes the files and limits.

## Rebuilding

With Node 22, tar and unzip, run `node tools/rebuild-runtime.mjs`. It checks the hash of each upstream input before modifying the loader or specializing the landmark model. The script requires network access if the upstream archives are absent. It stops if a digest changes. Use `python -m training.export_yunet` after installing the optional ONNX package to write an independent conversion under `runs/`. The prebuilt files make these steps optional.

The native skin sampler comes from this repository. Rebuild it with `npm run build:skin` using a Clang installation with a wasm32 target and wasm-ld. Set `CLANG` and `WASM_LD` to override executable paths. Compiler versions can change binary hashes.
