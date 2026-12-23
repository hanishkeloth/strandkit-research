"""Train a small correction network from synthetic portraits and their reviewed cutouts.

Only images named in training/matte-split.json are opened. The target is the
studio matte (itself estimated and curated), not independent human ground truth.
No customer data, API jobs, camera frames or external comparison results are used.
"""

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

import cv2
import flatbuffers
import numpy as np
import torch
from ai_edge_litert import schema_py_generated as schema
from ai_edge_litert.interpreter import Interpreter
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
SPLIT = ROOT / "training/matte-split.json"
SIZE = 96
SEED = 6217
# Coordinates are center-of-pixel positions relative to the interocular midpoint.
YY, XX = np.mgrid[:SIZE, :SIZE].astype("float32") + 0.5


@dataclass
class Example:
    name: str
    rgb: np.ndarray
    alpha: np.ndarray
    prior: np.ndarray
    eyes: np.ndarray


def teacher(width=320):
    """A weaker training input exposes omissions that the refiner can learn.

    Downsample spatial activations of the bundled fully convolutional model
    in memory, keeping weight tensors exact. The SDK uses the original 512
    model to retain detail. Never write or distribute the smaller graph.
    """
    if width < 256 or width > 512 or width % 32:
        raise ValueError("Use a multiple of 32 in [256, 512]")
    source = (ROOT / "assets/hair_segmenter.tflite").read_bytes()
    if (
        hashlib.sha256(source).hexdigest()
        != "2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84"
    ):
        raise ValueError("Unrecognized base hair model")
    model = schema.ModelT.InitFromObj(schema.Model.GetRootAsModel(source, 0))
    graph = model.subgraphs[0]
    for tensor in graph.tensors:
        if len(tensor.shape) != 4 or (tensor.buffer and model.buffers[tensor.buffer].data is not None):
            continue
        if tensor.shape[1] != tensor.shape[2] or tensor.shape[1] % 16:
            raise ValueError("Non-spatial tensor in hair model")
        tensor.shape = tensor.shape.copy()
        tensor.shape[1:3] = tensor.shape[1:3] * width // 512
        if tensor.shapeSignature is not None:
            tensor.shapeSignature = tensor.shape.copy()
    builder = flatbuffers.Builder(1050000)
    builder.Finish(model.Pack(builder), file_identifier=b"TFL3")
    net = Interpreter(model_content=bytes(builder.Output()), num_threads=2)
    net.allocate_tensors()
    x, y = net.get_input_details()[0]["index"], net.get_output_details()[0]["index"]

    def predict(image):
        tensor = np.zeros((1, width, width, 4), np.float32)
        tensor[0, :, :, :3] = cv2.resize(image, (width, width))
        net.set_tensor(x, tensor)
        net.invoke()
        raw = net.get_tensor(y)[0]
        return 1 / (1 + np.exp(np.clip(raw[:, :, 0] - raw[:, :, 1], -40, 40)))

    return predict


