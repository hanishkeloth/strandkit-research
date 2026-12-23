"""Build the research preprint from the experiment outputs and measured figures.

Run from any working directory with the dependencies in paper/requirements.txt.
No network access, local credentials or system fonts are required.
"""

import argparse
from datetime import datetime, timezone
import os
import web

import json
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor as color
from reportlab.pdfbase.pdfmetrics import stringWidth

# Use the issue date for reproducible PDF metadata.
os.environ["SOURCE_DATE_EPOCH"] = str(int(datetime(2026, 12, 23, tzinfo=timezone.utc).timestamp()))

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / "paper"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", nargs="?", default=HERE / "strandkit.pdf", type=Path)
parser.add_argument("--author", default="Hanish Keloth")
parser.add_argument("--draft", action="store_true", help="Label a local revision for author review")
args = parser.parse_args()
args.output.parent.mkdir(parents=True, exist_ok=True)
AUTHOR = args.author
TITLE = "Hair mask refinement under occlusion"
EDITION = "Author review draft" if args.draft else "Technical preprint"
N = 9
W, H = A4
L, R = 47, W - 47
M = R - L
INK, BODY, MUTED = "#102F2C", "#1B322F", "#49625D"
TEAL, PALE, LINE = "#006859", "#E8F4EF", "#C7D9D3"
RUST, LIGHT, GOLD = "#A33F23", "#F4F7F5", "#B36B29"
SERIF, BOLD, SANS, HEAD = "Times-Roman", "Times-Bold", "Helvetica", "Helvetica-Bold"


def read(file):
    return json.loads((ROOT / file).read_text())


study = read("research/summary.json")
a, b = study["original"], study["extension"]
raw = {r["key"]: r for r in read("research/results.json")["rows"]}
refit = read("research/refit-summary.json")
pairs = read("research/comparison.json")
context = read("research/context-summary.json")
mixed = read("research/mixed-summary.json")
time = read("research/timing.json")
history = read("training/training-record.json")
splits = read("research/data/index.json")["splitAudit"]
assert [splits[k]["count"] for k in ("training", "development", "original", "extension")] == [133, 8, 20, 103]
assert a["skips"] == b["skips"] == 0 and len(raw) == 123
assert a["n"] == 20 and b["n"] == 103 and time["calls"] == 492
assert study["model"] == time["weights"] == history["sha256"]
assert b["highest"][0]["key"] == "B055" and b["lowest"][0]["key"] == "B070"


def f(x, d=4):
    return f"{x:.{d}f}"


def change(x, d=4):
    return f"{x:+.{d}f}"


def pct(x, d=1):
    return f"{x * 100:.{d}f}%"


def ci(diff, scale=1, d=4):
    low, high = diff["ci95"]
    return f"[{low * scale:.{d}f}, {high * scale:.{d}f}]"


def gain(g):
    return g["guardedVsBase"]


def iou(g, method):
    return g["scores"][method]["iou"]


def pp(n):
    return f"{100 * n:+.2f}"


pdf = canvas.Canvas(str(args.output), pagesize=A4, pageCompression=1, invariant=1, lang="en")
pdf.setTitle(TITLE)
pdf.setAuthor(AUTHOR)
pdf.setSubject("CPU hair segmentation, synthetic occlusion and matched training experiments")
pdf.setKeywords("hair segmentation, occlusion, mask refinement, simulation, uncertainty, CPU")
pdf.setCreator("StrandKit Research / ReportLab")
pdf.showOutline()
web.start(TITLE, AUTHOR, EDITION)
page = 0
bottom = 0


def text(x, y, s, size=11, font=SANS, ink=BODY, align="left", limit=None):
    global bottom
    s = str(s)
    w = stringWidth(s, font, size)
    if align == "right":
        x -= w
    if align == "center":
        x -= w / 2
    assert x > 0 and x + w < W and (limit is None or w <= limit + 0.3), (page, round(w, 1), limit, s)
    pdf.setFillColor(color(ink))
    pdf.setFont(font, size)
    pdf.drawString(x, H - y, s)
    if y < 795:
        bottom = max(bottom, y)
    return y


def rule(y, x=L, w=M, ink=LINE, t=0.7):
    pdf.setStrokeColor(color(ink))
    pdf.setLineWidth(t)
    pdf.line(x, H - y, x + w, H - y)


def box(x, y, w, h, fill=LIGHT):
    pdf.setFillColor(color(fill))
    pdf.rect(x, H - y - h, w, h, stroke=0, fill=1)


def wrap(s, width, font, size):
    lines = []
    line = ""
    for token in s.split():
        new = (line + " " + token).strip()
        if line and stringWidth(new, font, size) > width:
            lines.append(line)
            line = token
        else:
            line = new
    if line:
        lines.append(line)
    return lines


