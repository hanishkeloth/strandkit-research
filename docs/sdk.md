# Using the local SDK

Use a current browser with ES modules, module workers and WebAssembly, or Node 22.12+. For a browser integration keep the relative locations of `src/`, `assets/` and the three `research/pairs/6217-*/correction.tflite` files. Serve JavaScript as modules and WASM as `application/wasm`. Keep model and executable assets from a trusted release together. No external inference service is configured.

## Browser

```js
import { createBrowserClient } from './src/index.js';

const client = createBrowserClient();
try {
  const frame = context.getImageData(0, 0, 384, 384);
  const { prior, refined, width, height } = await client.hair(frame);
  console.log(width, height, prior.length, refined.length);
  const trial = await client.probe(frame, 'stripeOval');
  console.table(trial.scores);
} finally {
  client.close();
}
```

Here `context` is the 2D context of a canvas containing an upright, opaque portrait. Both axes must be 240 to 768 pixels inclusive. Supply four row-major bytes per pixel in RGBA order. The worker takes a copy. The source canvas remains under your control.

- `hair(frame)` returns two independent Float32Array probability planes, `prior` and `refined`, each 512 by 512. A threshold of 0.5 matches the paper. Map normalized coordinates back to the original aspect ratio. The default uses the historical correction file. Both constructors accept `{variant: 'refit'}`, `{variant: 'covers'}` or `{variant: 'mixed'}` to choose an experimental checkpoint for hair.
- `probe(frame, condition)` expects a 384-pixel square. It inserts a known opaque object and uses the original eye points. Conditions are `dark`, `light`, `flatBox`, `stripeBox`, `flatOval`, `stripeOval`, `checker` and `gradient`. It returns the four 512-square probability planes `prior`, `refit`, `covers` and `mixed`, and `scores` with corresponding fractions of the object interior labeled hair. Zero means no interior false positives. This test cannot measure whether real hair elsewhere was preserved.
- `skin(frame)` returns `metrics`, `mask` and `warnings`. The binary mask uses 0 and 255. The longer edge is at most 256 pixels. Regions use image-left and image-right. Both cheeks must be available, while forehead or nose can return null. A rejected reading throws an error with `retake: true` and a short instruction.
- Call `close()` after use. It terminates the worker and rejects pending requests. Use a new client to restart.

## Node

Run this example from the project root with `node --input-type=module`. A Node caller supplies the asset reader. Keep the frame unchanged until inference finishes.

```js
import { readFile } from 'node:fs/promises';
import { createEngine } from './src/index.js';
const data = new Uint8ClampedArray(await readFile('demo/B070.rgba'));
const frame = { width: 384, height: 384, data };
const engine = await createEngine({ read: readFile });
try {
  const result = await engine.probe(frame, 'dark');
  console.table(result.scores);
} finally {
  await engine.close();
}
```

For the first study seed, the flat-training error is approximately 0.1745 on that frame. A full benchmark averages over three seeds. The SDK applies an additional multi-person screen before returning an interactive result.

## Live appearance sampling

Call the following inside your own user-initiated camera flow. The video must already be playing. This example assumes `video`, `canvas`, `render`, `onFailure` and `stopButton` are supplied by the host application.

```js
import { createBrowserClient } from './src/index.js';
const client = createBrowserClient();
const stop = client.startSkin(video, canvas, {
  maxFPS: 8,
  mirror: true,
  onReading({ report, hint }) {
    render(report, hint);
  },
  onError: onFailure,
});
stopButton.addEventListener('click', () => {
  stop();
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  client.close();
}, { once: true });
```

The optional cap ranges from above zero through 12 readings per second. It limits requests and gives no throughput guarantee. There is at most one inference in flight. Motion can invalidate a reading before it returns. Clear stale UI when `report` is null. A successful result corresponds to the image written to the supplied canvas. The caller owns the video tracks and should stop them on close, navigation, hidden-tab events and failure. The [demo](../demo/demo.js) shows a complete example.

The sampler uses detected landmarks, the face class of Selfie Multiclass and a deterministic local WASM kernel. It can briefly reuse a reprojected face-class plane for compatible frames. Regional color, pose or motion changes invalidate the cache. It does not train or update the weights.

| Field | What it measures |
| --- | --- |
| `median_color` | Median of each RGB channel in the region, as hex |
| `brightness` | Median image luminance on the 8-bit scale |
| `coverage_pct` | Share of the candidate region retained after checks |
| `tone_variation_pct` | Mean normalized channel variation from the regional color |
| `texture_pct` | Local luminance contrast relative to median brightness |
| `highlights_pct` | Share above 1.15 times the regional median luminance plus 8 |
| `cheek_light_difference_pct` | Cheek brightness difference relative to the brighter cheek |

These values depend on exposure, compression, cosmetics, white balance and lighting. They cannot determine health, skin type, hydration or a medical condition. They are uncalibrated image statistics.

## Privacy and hosting

The demo does not post imagery, persist frames in browser storage or add analytics. It requests video without audio only after the live control is pressed. It holds the active photo in memory for comparisons. Frozen frames remain available until replaced or the page closes. A worker keeps transient inputs and short-lived tracking state. Clearing application buffers does not guarantee secure erasure of every browser copy.

The hosted version requires static downloads and the host receives ordinary HTTP request metadata. Run the included loopback server to keep asset requests local. Use images you are permitted to process. Do not include real customer images in public issues.