def prepare(rgb, alpha, eyes, predict):
    """Prepare one synthetic RGB example, soft target in [0,1] and normalized eye points.

    The frozen data packs already contain the result of this step. Use this
    function and teacher(320) only when rebuilding packs from new examples.
    """
    rgb = cv2.resize(rgb, (384, 384), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255
    prior = predict(rgb)
    shape = (SIZE * 2, SIZE * 2)
    return {
        "rgb": cv2.resize(rgb, shape, interpolation=cv2.INTER_AREA),
        "alpha": cv2.resize(np.asarray(alpha, np.float32), shape, interpolation=cv2.INTER_AREA),
        "prior": cv2.resize(prior, shape, interpolation=cv2.INTER_AREA),
        "eyes": np.asarray(eyes, np.float32),
    }


def load(keep, group):
    """Read exact pre-augmentation float32 values, keeping the original order."""
    base = ROOT / "training/data"
    entries = json.loads((base / "index.json").read_text())
    results = {}
    for item in entries:
        if item["split"] != group:
            continue
        file = base / item["file"]
        if file.resolve().parent != base or hashlib.sha256(file.read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError("Unrecognized training block")
        with np.load(file, allow_pickle=False) as f:
            fields = {key: f[key] for key in ("rgb", "alpha", "prior", "eyes")}
            examples = item["cases"]
            for key, shape in [
                ("rgb", (192, 192, 3)),
                ("alpha", (192, 192)),
                ("prior", (192, 192)),
                ("eyes", (2, 2)),
            ]:
                a = fields[key]
                if a.shape != (len(examples), *shape) or a.dtype != np.float32 or not np.isfinite(a).all():
                    raise ValueError("Unexpected training tensor")
            for i, ref in enumerate(examples):
                key = ref["id"]
                if key in results:
                    raise ValueError("Duplicated training example")
                results[key] = Example(key, **{k: v[i] for k, v in fields.items()})
    if len(set(keep)) != len(keep) or not set(keep) <= results.keys():
        raise ValueError("Split has a missing or repeated case")
    return [results[name] for name in keep]


def features(rgb, prior, eyes, aspect=1):
    """Matches src/correction.js. Keep CPU cost below an extra full parser."""
    e = eyes * SIZE
    dx, dy = e[1] - e[0]
    dx *= aspect
    u, v = e.mean(axis=0)
    denom = max(dx * dx + dy * dy, 1)
    x = ((XX - u) * aspect * dx + (YY - v) * dy) / denom
    y = ((YY - v) * dx - (XX - u) * aspect * dy) / denom
    luma = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    skin = (abs(x) < 0.42) & (y > 0.17) & (y < 0.68)
    light = luma[skin].mean() if skin.any() else 0.5
    contrast = cv2.dilate(luma, None) - cv2.erode(luma, None)
    return np.dstack(
        (
            2 * rgb - 1,
            2 * (luma - light),
            2 * contrast,
            np.minimum(abs(x), 3) - 1,
            np.clip(y, -3, 3) * 0.6,
            2 * prior - 1,
        )
    ).astype(np.float32)


def patterned_color(color, rng):
    """Randomize reflectance while keeping the cover geometry and prior paired."""
    if rng.random() >= 0.75:
        return color
    angle = rng.uniform(-np.pi, np.pi)
    along = XX * np.cos(angle) + YY * np.sin(angle)
    across = YY * np.cos(angle) - XX * np.sin(angle)
    intensity = rng.uniform(0.016, 0.145)
    kind = rng.integers(3)
    if kind == 0:
        side = rng.integers(12, 61)
        values = cv2.resize(
            rng.normal(size=(side, side)).astype("float32"), (SIZE, SIZE), interpolation=cv2.INTER_LINEAR
        )
    else:
        values = np.sin(along * rng.uniform(0.55, 3.1) + rng.uniform(-np.pi, np.pi))
        if kind == 1:
            values = np.sign(values)
    change = intensity * values + 0.035 * np.cos(across * 0.22 + rng.uniform(-np.pi, np.pi))
    return np.clip(color + change[..., None], 0, 1)


def occlude(rgb, alpha, prior, rng, texture=None):
    """Exploratory overlay treatment. Preserve the paired baseline RNG stream."""
    if rng.random() >= 0.42:
        return
    cx, cy = rng.uniform(18, 78), rng.uniform(9, 42)
    angle = rng.uniform(-0.36, 0.36)
    c, s = np.cos(angle), np.sin(angle)
    u = (XX - cx) * c + (YY - cy) * s
    v = (YY - cy) * c - (XX - cx) * s
    region = (np.maximum(abs(u) / rng.uniform(6, 18), abs(v) / rng.uniform(3, 9)) < 1).astype("float32")
    region = cv2.GaussianBlur(region, (3, 3), 0.50)
    level = rng.uniform(0.035, 0.32) if rng.random() < 0.8 else rng.uniform(0.32, 0.96)
    color = np.clip(level + rng.normal(0, 0.027, 3), 0, 1)
    if texture is not None:
        color = patterned_color(color, texture)
    rgb += (color - rgb) * region[..., None]
    alpha *= 1 - region
    # A segmenter can remain confident under a dark obstruction. Keep its
    # value in half of these cases. Otherwise draw a new flat probability.
    if rng.random() < 0.5:
        prior += (rng.uniform(0, 1) - prior) * region


def augment(item, rng, cover=None, texture=None):
    uniform, rand, normal = rng.uniform, rng.random, rng.normal
    zoom = uniform(0.71, 1.37)
    aspect = uniform(0.69, 1.48)
    theta = uniform(-0.48, 0.48)
    cs, sn = np.cos(theta), np.sin(theta)
    a = np.float32([[cs / aspect, -sn / aspect], [sn, cs]]) * zoom
    center = 0.5 + uniform(-0.12, 0.12, 2)
    shift = center - a @ np.array([0.5, 0.5])
    eyes = item.eyes @ a.T + shift
    trans = np.column_stack((a * 0.5, shift * SIZE + a.sum(1) * 0.25 - 0.5))
    shape = (SIZE, SIZE)
    rgb = cv2.warpAffine(item.rgb, trans, shape, borderMode=cv2.BORDER_REPLICATE)
    alpha = cv2.warpAffine(item.alpha, trans, shape, borderMode=cv2.BORDER_REPLICATE)
    prior = cv2.warpAffine(item.prior, trans, shape, borderMode=cv2.BORDER_REPLICATE)
    if rand() < 0.5:
        rgb, alpha, prior = rgb[:, ::-1].copy(), alpha[:, ::-1].copy(), prior[:, ::-1].copy()
        eyes[:, 0] = 1 - eyes[:, 0]
        eyes = eyes[::-1]

    def field(size):
        return cv2.resize(normal(0, 1, (size, size)).astype("float32"), shape, interpolation=cv2.INTER_CUBIC)

    # Replace some flat studio backdrops with non-uniform color and texture,
    # without painting over the face or artificially outlining the hair.
    if rand() < 0.63:
        corner = rgb[1:6, 1:6].mean(axis=(0, 1))
        dist = np.max(abs(rgb - corner), axis=2)
        wall = np.clip((0.20 - dist) * 7, 0, 1) * (1 - alpha)
        wall = cv2.GaussianBlur(wall, (3, 3), 0.7) * (1 - alpha)
        fabric = uniform(0.08, 0.96, 3) + (field(7) * 0.09 + field(35) * 0.065)[..., None]
        rgb += (fabric - rgb) * wall[..., None] * uniform(0.35, 1)
    if rand() < 0.48:
        # Some colored and lightened hair, including high-chroma dyes.
        tone = uniform(-0.14, 0.14, 3) + uniform(-0.09, 0.14)
        rgb += tone * alpha[..., None]
    if rand() < 0.16:
        # Partial occlusion - a hand or foreground object may block a strand.
        x, y = rng.integers(0, SIZE, 2)
        rx, ry = rng.integers(4, 22, 2)
        region = (((XX - x) / rx) ** 2 + ((YY - y) / ry) ** 2 < 1).astype("float32")
        region = cv2.GaussianBlur(region, (3, 3), 0.7)
        alpha *= 1 - region
        prior *= 1 - region
        rgb += (uniform(0, 1, 3) - rgb) * region[..., None]
    rgb = np.clip(rgb * uniform(0.65, 1.38) + normal(0, 0.032, 3) + uniform(-0.085, 0.075), 0, 1).astype(
        "float32"
    )
    if rand() < 0.36:
        rgb = cv2.GaussianBlur(rgb, (5, 5), uniform(0.35, 1.08))
    if rand() < 0.55:
        rgb += normal(0, uniform(0, 0.043), rgb.shape).astype("float32")
        np.clip(rgb, 0, 1, out=rgb)
    pick = rand()
    if pick < 0.12:
        prior *= uniform(0.03, 0.3)
    elif pick < 0.54:
        prior *= np.clip(field(rng.integers(3, 14)) * uniform(0.3, 1.2) + uniform(0.15, 0.85), 0, 1)
    elif pick < 0.68:
        prior = cv2.erode(prior, None, iterations=int(rng.integers(1, 3)))
    elif pick < 0.74:
        prior = cv2.dilate(prior, None)
    elif pick < 0.82:
        prior = np.maximum(prior, np.clip(field(7) - 1.24, 0, 0.9))
    if rand() < 0.48:
        prior = cv2.GaussianBlur(prior, (7, 7), uniform(0.42, 1.6))
    noisy_eyes = np.float32(eyes + normal(0, 0.007, (2, 2)) + normal(0, 0.007, 2))
    if cover is not None:
        occlude(rgb, alpha, prior, cover, texture)
    return features(rgb, prior, noisy_eyes, aspect), alpha


def block(ch_in, ch_out):
    return nn.Sequential(
        nn.Conv2d(ch_in, ch_out, 3, padding=1, bias=False), nn.BatchNorm2d(ch_out), nn.ReLU()
    )


class Matte(nn.Module):
    def __init__(self):
        super().__init__()
        self.one = block(8, 12)
        self.two = block(12, 16)
        self.encoder = block(16, 24)
        self.bridge = block(24, 24)
        self.join = block(40, 16)
        self.decode = block(28, 12)
        self.head = nn.Conv2d(12, 1, 1)

    def forward(self, x):
        full = self.one(x)
        half = self.two(F.avg_pool2d(full, 2))
        low = self.bridge(self.encoder(F.avg_pool2d(half, 2)))
        mid = self.join(torch.cat([half, F.interpolate(low, scale_factor=2)], 1))
        top = self.decode(torch.cat([full, F.interpolate(mid, scale_factor=2)], 1))
        return self.head(top).squeeze(1)


def batch(x):
    return torch.from_numpy(np.stack(x)).permute(0, 3, 1, 2)


def objective(logits, y):
    probs = logits.sigmoid()
    bce = F.binary_cross_entropy_with_logits(logits, y, reduction="none")
    dice = 1 - (2 * (probs * y).sum((1, 2)) + 1) / ((probs + y).sum((1, 2)) + 1)
    return (0.42 * dice + bce.mean((1, 2))).mean()


def metrics(pred, target):
    fg = target >= 0.5
    mask = pred >= 0.5
    return {
        k: round(float(v), 5)
        for k, v in {
            "iou": (fg & mask).sum() / max(1, (fg | mask).sum()),
            "precision": (fg & mask).sum() / max(1, mask.sum()),
            "recall": (fg & mask).sum() / max(1, fg.sum()),
            "mae": abs(pred - target).mean(),
            "area": mask.mean(),
        }.items()
    }


def validate(model, items, show=False):
    model.eval()
    rows = []
    with torch.no_grad():
        for item in items:
            small = [cv2.resize(x, (SIZE, SIZE)) for x in (item.rgb, item.prior, item.alpha)]
            rgb, prior, alpha = small
            bv = features(rgb, prior, item.eyes)
            output = model(batch([bv])).sigmoid().numpy()[0]
            result = {k: metrics(v, alpha) for k, v in {"prior": prior, "net": output}.items()}
            if show:
                print(item.name, [r["iou"] for r in result.values()])
            rows.append({"style": item.name, **result})
    model.train()
    mean = {
        k: {m: round(float(np.mean([r[k][m] for r in rows])), 5) for m in rows[0][k]}
        for k in ["prior", "net"]
    }
    return {"mean": mean, "rows": rows}


def run(steps, batch_size, threads, target, seed=SEED, covers=False, textured=False):
    torch.backends.mkldnn.enabled = False
    torch.set_num_threads(threads)
    torch.manual_seed(seed)
    cv2.setNumThreads(1)
    rng = np.random.default_rng(seed)
    if textured and not covers:
        raise ValueError("--textured requires --covers")
    cover = np.random.default_rng(seed + 100000) if covers else None
    texture = np.random.default_rng(seed + 200000) if textured else None
    split = json.loads(SPLIT.read_text())
    assert not set(split["dev"]) & set(split["training"])
    train, dev = load(split["training"], "training"), load(split["dev"], "dev")
    target.mkdir(exist_ok=True, parents=True)
    print("Loaded", len(train), "training", len(dev), "dev")
    model = Matte().to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), weight_decay=0.003)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(optimizer, 0.004, steps, pct_start=0.11)
    best = -1
    start = perf_counter()
    history = []
    for i in range(1, steps + 1):
        x, y = zip(
            *(augment(train[j], rng, cover, texture) for j in rng.integers(0, len(train), batch_size)),
            strict=True,
        )
        optimizer.zero_grad(set_to_none=True)
        loss = objective(model(batch(x)), torch.from_numpy(np.stack(y)))
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 2)
        optimizer.step()
        scheduler.step()
        if i in (1, 20, 60) or i % 100 == 0 or i == steps:
            results = validate(model, dev, i == steps)
            score = results["mean"]["net"]["iou"]
            elapsed = perf_counter() - start
            print(
                i,
                round(elapsed, 1),
                "s",
                round(float(loss.detach()), 4),
                "dev",
                score,
                "base",
                results["mean"]["prior"]["iou"],
            )
            history.append({"step": i, "mean": results["mean"]})
            if score > best:
                best = score
                torch.save(model.state_dict(), target / "best.pt")
                (target / "best.json").write_text(json.dumps({"step": i, **results}, indent=2) + "\n")
    info = {
        "seed": seed,
        "covers": covers,
        "textured": textured,
        "prior_width": 320,
        "steps": steps,
        "batch_size": batch_size,
        "threads": threads,
        "size": SIZE,
        "params": sum(p.numel() for p in model.parameters()),
        "train": len(train),
        "dev": len(dev),
        "torch": torch.__version__,
        "elapsed_s": round(perf_counter() - start, 1),
        "split_sha256": hashlib.sha256(SPLIT.read_bytes()).hexdigest(),
        "history": history,
    }
    (target / "run.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--steps", type=int, default=2700)
    p.add_argument("--covers", action="store_true")
    p.add_argument("--textured", action="store_true")
    p.add_argument("--seed", type=int, default=SEED)
    p.add_argument("--batch", type=int, default=8)
    p.add_argument("--threads", type=int, default=4)
    p.add_argument("--target", type=Path, default=ROOT / "runs/training")
    args = p.parse_args()
    run(args.steps, args.batch, args.threads, args.target, args.seed, args.covers, args.textured)