def para(y, copy, x=L, w=M, size=12.1, leading=16.3, font=SERIF, ink=BODY):
    if x == L:
        web.para(copy, font == SANS)
    for line in wrap(copy, w, font, size):
        text(x, y, line, size, font, ink, limit=w)
        y += leading
    return y


def note(y, copy, x=L, w=M):
    return para(y, copy, x, w, 9.35, 12.5, SANS, MUTED)


def head(y, s):
    web.head(s)
    text(L, y, s, 14, HEAD, INK, limit=M)
    return y + 20


def label(x, y, s, ink=TEAL):
    text(x, y, s.upper(), 8.7, HEAD, ink)


def title(y, s, size=29):
    if page > 1:
        web.section(s)
    text(L, y, s, size, BOLD, INK, limit=M)
    return y + 27


def begin(section, bookmark):
    global page, bottom
    page += 1
    bottom = 0
    pdf.bookmarkPage(str(page))
    pdf.addOutlineEntry(bookmark, str(page))
    label(L, 34, "StrandKit   /   Research")
    text(R, 34, section, 9, HEAD, MUTED, "right")
    rule(45, ink=TEAL, t=1.3)
    rule(799)
    text(L, 816, f"{AUTHOR}    /    {EDITION}    /    23 December 2026", 8.65, SANS, MUTED)
    text(R, 816, f"{page:02d}    /    {N:02d}", 8.65, HEAD, TEAL, "right")


def end():
    print(f"Page {page}. Last baseline {bottom:.1f}")
    assert bottom < 783, (page, bottom)
    pdf.showPage()


def table(y, cols, rows, widths, hi=(), size=10.3, h=24, align=None):
    web.table(cols, rows, hi)
    assert len(cols) == len(widths) and abs(sum(widths) - M) < 0.01
    align = align or ["left"] + ["right"] * (len(cols) - 1)
    for j, row in enumerate([cols, *rows]):
        assert len(row) == len(cols)
        mark = j - 1 in hi
        if j == 0 or mark:
            box(L, y, M, h, INK if j == 0 else PALE)
        else:
            rule(y + h)
        x = L
        for v, width, where in zip(row, widths, align):
            font = HEAD if j == 0 or mark else SANS
            sz = size - 0.7 if j == 0 else size
            start = x + 8 if where == "left" else x + width - 8 if where == "right" else x + width / 2
            text(
                start,
                y + h * 0.5 + sz * 0.34,
                v,
                sz,
                font,
                "#FFFFFF" if j == 0 else TEAL if mark else BODY,
                where,
                width - 15,
            )
            x += width
        y += h
    return y


def callout(y, heading, copy):
    web.notice(heading, copy)
    lines = wrap(copy, M - 36, SANS, 10.7)
    height = 40 + 14.6 * len(lines)
    box(L, y, M, height, PALE)
    box(L, y, 3, height, TEAL)
    label(L + 16, y + 19, heading)
    para(y + 37, copy, L + 16, M - 36, 10.7, 14.6, SANS, INK)
    return y + height


# 1. Summary
begin("Computer vision   /   Technical report 01", TITLE)
label(L, 80, "Hair segmentation     /     CPU inference")
y = title(124, TITLE, 30)
text(L, 153, "A controlled study with 123 synthetic portraits", 18, SERIF, MUTED, limit=M)
text(L, 189, AUTHOR, 13.5, HEAD, INK)
text(R, 189, EDITION + "    /    23 December 2026", 10, SANS, MUTED, "right")
rule(205)
y = head(235, "Abstract")
y = para(
    y,
    "A hair mask can agree more closely with a reference cutout and still select an object that hides the hair. This study tests that failure using a compact convolutional network that refines a MediaPipe mask on the CPU. It uses synthetic adult portraits and keeps two evaluation sets separate because the first had already informed development.",
)
y = para(
    y + 6,
    f"Across the 103 additional portraits, the historical model raised mean intersection over union (IoU) from {f(iou(b, 'base'))} to {f(iou(b, 'guarded'))} against estimated masks. The median gain was {f(gain(b)['median'])}. With an opaque dark rectangle in the image, it labeled {pct(b['controls']['36']['guarded'])} of the rectangle interior as hair, compared with {pct(b['controls']['36']['base'])} for the base model.",
)
y = para(
    y + 6,
    f"Three matched training seeds per recipe show that adding flat rectangles reduced this error from {pct(pairs['dark']['refit'])} to {pct(pairs['dark']['covers'])}. A matched striped rectangle exposed a remaining weakness. A third recipe varied the texture during training and changed the striped rectangle error from {pct(mixed['stripeBox']['inside']['covers'])} to {pct(mixed['stripeBox']['inside']['mixed'])}. The same change raised dark-rectangle error to {pct(mixed['dark']['inside']['mixed'])}. A better score on a single test pattern is therefore insufficient evidence of robustness. The study does not establish real-camera accuracy.",
)
y += 7
rule(y)
web.stats(
    [
        (f"{history['run']['params']:,}", "trainable parameters"),
        (f"{history['bytes']:,} B", "refiner file"),
        (f"{time['summary']['correction']['p50']:.1f} ms", "median correction"),
    ]
)
for x, value, caption in [
    (L, f"{history['run']['params']:,}", "Trainable parameters"),
    (L + 174, f"{history['bytes']:,} B", "Refiner file size"),
    (L + 339, f"{time['summary']['correction']['p50']:.1f} ms", "Median correction time"),
]:
    text(x, y + 33, value, 24, BOLD, TEAL)
    text(x, y + 51, caption, 10, SANS, MUTED)
