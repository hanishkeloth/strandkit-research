# Contributing

For an issue, include the version, browser or Node build, operating system, a synthetic case ID, and the observed and expected behavior. A helpful report can be as small as the case key, probe name, training variant and measured error. Avoid uploading real portraits, personal account details, logs containing keys or camera recordings.

Use Node 22.12 or newer. Run `npm run verify` and `npm test` before submitting changes. For browser tests, install Playwright locally and add Chromium.

```sh
npm install --no-save --package-lock=false playwright@1.64.1
npx playwright install chromium
npm test
```

Keep experimental outputs in `runs/`. If you change weights, thresholds, labels or split membership, report the previous and proposed measurement side by side and version the new experiment separately. The original release checksums are available on the tagged version.

Please identify external assets and include their sources and reuse terms. Original source and weight contributions follow Apache 2.0. Paper and synthetic data contributions follow CC BY 4.0. See [NOTICE](NOTICE).
