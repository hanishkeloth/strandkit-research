"""Static research pages and machine-readable exports from the released measurements.

Uses only the Python standard library. No inference, credentials or remote requests.
"""

import csv
import hashlib
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://hanishkeloth.github.io/strandkit-research/"
REPO = "https://github.com/hanishkeloth/strandkit-research"
RELEASE = REPO + "/releases/tag/v0.1.0"
CODE = REPO + "/blob/v0.1.0/"
CC = "https://creativecommons.org/licenses/by/4.0/"
APACHE = "https://www.apache.org/licenses/LICENSE-2.0"
NAME = "Hanish Keloth"
TITLE = "Hair mask refinement under occlusion"
DATE = "2026-12-23"
PROFILE = SITE + "publications/"
PAPER = SITE + "paper/"
DATA = SITE + "data/"
FILM = SITE + "film/"
FILM_TITLE = "When stripes look like hair"
WIDE = FILM + "strandkit-wide.mp4"
POSTER = FILM + "poster.png"
POSTER_ALT = "A striped tile covers a curved lock of hair in Hanish Keloth’s 3D illustration."
WEIGHTS = "https://huggingface.co/Hanish/strandkit-hair-mask-refiner"
MEASUREMENTS = "https://huggingface.co/datasets/Hanish/strandkit-occlusion"
SPACE = "https://huggingface.co/spaces/Hanish/strandkit-mask-explorer"
LINKEDIN = "https://www.linkedin.com/posts/hanishkeloth_computervision-opensource-ugcPost-7541498376337432576-l5f-/"
X_POST = "https://x.com/hanishkeloth/status/2135733309405872241"
ALPHAXIV = "https://www.alphaxiv.org/abs/2612.hair-mask-refinement-occlusion"
QUORA = "https://www.quora.com/profile/Hanish-Keloth-1/When-does-a-hair-mask-mistake-stripes-for-hair"
DISCUSSION = "https://www.reddit.com/r/computervision/comments/1yrvecp/a_hair_mask_refiner_mislabeled_178_of_a_solid/"
PNG = SITE + "demo/strandkit-preview.png"
ALT = ("The Flat model marked 1.78% of a solid rectangle and 60.26% of its striped "
       "counterpart as hair. Means across 103 synthetic portraits and three seeds.")
PERSON = {
    "@type": "Person", "@id": PROFILE + "#author", "name": NAME, "url": PROFILE,
    "sameAs": ["https://github.com/hanishkeloth", "https://www.linkedin.com/in/hanishkeloth/",
               "https://x.com/hanishkeloth", "https://huggingface.co/Hanish"],
}
OBJECTS = {
    "dark": "Dark rectangle", "light": "Light rectangle", "flatBox": "Solid tilted rectangle",
    "stripeBox": "Striped rectangle", "flatOval": "Solid oval", "stripeOval": "Striped oval",
    "checker": "Checkerboard", "gradient": "Color gradient",
}
MODELS = {"base": "Base", "refit": "Standard", "covers": "Flat", "mixed": "Mixed"}
COPY = {
    "": ("StrandKit · Hair segmentation demo by Hanish Keloth",
         "Test an open-source CPU hair mask on synthetic portraits. Switch between solid and striped objects, or try on-device skin appearance sampling."),
    "paper/": (TITLE + " · " + NAME,
               "Hanish Keloth tests a CPU hair segmentation refiner on synthetic portraits. Read the preprint, download the PDF and inspect nine matched training runs."),
    "data/": ("Hair segmentation under occlusion · StrandKit dataset",
              "Download 8,240 measurements of hair mask errors on 103 synthetic portraits with eight opaque objects. Includes CSV, definitions and code by Hanish Keloth."),
    "publications/": ("Hanish Keloth · Computer vision research and publications",
                      "Research by Hanish Keloth on CPU hair segmentation and occlusion. Read the StrandKit preprint, cite it and reproduce its results with public code and data."),
    "film/": (FILM_TITLE + " · A StrandKit film by Hanish Keloth",
              "Watch a hair mask mistake stripes for hair. This 27-second animation shows one synthetic portrait and the results across 103 portraits and three training seeds."),
    "explore/": ("What fools a hair mask? · StrandKit mask explorer",
                 "Compare 8,240 precomputed hair segmentation masks across 103 synthetic portraits. Inspect each mistake by test object, model and training seed."),
}
# The version DOI identifies the archived paper. The software and CSV are separate.
DOI = "10.5281/zenodo.25569109"
PAPER_LINKS = (["https://doi.org/" + DOI] if DOI else []) + [ALPHAXIV]