rule(y + 67)
y = head(y + 99, "Why test an object with a known boundary?")
y = para(
    y,
    "In a hair-color preview, a false positive can recolor a headband or part of an ear. When reference masks also come from segmentation, agreement can reward shared mistakes. Inserting an opaque object makes every pixel inside its boundary a known negative. This gives a second test whose labels do not come from the segmenter.",
)
y = note(
    y + 10,
    "Measurements cover the hair mask only. The timing is a warm, single-threaded WebAssembly measurement on one Apple M5 Max. Detection and rendering are excluded. This technical report has not been peer reviewed.",
)
web.link(web.site, "Try the interactive occlusion test")
paper_url = web.site + "paper/"
text(L, y + 18, paper_url, 10, HEAD, TEAL)
pdf.linkURL(paper_url, (L, H - y - 21, R, H - y + 1), relative=0, thickness=0)
end()

# 2. Method
begin("01   /   Model and inference", "Model and inference")
y = title(89, "Refining an existing hair mask")
y = para(
    y,
    "Prior work has shown how to segment and recolor hair on mobile hardware [1] and how to train matting models with imperfect labels [2]. CascadePSP separates refinement from initial segmentation [3]. Here the second model is specific to hair and receives both image cues and face-relative coordinates. The study concerns mask errors, with no generative change to a portrait.",
)
y = head(y + 12, "Inference pipeline")
y0 = y - 3
width = (M - 30) / 3
for idx, (name, desc) in enumerate(
    [
        ("1   Base mask", "512 x 512 probabilities"),
        ("2   Refinement", "96 x 96, eight channels"),
        ("3   Guided blend", "512 x 512 probabilities"),
    ]
):
    x = L + idx * (width + 15)
    box(x, y0, width, 56, PALE if idx == 1 else LIGHT)
    text(x + 10, y0 + 22, name, 11.2, HEAD, INK)
    text(x + 10, y0 + 40, desc, 9.6, SANS, MUTED)
    if idx < 2:
        text(x + width + 7.5, y0 + 32, ">", 11, HEAD, TEAL, "center")
web.stats([("1. Base", "512 x 512"), ("2. Refine", "96 x 96 x 8"), ("3. Blend", "512 x 512")])
y = note(
    y0 + 73,
    "Figure 1. The second stage also takes RGB and two eye points from the unmodified portrait. For each occlusion probe the RGB and base prediction change, while the eye points stay fixed.",
)
y = para(
    y + 10,
    "The MediaPipe Hair Segmenter [4] receives RGB in [0, 1] with a fourth input channel set to zero. Two output logits give the hair probability. BlazeFace [5] supplies eye locations. The horizontal axis follows the eyes. One unit equals their separation. The origin is the eye midpoint, with positive vertical coordinates pointing down.",
)
y = para(
    y + 5,
    "The refiner receives three scaled color channels, luminance relative to a central face region, the local 3 x 3 luminance range, absolute horizontal and signed vertical coordinates, and the base probability. Four samples per coarse cell reduce aliasing. The coordinate features are clipped at three eye separations.",
)
y = head(y + 10, "Network and reconstruction")
y = para(
    y,
    "A two-level encoder-decoder uses skip connections in the style of U-Net [6]. Six 3 x 3 convolution blocks have 12, 16, 24, 24, 16 and 12 output channels. Each uses batch normalization and ReLU. Average pooling halves resolution twice. Nearest-neighbor upsampling and concatenation restore detail. A 1 x 1 convolution and sigmoid yield one probability per cell.",
)
y = para(
    y + 5,
    "For each low-resolution neighborhood, fit a slope from luminance to probability using centered cross-products divided by the centered sum of squares plus 0.023. Bilinearly lift the slope, probability and luminance. Apply the slope to the full-resolution luminance residual, then clip to [0, 1]. The local linear model follows guided filtering [7] with a simplified reconstruction.",
)
y = note(
    y + 8,
    "The fixed blend moves 78% toward a larger estimate and 75% toward a smaller one. The guarded blend also tests crown evidence, agreement and connectivity. Very low crown mass (below 0.19 in eye-relative area units) suppresses the mask. Source code in src/correction.js specifies the complete rule.",
)
y = head(y + 11, "When the guard changes the result")
y = para(
    y,
    "The guard measures the amount of confident hair in an eye-relative crown region and the disagreement between masks. Where support is sparse it favors additions with similar luminance and a weak signal in the prior. A distance pass discounts isolated regions. With little disagreement the output can equal the original mask. This happened in 39 of the 103 extension portraits.",
)
end()

