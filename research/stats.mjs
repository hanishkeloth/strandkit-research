export const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
const median = (x) => {
  const s = x.toSorted((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const interval = (x) => {
  let seed = 20261223;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const boot = new Float64Array(20000);
  for (let i = 0; i < boot.length; i++) {
    let sum = 0;
    for (let j = 0; j < x.length; ++j) sum += x[Math.floor(random() * x.length)];
    boot[i] = sum / x.length;
  }
  boot.sort();
  return [boot[499], boot[19499]];
};
export function compare(d) {
  return {
    n: d.length,
    mean: mean(d),
    median: median(d),
    ci95: interval(d),
    positive: d.filter((v) => v > 0).length,
    tied: d.filter((v) => v === 0).length,
    negative: d.filter((v) => v < 0).length,
  };
}