def article():
    result = {
        "@type": "ScholarlyArticle", "@id": PAPER + "#article", "url": PAPER,
        "mainEntityOfPage": PAPER, "headline": TITLE, "name": TITLE, "author": PERSON, "sameAs": PAPER_LINKS,
        "datePublished": DATE, "inLanguage": "en", "isAccessibleForFree": True,
        "genre": "Technical preprint", "creativeWorkStatus": "Preprint", "version": "0.1.0",
        "license": CC, "image": PNG, "description": COPY["paper/"][1],
        "subjectOf": {"@type": "WebPage", "url": FILM, "name": FILM_TITLE},
        "keywords": ["hair segmentation", "occlusion", "MediaPipe", "CPU inference", "synthetic data"],
        "encoding": {"@type": "MediaObject", "encodingFormat": "application/pdf", "contentUrl": PAPER + "strandkit.pdf"},
        "isBasedOn": [{"@type": "Dataset", "url": DATA, "name": "StrandKit occlusion measurements"},
                      {"@type": "SoftwareSourceCode", "codeRepository": REPO, "name": "StrandKit Research"}],
    }
    if DOI:
        result["identifier"] = DOI
    return result


def meta(path):
    title, desc = COPY[path]
    url = SITE + path
    if path == "paper/":
        item = article()
    elif path == "explore/":
        item = {"@type": "WebApplication", "name": "StrandKit mask explorer", "url": url, "sameAs": SPACE,
                "description": desc, "author": PERSON, "applicationCategory": "EducationalApplication",
                "operatingSystem": "Any", "isAccessibleForFree": True, "image": PNG,
                "browserRequirements": "JavaScript, WebP, Canvas and DecompressionStream",
                "isBasedOn": {"@type": "Dataset", "name": "StrandKit occlusion measurements", "url": DATA},
                "citation": {"@type": "ScholarlyArticle", "url": PAPER, "identifier": DOI, "name": TITLE}}
    elif path == "film/":
        item = {
            "@type": "VideoObject", "@id": FILM + "#film", "name": FILM_TITLE,
            "url": FILM, "mainEntityOfPage": FILM, "description": desc,
            "thumbnailUrl": POSTER, "contentUrl": WIDE, "uploadDate": DATE,
            "duration": "PT27S", "encodingFormat": "video/mp4", "inLanguage": "en",
            "author": PERSON, "isAccessibleForFree": True,
            "isBasedOn": {"@type": "ScholarlyArticle", "name": TITLE, "url": PAPER},
        }
    elif path == "publications/":
        item = {"@type": "ProfilePage", "mainEntity": PERSON, "name": title, "url": url,
                "description": desc, "hasPart": [{"@id": PAPER + "#article", "@type": "ScholarlyArticle",
                  "name": TITLE, "url": PAPER, "identifier": DOI, "sameAs": PAPER_LINKS}]}
    elif path == "data/":
        item = {
            "@type": "Dataset", "@id": DATA + "#dataset", "name": "StrandKit occlusion measurements",
            "url": DATA, "sameAs": MEASUREMENTS, "creator": PERSON, "license": CC, "datePublished": DATE,
            "isAccessibleForFree": True, "version": "0.1.0", "description": desc,
            "keywords": ["computer vision", "hair segmentation", "occlusion", "synthetic portraits"],
            "measurementTechnique": "Share of the opaque object interior labeled hair at a 0.5 threshold",
            "variableMeasured": ["Interior false positive fraction", "Exterior IoU", "Exterior recall"],
            "citation": {"@type": "ScholarlyArticle", "name": TITLE, "url": PAPER, "identifier": DOI, "author": PERSON},
            "isBasedOn": CODE + "research/mixed.json",
            "distribution": [{"@type": "DataDownload", "contentUrl": DATA + "occlusion.csv",
                              "encodingFormat": "text/csv", "name": "Per-portrait measurements"}],
        }
    else:
        item = {
            "@type": "WebApplication", "name": "StrandKit Research", "url": SITE, "author": PERSON,
            "applicationCategory": "DeveloperApplication", "operatingSystem": "Any",
            "browserRequirements": "JavaScript, WebAssembly and Web Workers", "isAccessibleForFree": True,
            "description": desc, "image": PNG, "softwareVersion": "0.1.0",
            "citation": {"@type": "ScholarlyArticle", "name": TITLE, "url": PAPER},
            "isBasedOn": {"@type": "SoftwareSourceCode", "name": "StrandKit Research",
                          "codeRepository": REPO, "license": APACHE, "author": PERSON,
                          "programmingLanguage": ["JavaScript", "Python"]},
        }
    item["@context"] = "https://schema.org"
    fields = {"description": desc, "author": NAME, "robots": "index,follow,max-image-preview:large",
              "twitter:card": "summary_large_image", "twitter:creator": "@hanishkeloth",
              "twitter:title": title, "twitter:description": desc, "twitter:image": PNG,
              "twitter:image:alt": ALT}
    props = {"og:type": "article" if path == "paper/" else "website", "og:site_name": "StrandKit Research",
             "og:locale": "en_US", "og:title": title, "og:description": desc, "og:url": url,
             "og:image": PNG, "og:image:width": "1200", "og:image:height": "630",
             "og:image:type": "image/png", "og:image:alt": ALT}
    if path == "film/":
        fields.update({"twitter:image": POSTER, "twitter:image:alt": POSTER_ALT})
        props.update({"og:type": "video.other", "og:image": POSTER, "og:image:alt": POSTER_ALT,
                      "og:image:width": "1280", "og:image:height": "720", "og:video": WIDE,
                      "og:video:secure_url": WIDE, "og:video:type": "video/mp4",
                      "og:video:width": "1920", "og:video:height": "1080", "video:duration": "27"})
    if path == "paper/":
        props["article:published_time"] = DATE
        props["article:author"] = PROFILE
        fields.update(citation_title=TITLE, citation_author=NAME, citation_publication_date="2026/12/23",
                      citation_pdf_url=PAPER + "strandkit.pdf", citation_abstract_html_url=PAPER,
                      citation_technical_report_institution="StrandKit Research",
                      citation_technical_report_number="01", citation_language="en")
        if DOI:
            fields["citation_doi"] = DOI
    out = [f"<title>{escape(title)}</title>", f'<link rel="canonical" href="{url}">',
           f'<link rel="author" href="{PROFILE}">', f'<link rel="sitemap" type="application/xml" href="{SITE}sitemap.xml">']
    for kind, entries in [("name", fields), ("property", props)]:
        out.extend(f'<meta {kind}="{key}" content="{escape(val)}">' for key, val in entries.items())
    if path == "paper/":
        out += ['<link rel="alternate" type="application/pdf" href="strandkit.pdf">',
                '<link rel="alternate" type="application/x-bibtex" href="citation.bib">']
    if path == "data/":
        out += ['<link rel="alternate" type="text/csv" href="occlusion.csv">']
    encoded = json.dumps(item, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    out.append('<script type="application/ld+json">' + encoded + '</script>')
    return "\n".join(out)


def write(path, content):
    dest = ROOT / path
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(content.rstrip() + "\n", encoding="utf-8")


def page(path, main):
    write(path + "index.html", f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
{meta(path)}
<link rel="icon" href="../demo/mark.svg">
<link rel="stylesheet" href="../paper/screen.css">
<link rel="stylesheet" href="../demo/research.css">
</head><body>
<header><a href="../">StrandKit Research</a><a href="../paper/">Preprint</a><a href="../data/">Data</a><a href="../film/">Film</a><a href="{REPO}">GitHub ↗</a></header>
<main>{main}</main>
<footer><a href="../publications/">{NAME}</a><a href="../#stripes">Try the experiment</a>
<a href="../paper/strandkit.pdf">Download PDF</a><a href="{CC}">Paper and data · CC BY 4.0</a></footer>
</body></html>""")


def build():
    payload = json.loads((ROOT / "research/mixed.json").read_text())
    summary = json.loads((ROOT / "research/mixed-summary.json").read_text())
    assert len(payload["rows"]) == len({row["key"] for row in payload["rows"]}) == 103
    assert set(payload["areas"]) == set(OBJECTS)
    assert len(payload["digests"]) == 9
    table = []
    rows = []
    for obj, label in OBJECTS.items():
        vals = summary[obj]["inside"]
        table.append("<tr><th scope=\"row\">" + label + "</th>" +
                     "".join(f"<td>{100 * vals[k]:.2f}%</td>" for k in MODELS) + "</tr>")
        for entry in payload["rows"]:
            for key in ["base", *sorted(payload["digests"])]:
                seed, arm = ("", "base") if key == "base" else key.split("-")
                scores = entry[obj][key]
                inside, iou, recall = [scores[k] for k in ("inside", "iou", "recall")]
                assert all(0 <= x <= 1 for x in (inside, iou, recall))
                rows.append([entry["key"], obj, MODELS[arm], seed, payload["areas"][obj][1], inside, iou, recall])
    assert len(rows) == 8240
    (ROOT / "data").mkdir(exist_ok=True)
    csv_path = ROOT / "data/occlusion.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["portrait", "object", "model", "seed", "interior_pixels", "inside", "exterior_iou", "exterior_recall"])
        writer.writerows(rows)
    digest = hashlib.sha256(csv_path.read_bytes()).hexdigest()
    write("data/occlusion.csv.sha256", digest + "  occlusion.csv")
    page("data/", f"""
<section><div class="kicker">Open dataset · 23 December 2026</div>
<h1>Hair segmentation under occlusion</h1>
<p class="lead">How often does a model label an opaque object as hair?</p>
<p class="profile">Measured by <a href="../publications/">Hanish Keloth</a> · StrandKit Research · v0.1.0</p>
<p>Across 103 synthetic adult portraits, the model trained with solid rectangles marked
<strong>1.78%</strong> of a solid tilted rectangle as hair. With stripes on that same shape, the mean rose to
<strong>60.26%</strong>. Both measurements use the same position, angle, size and training seeds.</p>
<div class="download"><a class="primary" href="occlusion.csv" download>Download CSV · 8,240 rows</a>
<a href="occlusion.csv.sha256">SHA-256</a><a href="../explore/">Inspect all 8,240 masks ↗</a></div>
<p>Use <b>Copy case link</b> to share a comparison or <b>Save figure</b> to download a labeled PNG.
For a presentation without internet access, <a href="../explore/StrandKit-Offline.html" download>download the offline explorer (17.9 MB)</a> and open the HTML file in a recent desktop browser.</p>
<p class="source">On Hugging Face · <a href="{SPACE}">Open the Space</a> · <a href="{MEASUREMENTS}">Browse the dataset</a> · <a href="{WEIGHTS}">Get the model weights</a></p>
</section>
<section id="results"><h2>What changes with texture?</h2>
<p>Each cell is the mean percentage of the object interior classified as hair. Lower is better.
The base segmenter has no training seed in this experiment. Standard, Flat and Mixed average three matched seeds per portrait.</p>
<div class="scroll" tabindex="0" role="region" aria-label="Error table. Scroll horizontally on a small screen.">
<table><caption>Object interior marked as hair, across 103 portraits</caption>
<thead><tr><th scope="col">Object</th>{''.join('<th scope="col">' + s + '</th>' for s in MODELS.values())}</tr></thead>
<tbody>{''.join(table)}</tbody></table></div>
<p class="note">Flat adds solid covers during training. Mixed also adds texture. The dark horizontal rectangle and the striped tilted rectangle differ in shape and position. Use the solid tilted rectangle as the matched comparison for stripes.</p>
<p>Training on textures helped on some shapes and hurt on others. For example, Mixed reduced error on the striped rectangle to 45.77%, while its error on the dark rectangle rose from Flat’s 12.15% to 63.19%. No method won every comparison.</p>
<p class="source"><a href="../paper/">Read the methods and limitations</a> · <a href="{CODE}research/protocol.md">Study protocol</a></p></section>
<section id="columns"><h2>How to read the CSV</h2>
<p>The file holds 103 portraits × 8 objects × 10 outputs. These are repeated measurements on the same portraits. The sample size for a per-object comparison is 103.</p>
<dl class="fields">
<dt>portrait</dt><dd>Identifier in the 103-case extension. The 20 earlier cases are excluded.</dd>
<dt>object</dt><dd>Probe name used in <a href="{CODE}src/probes.js">the insertion code</a>. The matched rectangles are <code>flatBox</code> and <code>stripeBox</code>.</dd>
<dt>model</dt><dd>Base is MediaPipe. Standard, Flat and Mixed are trained CPU refiners. The original historical model is excluded from this paired comparison.</dd>
<dt>seed</dt><dd>6217, 6218 or 6219. This field is empty for the single Base measurement.</dd>
<dt>interior_pixels</dt><dd>Count of measured pixels in the object core on the 512 × 512 output grid. Boundary pixels are excluded.</dd>
<dt>inside</dt><dd>Fraction of interior pixels with hair probability ≥ 0.5. To reproduce the table, group by object and model, take the mean and multiply by 100.</dd>
<dt>exterior_iou</dt><dd>Intersection over union with the estimated hair mask outside a padded object boundary.</dd>
<dt>exterior_recall</dt><dd>Fraction of estimated hair recovered in that exterior region. Exterior scores use proxy labels that partly depend on MediaPipe.</dd>
</dl></section>
<section><h2>Reproduce and cite</h2>
<p>These synthetic probes measure one failure mode. They do not establish accuracy on people or video.
The <a href="{CODE}research/mixed.json">raw measurements</a> and
<a href="{REPO}/tree/v0.1.0/research">reproduction code</a> are public. The
<a href="{RELEASE}">full release</a> includes all 264 reduced synthetic examples, including training and development data.</p>
<p>Keloth, H. (2026). <a href="../paper/"><i>{TITLE}</i></a>. StrandKit Research, technical preprint 01.
<a href="https://doi.org/{DOI}">DOI {DOI}</a>. Data licensed under <a href="{CC}">CC BY 4.0</a>.</p>
<p class="source"><a href="../paper/citation.bib">BibTeX</a> · <a href="../paper/citation.ris">RIS</a> · <a href="{REPO}/blob/main/paper/discovery.py">CSV export source</a></p></section>""")
    # The short explanation and research thread show an exception as well as the headline case.
    example = next(row for row in payload["rows"] if row["key"] == "B070")
    reverse = next(row for row in payload["rows"] if row["key"] == "B051")

    def percent_pair(record):
        return [f'{100*record[obj]["6217-covers"]["inside"]:.2f}%' for obj in ("flatBox", "stripeBox")]

    primary, exception = percent_pair(example), percent_pair(reverse)
    assert primary == ["0.35%", "85.72%"] and exception == ["6.14%", "0.00%"]
    page("publications/", f"""
<section><div class="kicker">Computer vision · Publications</div><h1>Hanish Keloth</h1>
<p class="lead">I study where small computer vision models fail, and how to test those failures on a CPU.</p>
<p>In StrandKit, I looked at a problem that is easy to see in a hair preview. A model can pick up more hair and also recolor something in front of it. An opaque rectangle makes that second mistake measurable.</p>
<nav class="download" aria-label="Author profiles">{"".join(f'<a href="{url}" rel="me noopener">{label} ↗</a>' for label, url in zip(["GitHub","LinkedIn","X","Hugging Face"],PERSON["sameAs"],strict=True))}</nav>
</section>
<section id="strandkit"><div class="kicker">Technical preprint 01 · 23 December 2026</div>
<h2><a class="title" href="../paper/">{TITLE}</a></h2>
<p class="profile">Hanish Keloth · StrandKit Research · <a href="https://doi.org/{DOI}">DOI {DOI}</a> · <a href="{ALPHAXIV}">alphaXiv AI Track</a></p>
<p>The study compares a CPU hair mask refiner with the base segmenter and tests nine training runs against eight opaque objects. It reports results on 20 earlier synthetic portraits and 103 additional portraits separately.</p>
<p>In the additional set, average overlap with estimated hair masks rose from 0.8555 to 0.9005 with the original refiner. The same refiner also selected 86.7% of a dark rectangle as hair. Training on solid objects reduced some errors, but patterned objects remained difficult.</p>
<p class="note">AI-assisted research. This work has not been peer reviewed. Real-camera performance remains unmeasured.</p>
<div class="download"><a class="primary" href="../paper/">Read online</a><a href="../paper/strandkit.pdf">PDF · 9 pages</a>
<a href="../film/brief.pdf">One-page brief</a><a href="../paper/citation.bib">BibTeX</a><a href="../paper/citation.ris">RIS</a></div>
</section>
<section><h2>Try the experiment</h2>
<p>On <a href="../explore/#B070/box/Flat/6217/error">portrait B070</a>, adding stripes raised the share of the patch mislabeled as hair from {primary[0]} to {primary[1]}. On <a href="../explore/#B051/box/Flat/6217/error">portrait B051</a>, it fell from {exception[0]} to zero. Both examples use the Flat model and training seed 6217.</p>
<p>Run the <a href="../#solid">solid</a> and <a href="../#stripes">striped</a> tests on B070 in your browser, or <a href="{SPACE}">open the explorer on Hugging Face</a>.</p>
<div class="download"><a href="../film/">Watch the film</a><a href="../explore/">Compare masks</a><a href="../data/">Dataset</a><a href="{REPO}">Training code</a><a href="{WEIGHTS}">Model weights</a></div>
<p class="source">Read the <a href="{QUORA}">illustrated explanation on Quora</a> or join the <a href="{DISCUSSION}">methods discussion on r/computervision</a>. Reddit may ask you to sign in.</p>
<p class="source">Watch the short demonstration on <a href="{LINKEDIN}">LinkedIn</a> or <a href="{X_POST}">X</a>.</p>
</section>""")
    area = payload["areas"]["flatBox"][1]
    assert area == payload["areas"]["stripeBox"][1] == 3438
    # The video is a fixed export. Fail a rebuild if a reported number changes.
    sample = [example[obj]["6217-covers"]["inside"] for obj in ("flatBox", "stripeBox")]
    assert [round(x * area) for x in sample] == [12, 2947]
    cases = [("flatBox", "covers"), ("stripeBox", "covers"), ("stripeBox", "mixed"),
             ("dark", "covers"), ("dark", "mixed")]
    assert [f"{100*summary[k]['inside'][m]:.2f}" for k, m in cases] == [
        "1.78", "60.26", "45.77", "12.15", "63.19"]
    page("film/", f"""
<section class="watch" aria-labelledby="film-title">
<div class="kicker">Short film · 27 seconds</div>
<h1 id="film-title">{FILM_TITLE}</h1>
<p class="meta">By <a href="../publications/">{NAME}</a> · 23 December 2026 · Music and on-screen text</p>
<video controls playsinline preload="metadata" width="1920" height="1080" poster="poster.png"
       aria-labelledby="film-title" aria-describedby="film-caption" src="strandkit-wide.mp4">
  <track kind="descriptions" src="descriptions.vtt" srclang="en" label="English visual descriptions">
  <a href="strandkit-wide.mp4">Download the 27-second film</a>
</video>
<p class="note" id="film-caption">A hair mask labels each pixel as hair or background. What happens when a solid object covering the hair gets stripes?</p>
<div class="download"><a class="primary" href="../explore/">Inspect the masks ↗</a>
<a href="brief.pdf">One-page brief · PDF</a><a href="#transcript">Read the transcript</a><a href="../data/#results">See all results</a></div>
</section>
<section id="transcript"><h2>Visual transcript</h2>
<p class="meta">Instrumental music plays throughout. There is no narration.</p>
<dl class="fields timeline">
<dt>00:00</dt><dd>A 3D lock of hair turns. The tile across it flips from solid to striped. This opening shot illustrates the question.</dd>
<dt>00:05</dt><dd>Two copies of synthetic portrait B070 show the same patch over the hair. Only its pattern changes. The Flat refiner was trained with solid covers. This example uses seed 6217.</dd>
<dt>00:08</dt><dd>Green shows the hair mask and orange marks the mistakes inside the patch. Of 3,438 interior pixels, the model labels 12 as hair on the solid patch (0.35%) and 2,947 on the striped one (85.72%).</dd>
<dt>00:13</dt><dd>The chart switches to averages over 103 synthetic portraits and three training seeds. The Flat model mislabels 1.78% of the solid patch and 60.26% of the striped patch.</dd>
<dt>00:18</dt><dd>The Mixed model also saw textures during training. Error on the striped patch falls to 45.77%. Error on a separate dark rectangle rises from 12.15% to 63.19%.</dd>
<dt>00:23</dt><dd>The 3D illustration returns with an invitation to <a href="../#solid">test the solid patch</a> and <a href="../#stripes">compare the stripes</a>. No camera or account is needed.</dd>
</dl>
<p class="notice">These synthetic tests measure how much of an opaque object the model mistakes for hair. They do not establish real-camera accuracy. <a href="../paper/">Read the AI-assisted technical preprint</a>.</p>
</section>
<section><h2>Download and reproduce</h2>
<p>The short vertical cut ends after the averages. The widescreen version also compares two training methods.</p>
<p>For a class or presentation, print the <a href="brief.pdf">one-page research brief</a>. Its QR code opens the same B070 comparison. The <a href="{REPO}/tree/main/film">source files</a> include the Three.js animation, music, measured images and PDF layout.</p>
<div class="download"><a href="strandkit-wide.mp4" download>Widescreen · 27 s · 11.6 MB</a>
<a href="strandkit-portrait.mp4" download>Vertical · 19 s · 10.2 MB</a></div>
<p class="source"><a href="{WEIGHTS}">Model weights</a> · <a href="{MEASUREMENTS}">Dataset</a> ·
<a href="{RELEASE}">Code and synthetic inputs</a></p>
<p class="source">Join the discussion on <a href="{LINKEDIN}">LinkedIn</a> or <a href="{X_POST}">X</a>.</p>
</section>""")
    start, end = "<!-- discovery:start -->", "<!-- discovery:end -->"
    for src, page_id in [("demo/index.html", ""), ("explore/index.html", "explore/")]:
        text = (ROOT / src).read_text(encoding="utf-8")
        assert text.count(start) == text.count(end) == 1
        write(src, text.split(start)[0] + start + "\n    " + meta(page_id).replace("\n", "\n    ") +
              "\n    " + end + text.split(end)[1])
    video = f"""
<video:video>
  <video:thumbnail_loc>{POSTER}</video:thumbnail_loc>
  <video:title>{escape(FILM_TITLE)}</video:title>
  <video:description>{escape(COPY["film/"][1])}</video:description>
  <video:content_loc>{WIDE}</video:content_loc>
  <video:duration>27</video:duration>
  <video:publication_date>{DATE}</video:publication_date>
  <video:family_friendly>yes</video:family_friendly>
</video:video>
"""
    lines = [f"<url><loc>{SITE}{path}</loc><lastmod>{DATE}</lastmod>" +
             (video if path == "film/" else "") + "</url>" for path in COPY]
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n' +
          "\n".join(lines) + "\n</urlset>")
    ris = ["TY  - RPRT", "AU  - Keloth, Hanish", "TI  - " + TITLE, "PY  - 2026", "DA  - 2026/12/23",
           "PB  - StrandKit Research", "M1  - 01", "M3  - Technical preprint", "UR  - " + PAPER,
           "L1  - " + PAPER + "strandkit.pdf", "LA  - en", "N1  - AI-assisted preprint. No peer review."]
    if DOI:
        ris.append("DO  - " + DOI)
    write("paper/citation.ris", "\n".join([*ris, "ER  - "]))
    write("llms.txt", f"""# StrandKit Research by Hanish Keloth

> Open CPU hair mask refinement and occlusion research. The AI-assisted technical preprint uses synthetic portraits and estimated masks. It has not been peer reviewed and does not establish real-camera accuracy.

## Primary sources

- [{TITLE}]({PAPER}): Full paper, methods, limitations and references.
- [Version DOI {DOI}](https://doi.org/{DOI}): Open preprint by Hanish Keloth on Zenodo.
- [alphaXiv AI Track]({ALPHAXIV}) hosts the same preprint. Cite the Zenodo DOI above.
- [Interactive mask explorer]({SITE}explore/): All 8,240 binary outputs with individual measurements and paired comparisons.
- [Hugging Face Space]({SPACE}): The same explorer with case links and exportable research figures.
- [Author and publications]({PROFILE}): Hanish Keloth’s publication record for this project.
- [Occlusion measurements]({DATA}): 8,240 observations on 103 synthetic portraits, eight objects and ten model outputs.
- [CSV]({DATA}occlusion.csv): Individual measurements, CC BY 4.0.
- [Reproducible release]({RELEASE}): Training code, original weights, 264 reduced synthetic examples and upstream license information.
- [Browser demonstration]({SITE}#stripes): Single case B070 with one training seed. No image upload is required.
- [Video and transcript]({FILM}): Watch the B070 comparison and see the two training methods compared.
- [One-page brief]({FILM}brief.pdf): A printable chart with a QR code to the same example. Cite the preprint for the complete study.
- [Model card and LiteRT weights]({WEIGHTS}): Four CPU refiner exports and their input requirements.
- [Dataset card]({MEASUREMENTS}): A mirror of the CSV and a Python example for checking the comparison.

## Interpreting the study

For the Flat refiner the mean fraction of the object interior mislabeled as hair was 1.78% for a solid tilted rectangle and 60.26% for its striped counterpart. These are error rates on object interiors. The original model's clean overlap score of 0.9005 uses estimated labels. No result measures commercial hairstyle generation quality, skin health or accuracy on real users.""")
    print(f"Published data build: {len(rows):,} rows · {digest}")


if __name__ == "__main__":
    build()