# 3. Data, training and statistics
begin("02   /   Experimental design", "Data, training and statistics")
y = title(89, "What the evaluation can measure")
y = para(
    y,
    "The 264 examples depict synthetic adults from a hairstyle project. Most originated in a local FLUX.2 [klein] 4B pipeline [8]. Some are edits or crops from generated sheets. Four later synthetic replacements affect three training cases and one case in the original evaluation. The package freezes the tensors used here and records generation metadata where available.",
)
y = table(
    y + 6,
    ["Partition", "Images", "Source groups", "Use"],
    [
        ["Training", "133", "99", "Updates to network weights"],
        ["Development", "8", "8", "Checkpoint selection"],
        ["Original evaluation", "20", "20", "Recheck after prior use"],
        ["Extension", "103", "103", "All remaining eligible cases"],
    ],
    [138, 65, 96, M - 299],
    size=10.3,
    h=23,
    align=["left", "right", "right", "left"],
)
y = note(
    y + 16,
    "Table 1. Recorded edit lineages stay within partitions. The grouping conservatively retains earlier parent links for two replacements. Distinct source records cannot rule out repeated identities or visual similarity.",
)
y = head(y + 12, "Targets and fitting")
y = para(
    y,
    "The clean references are soft alpha masks from estimated and curated cutouts. Their construction combined the same hair segmenter, semantic person masks, local edge and color rules, and some style-specific corrections. This can correlate their errors with those of the system being evaluated. Each training pack contains 192 x 192 RGB, reference alpha, a weakened prior made with a 320-pixel version of the base graph, and two eye points.",
)
y = para(
    y + 4,
    "Training draws eight examples per step with replacement. It perturbs scale, pose, lighting, color, the background, eye locations and the prior. All recipes already include occasional ellipses that remove both the label and prior beneath them. Each of 2,700 CPU updates uses AdamW [9], weight decay 0.003, a one-cycle schedule peaking at 0.004 and a gradient norm limit of 2.",
)
y = para(
    y + 4,
    "The loss adds pixelwise binary cross-entropy to 0.42 times a soft Dice loss [10]. For prediction p and alpha a, this Dice loss is 1 - (2 sum(p a) + 1) / (sum(p + a) + 1) per image. The first checkpoint with the highest mean clean development IoU wins. Selection uses the direct 96 x 96 output.",
)
y = head(y + 10, "Paired comparisons")
y = para(
    y,
    "The benchmark evaluates 384 x 384 portraits on a 512 x 512 mask grid. Threshold probabilities and alpha at 0.5. IoU divides the intersection by the union. Each portrait has equal weight. A failed face check would keep the prior for the guarded comparison. All 123 cases passed the benchmark check.",
)
y = para(
    y + 4,
    "For each contrast, resample whole portraits within a partition 20,000 times with replacement [11]. The 500th and 19,500th ordered means give the 95% interval. Average matched seeds within a portrait first. These descriptive intervals condition on the trained weights and observed cases. They omit label, model-selection and population uncertainty.",
)
end()

# 4. Primary results
begin("03   /   Clean portraits", "Clean portraits and extreme cases")
y = title(89, "The mean hides a few large changes")
y = para(
    y,
    "The historical refiner predates the current training packs. The following comparison runs that exact weight file against the current inputs. Direct uses only bilinear enlargement of the network output. Fixed adds luminance guidance and a constant blend. Guarded applies the complete decision rules.",
)
rows = []
for title_, k in [
    ("MediaPipe base", "base"),
    ("Direct output", "direct"),
    ("Fixed blend", "fixed"),
    ("Guarded blend", "guarded"),
]:
    rec = b["scores"][k]
    rows.append([title_, f(iou(a, k)), f(rec["iou"]), f(rec["precision"]), f(rec["recall"]), f(rec["mae"])])
y = table(
    y + 7,
    ["Method", "A IoU", "B IoU", "B precision", "B recall", "B MAE"],
    rows,
    [125, 66, 69, 91, 74, M - 425],
    hi=(3,),
)
y = note(
    y + 16,
    "Table 2. A is the original set (20), B the extension (103). MAE is mean absolute probability error against soft alpha over all pixels. Every other column uses binary masks. Higher is better except for MAE.",
)
y = para(
    y + 8,
    f"Guarded minus base IoU averaged {change(gain(a)['mean'])} in A, 95% interval {ci(gain(a))}, and {change(gain(b)['mean'])} in B, {ci(gain(b))}. In B, {gain(b)['positive']} improved, {gain(b)['tied']} tied and {gain(b)['negative']} declined. Dropping the three largest improvements lowered the B mean gain to {f(b['meanWithoutTopThree'])}. The median was {f(gain(b)['median'])}.",
)
y = para(
    y + 3,
    f"The fixed blend produced the highest mean clean IoU. Guarding changed B IoU by {change(b['guardedVsFixed']['mean'])}, {ci(b['guardedVsFixed'])}, relative to that blend. This comparison changes several rules together. It cannot assign the cost to any one rule.",
)
y += 9
step = (M + 9) / 4
for i, desc in enumerate(["Synthetic input", "Base", "Guarded", "Proxy target"]):
    label(L + i * step, y, desc)
y += 10
for key in ["B055", "B070"]:
    web.plates(
        [
            key + " input",
            "Base " + f(raw[key]["base"]["iou"]),
            "Guarded " + f(raw[key]["guarded"]["iou"]),
            "Reference",
        ],
        [key + "-" + z for z in ("rgb", "base", "guarded", "target")],
        key + " synthetic example",
    )
    h = step - 9
    for i, suffix in enumerate(["rgb", "base", "guarded", "target"]):
        x = L + i * step
        pdf.drawImage(ImageReader(str(HERE / "figures" / f"{key}-{suffix}.png")), x, H - y - h, h, h)
    y += h + 12
    for i, desc in enumerate(
        [
            key,
            "IoU " + f(raw[key]["base"]["iou"]),
            "IoU " + f(raw[key]["guarded"]["iou"]),
            "Delta " + change(raw[key]["guarded"]["iou"] - raw[key]["base"]["iou"]),
        ]
    ):
        text(L + i * step, y, desc, 9.3, HEAD, TEAL if i != 3 or key == "B055" else RUST)
    y += 12
y = note(
    y + 3,
    "Figure 2. The largest gain and loss in B, selected by signed IoU change. B055 recovers much of the missed silhouette. In B070 the extra area reduces precision. These are deliberately extreme cases.",
)
end()

# 5. Failure probe
begin("04   /   Negative controls", "Known negatives and matched training")
y = title(89, "A dark object can look like hair")
y = para(
    y,
    "On each portrait replace x in [144, 240) and y in [60, 96) with an opaque neutral rectangle. Set all channels to either 36 or 220 on the 8-bit scale. Run the base network again. Holding clean eye locations fixed isolates mask behavior from detector movement. Count hair in the interior [194, 318) by [82, 126) on the output grid, leaving 5,456 known negatives.",
)
controls = b["controls"]
y += 4
label(L, y, "Dark rectangle    /    mean interior error in the extension")
y += 22
for name, k in [
    ("Base", "base"),
    ("Direct", "direct"),
    ("Fixed blend", "fixed"),
    ("Guarded blend", "guarded"),
]:
    v = controls["36"][k]
    web.bar(name, v)
    text(L, y + 4, name, 10.2, HEAD, INK)
    box(L + 109, y - 6, M - 169, 11, LIGHT)
    box(L + 109, y - 6, (M - 169) * v, 11, TEAL if k == "base" else RUST)
    text(R, y + 4, pct(v, 2), 10.6, HEAD, INK, "right")
    y += 23
y = note(
    y + 1,
    "Figure 3. Share of the opaque interior labeled hair, on a 0 to 100% scale. Lower is better. The base model makes fewer errors than any refinement here.",
)
y = para(
    y + 8,
    f"The guarded correction increased dark-object error by {f(controls['36']['diff']['mean'] * 100, 2)} percentage points over the base model, 95% interval {ci(controls['36']['diff'], 100, 2)}. It reduced error by {100 * abs(controls['36']['vsFixed']['mean']):.2f} points relative to fixed blending. For the light object, base and guarded errors were {pct(controls['220']['base'], 2)} and {pct(controls['220']['guarded'], 2)}. These probes deliberately place an object near the crown. They give no frequency estimate for everyday scenes.",
)
y = head(y + 11, "A matched training intervention")
y = para(
    y,
    "After seeing this failure, the experiment paired a fresh standard fit with a second fit that adds rectangles. As with random erasing [12], the intervention removes visual evidence during training. It also zeros the covered target, softens the border, and either keeps the prior or substitutes a random flat probability with equal chances. This permits disagreement between the prior and the visible surface.",
)
y = para(
    y + 4,
    "A separate random stream adds a rotated rectangle to 42% of draws. Four in five colors come from the darker range. Seeds 6217, 6218 and 6219 use the same underlying batch and augmentation stream in each arm. These refits use the frozen packs, so their results differ slightly from the historical file.",
)
rows = []
for seed in [6217, 6218, 6219]:

    def run(cond, group):
        return pairs[cond]["runs"][str(seed) + "-" + group]

    rows.append(
        [
            str(seed),
            f(run("clean", "refit")),
            f(run("clean", "covers")),
            pct(run("dark", "refit"), 2),
            pct(run("dark", "covers"), 2),
        ]
    )
y = table(
    y + 5,
    ["Seed", "Standard IoU", "Flat IoU", "Standard error", "Flat error"],
    rows,
    [74, 114, 91, 121, M - 400],
    size=10,
    h=22,
)
y = note(
    y + 16,
    "Table 3. Each row covers the same 103 portraits. IoU uses clean frames, error the dark rectangle. Flat indicates training with the extra solid rectangles. No seed was selected for reporting.",
)
end()

# 6. Controlled comparison
begin("05   /   Shape and texture", "Separating shape from texture")
y = title(89, "Changing only the surface pattern")
y = para(
    y,
    f"Across three seeds, flat-cover training changed clean IoU by {change(pairs['clean']['diff']['mean'])}, 95% interval {ci(pairs['clean']['diff'])}. For the dark rectangle its mean error fell by {100 * abs(pairs['dark']['diff']['mean']):.2f} percentage points, with a signed interval of {ci(pairs['dark']['diff'], 100, 2)}. Error on a striped, tilted ellipse remained {pct(pairs['ellipse']['covers'])}, above the unrefined segmenter's {pct(pairs['ellipse']['base'])}.",
)
y = head(y + 10, "Matching color, area and pose")
y = para(
    y,
    "The first rectangle and ellipse differ in more than texture. A follow-up crossed solid and striped fills with two shapes. Both shapes have center (144, 72) and the same rotation, with major axis direction (0.8, 0.6). The ellipse has radii 46 and 21. Multiplying these radii by half the square root of pi gives the half-widths of an equal-area rectangle.",
)
y = para(
    y + 4,
    "A pixel has RGB (g, g + 6, g + 11). The stripes alternate g = 40 and 66 in a 5 to 6 ratio, with phase (x + 2y) modulo 11. The solid fill uses the rounded average g = 54. Score the inner 80% of both linear dimensions. Each core contains 3,438 output pixels. The six trained files are unchanged.",
)
y += 7
cells = context["cells"]
grouplabels = [
    ("flatBox", "Solid rectangle"),
    ("stripeBox", "Striped rectangle"),
    ("flatOval", "Solid ellipse"),
    ("stripeOval", "Striped ellipse"),
]
label(L, y, "Interior error after training with flat rectangles")
y += 13
for name, desc in grouplabels:
    val = cells[name]["inside"]["covers"]
    web.bar(desc, val)
    text(L, y + 11, desc, 10.5, HEAD, INK)
    box(L + 120, y + 1, M - 187, 12, LIGHT)
    box(L + 120, y + 1, (M - 187) * val, 12, RUST if name.startswith("stripe") else TEAL)
    text(R, y + 11, pct(val, 2), 10.6, HEAD, INK, "right")
    y += 24
y = note(
    y + 6,
    "Figure 4. The same three models see the same portraits in all four conditions. Bars use a 0 to 100% scale. The solid ellipse bar is small because fewer than 1% of its interior pixels were labeled hair.",
)
c = context["contrasts"]["covers"]
y = para(
    y + 9,
    f"Stripes increased the flat-trained model's error by {f(c['box']['mean'] * 100, 2)} points on rectangles, {ci(c['box'], 100, 2)}, and by {f(c['oval']['mean'] * 100, 2)} on ellipses, {ci(c['oval'], 100, 2)}. The ellipse increase minus the rectangle increase was {pp(c['ovalMinusBox']['mean'])} points, {ci(c['ovalMinusBox'], 100, 2)}. This establishes sensitivity to the tested pattern under these rendering choices.",
)
y = head(y + 9, "Does the method also remove visible hair?")
d = cells["dark"]
e = cells["flatBox"]
y = para(
    y,
    f"Outside each object, exclude every pixel within a three-source-pixel square margin. On the original dark rectangle, exterior IoU moved from {f(d['iou']['refit'])} to {f(d['iou']['covers'])}, with a change interval of {ci(d['iou']['diff'])}. On the matched solid rectangle, recall moved from {f(e['recall']['refit'])} to {f(e['recall']['covers'])}, {ci(e['recall']['diff'])}. The intervention can remove some hair as well as the cover.",
)
y = note(
    y + 6,
    "The cases and probes were examined in sequence. These intervals are descriptive and carry no multiple-comparison correction. The study did not preregister a confirmatory hypothesis.",
)
# The illustrated seed is fixed by the walkthrough, not chosen on test performance.
example = next(row for row in read("research/mixed.json")["rows"] if row["key"] == "B070")["dark"]
names = ["input", "prior", "refit", "covers", "mixed"]
labels = ["Input", "Base", "Standard", "Flat", "Mixed"]
y += 1
tile = (M - 4 * 9) / 5
for i, name in enumerate(names):
    x = L + i * (tile + 9)
    if i:
        labels[i] += " " + pct(example["base" if name == "prior" else "6217-" + name]["inside"])
    pdf.drawImage(ImageReader(str(HERE / "figures" / f"occlusion-{name}.png")), x, H - y - tile, tile, tile)
    text(x, y + tile + 11, labels[i], 8.7, HEAD, INK)
web.plates(labels, ["occlusion-" + name for name in names], "B070 dark cover, seed 6217")
y = note(
    y + tile + 28,
    "Figure 5. B070 with the dark rectangle and seed 6217. Rust marks errors inside the scored core. The next section describes mixed training. This is a single demonstration, not a cohort estimate.",
)
end()

# 7. Third training arm
begin("06   /   Transfer experiment", "A third recipe with varied textures")
y = title(89, "Texture training changes the tradeoff")
y = para(
    y,
    "One additional recipe tests whether a more varied fill helps. It reuses the three seeds, optimization schedule, image draws and rectangle geometry. A third random stream varies 75% of the added covers using a coarse random field, a sinusoid or two-level bands, with a weak smooth lighting gradient. The remaining covers stay flat.",
)
y = para(
    y + 4,
    "Two further objects use a fourth-power superellipse centered at (218, 88) with radii 41 and 19. The major axis points along (0.8, -0.6). One object has a 7 x 9 pixel checker pattern, the other a smooth two-axis color gradient. Both use the inner 80% of the radius for scoring. They test transfer on the same 103 backgrounds. All checkpoints were frozen before scoring.",
)
y += 4
rows = []
for k, label_ in [
    ("dark", "Dark"),
    ("light", "Light"),
    ("flatBox", "Solid box"),
    ("stripeBox", "Striped box"),
    ("flatOval", "Solid ellipse"),
    ("stripeOval", "Striped ellipse"),
    ("checker", "Checkerboard"),
    ("gradient", "Gradient"),
]:
    cell = mixed[k]["inside"]
    rows.append(
        [
            label_,
            *[pct(cell[z], 2) for z in ["base", "refit", "covers", "mixed"]],
            pp(cell["diff"]["mean"]),
            ci(cell["diff"], 100, 1),
        ]
    )
y = table(
    y,
    ["Test object", "Base", "Standard", "Flat", "Mixed", "Change", "95% interval"],
    rows,
    [98, 56, 69, 56, 55, 58, M - 392],
    size=9.7,
    h=23,
)
y = note(
    y + 16,
    "Table 4. Mean object-interior error. Lower is better. The change is mixed minus flat in percentage points. Base is the unrefined segmenter. Standard, flat and mixed average the same three training seeds.",
)
y = head(y + 11, "Where the improvement reverses")
d = mixed["dark"]["inside"]
t = mixed["stripeBox"]["inside"]
checker = mixed["checker"]["inside"]
y = para(
    y,
    f"On the striped box the mixed recipe reduced mean error by {100 * abs(t['diff']['mean']):.2f} points compared with flat training. On the checkerboard the reduction was {100 * abs(checker['diff']['mean']):.2f} points, yet the base model alone had only {pct(checker['base'], 2)} error. On the dark rectangle the mixed recipe increased error by {f(d['diff']['mean'] * 100, 2)} points. The direction of that regression was the same in all three seed pairs.",
)
m = mixed["clean"]
outside = mixed["stripeBox"]["iou"]
y = para(
    y + 4,
    f"Clean IoU was {f(m['refit'])} for standard, {f(m['covers'])} for flat and {f(m['mixed'])} for mixed training. The mixed-minus-flat change was {change(m['diff']['mean'])}, {ci(m['diff'])}. On the striped box the exterior IoU also changed by {change(outside['diff']['mean'])}, {ci(outside['diff'])}. Reducing error inside an object can coincide with reduced agreement elsewhere.",
)
y = callout(
    y + 7,
    "Interpretation",
    "None of the tested refiners consistently rejects unfamiliar objects. A deployment decision needs both visible-hair measurements and known negatives, with patterns representative of the intended camera setting.",
)
end()

# 8. Runtime, caveats, reproducibility and disclosure
begin("07   /   Discussion", "Runtime, limitations and reproducibility")
y = title(89, "What the CPU measurements include")
y = para(
    y,
    f"The timing run used {time['cpu']} hardware, Node.js {time['node']} on macOS arm64 and single-threaded LiteRT WebAssembly. After {time['warmups']} warm-ups, the benchmark made four calls for each of 123 images. It measured elapsed time for the historical network, with frames and eye points already in memory.",
)
rows = []
for key, desc in [
    ("base", "Base segmentation"),
    ("correction", "Additional correction"),
    ("both", "Two stages together"),
]:
    v = time["summary"][key]
    rows.append([desc, f(v["p50"], 2) + " ms", f(v["p95"], 2) + " ms"])
y = table(y + 5, ["Stage", "Median", "95th percentile"], rows, [233, 116, M - 349], hi=(2,), size=10.4, h=23)
y = note(
    y + 16,
    "Table 5. The combined percentiles use paired elapsed times. They exclude camera, image decoding, face detection, multi-person checks, cold start, rendering and network transfer. They do not measure phone frame rate.",
)
y = head(y + 11, "Limits and next evaluation")
y = para(
    y,
    "The test set is dominated by generated, front-facing studio portraits. Reused backgrounds, similar framing and label dependence constrain generalization. Real hands, jewelry, glasses, motion blur and changing light may produce different outcomes. No demographic comparisons, clinical assessments, hairstyle-generation ratings or commercial product rankings follow from these measurements.",
)
y = para(
    y + 4,
    "An independent follow-up should freeze the decision rule before collection, use consented video with subjects separated across splits, and obtain visible-hair masks from multiple annotators. Report boundary errors around ears and glasses, object leakage, frame-to-frame instability, abstentions and full device latency. Measure the effect on the final rendered preview separately.",
)
y = head(y + 9, "Reproducing the study")
y = para(
    y,
    f"The historical file has SHA-256 prefix {study['model'][:12]}. The frozen inputs produce a distinct standard refit for seed 6217, {refit['model'][:12]}, with extension IoU {f(iou(refit['extension'], 'guarded'))}. Two same-machine refits produced identical exported bytes. Other platforms may differ. Each training run includes its history, checkpoint step, exported model and per-portrait results.",
)
y = para(
    y + 4,
    "Run npm run verify to recheck the recorded analyses. The research guide gives the commands for inference, CPU training and export. The deployment gate, hair and skin demo, and paper source are in the same versioned repository.",
)
y += 6
url = "https://github.com/hanishkeloth/strandkit-research/tree/v0.1.0"
web.link(url, "Source for version 0.1.0")
text(L, y, url, 10.1, HEAD, TEAL, limit=M)
pdf.linkURL(url, (L, H - y - 3, L + stringWidth(url, HEAD, 10.1), H - y + 10), relative=0, thickness=0)
y = head(y + 23, "Scope of the public software")
y = note(
    y,
    "The skin appearance demo is a separate engineering example. It samples image color and contrast with geometric and segmentation checks. The hair study offers no validation of its readings. The browser demo loads local model files and computes the metrics on the device. A separate camera validation would be necessary to assess repeatability across lighting and hardware.",
)
end()

# 9. Clickable bibliography and disclosures
begin("08   /   Sources and disclosures", "References and disclosures")
y = title(89, "References")
refs = read("paper/references.json")
assert len(refs) == 12
web.refs(refs)
for i, (authors, work, url) in enumerate(refs, 1):
    text(L, y, f"[{i}]", 9.4, HEAD, TEAL)
    text(L + 29, y, authors, 10.4, HEAD, INK, limit=M - 160)
    short = (
        "arXiv " + url.rsplit("/", 1)[-1]
        if "arxiv.org" in url
        else "Model card"
        if "huggingface.co" in url
        else "Journal article"
        if "doi.org" in url
        else "Project page"
    )
    text(R, y, short, 9.35, SANS, TEAL, "right")
    btm = para(y + 14.5, work, L + 29, M - 32, 11.1, 13.1, SERIF, BODY)
    pdf.linkURL(url, (L, H - btm + 8, R, H - y + 10), relative=0, thickness=0)
    y = btm + 10
rule(y)
y = head(y + 26, "Authorship, data and interests")
y = para(
    y,
    "Hanish Keloth initiated the project and requested the CPU-first investigation. OpenAI Codex assisted with software development, experiment design and execution, analysis, figure production and writing. The study evaluates components of the author's own hairstyle project, which has a commercial application. No independent replication or peer review is claimed.",
    size=11.6,
    leading=15.1,
)
y = para(
    y + 4,
    "The study uses synthetic portraits only. No customer camera frames or commercial comparison outputs entered the reported training or evaluation. The project distributes its original code and refiner weights under Apache 2.0. Upstream components retain their own licenses.",
    size=11.6,
    leading=15.1,
)
y += 5
lic = "https://creativecommons.org/licenses/by/4.0/"
text(L, y, "Paper and project data © 2026 " + AUTHOR + "    /    CC BY 4.0", 9.7, HEAD, TEAL)
pdf.linkURL(lic, (L, H - y - 2, R, H - y + 10), relative=0, thickness=0)
end()
assert page == N
pdf.save()
web.finish(args.output.with_name("index.html"), AUTHOR, TITLE)
