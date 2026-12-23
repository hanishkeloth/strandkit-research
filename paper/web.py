"""Accessible HTML companion rendered from the same text and numbers as the PDF."""

from html import escape as e
from pathlib import Path

site = "https://hanishkeloth.github.io/strandkit-research/"
repo = "https://github.com/hanishkeloth/strandkit-research"
html = []


def start(title, author, edition):
    html.append(f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>{e(title)} · {e(author)}</title>
<meta name="description" content="Nine CPU training runs test how a small hair refiner responds to solid and textured obstacles on synthetic portraits. Technical preprint with data and code.">
<meta name="author" content="{e(author)}">
<meta name="citation_title" content="{e(title)}">
<meta name="citation_author" content="{e(author)}">
<meta name="citation_publication_date" content="2026/12/23">
<meta name="citation_pdf_url" content="{site}paper/strandkit.pdf">
<meta name="citation_technical_report_number" content="01">
<meta name="citation_language" content="en">
<link rel="canonical" href="{site}paper/">
<link rel="icon" href="../demo/mark.svg">
<link rel="stylesheet" href="screen.css"></head>
<body><header><a href="../">StrandKit Research</a>
<a href="{repo}">Code and data</a><a href="strandkit.pdf">Download PDF</a></header>
<main><article><section><div class="kicker">{e(edition)} · 23 December 2026</div>
<h1>{e(title)}</h1><p class="lead">A controlled study with 123 synthetic portraits</p>
<p class="profile"><a href="https://github.com/hanishkeloth">{e(author)}</a></p>""")


def section(s):
    html.append(f"</section><section><h2>{e(s)}</h2>")


def head(s):
    html.append(f"<h3>{e(s)}</h3>")


def para(copy, small=False):
    style = ' class="note"' if small else ""
    html.append(f"<p{style}>{e(copy)}</p>")


def table(cols, rows, hi):
    html.append(
        '<div class="scroll" role="region" aria-label="'
        + e(cols[0])
        + ' table" tabindex="0"><table><thead><tr>'
    )
    html.extend(f'<th scope="col">{e(v)}</th>' for v in cols)
    html.append("</tr></thead><tbody>")
    for i, row in enumerate(rows):
        attr = ' class="emphasis"' if i in hi else ""
        html.append(f"<tr{attr}>")
        html.extend(f"<td>{e(str(v))}</td>" for v in row)
        html.append("</tr>")
    html.append("</tbody></table></div>")


def plates(labels, names, alt):
    style = "plates five" if len(names) == 5 else "plates"
    html.append(f'<figure class="{style}">')
    for desc, name in zip(labels, names, strict=True):
        html.append(
            f'<div><img src="figures/{e(name)}.png" alt="{e(alt)}. {e(desc)}" width="384" height="384"><span>{e(desc)}</span></div>'
        )
    html.append("</figure>")


def stats(rows):
    html.append('<div class="stats">')
    for value, caption in rows:
        html.append(f"<span><b>{e(value)}</b> {e(caption)}</span>")
    html.append("</div>")


def bar(name, v):
    html.append(
        f'<div class="bar"><span>{e(name)}</span><progress max="1" value="{v}" aria-label="{e(name)} error"></progress><span>{100 * v:.2f}%</span></div>'
    )


def notice(heading, copy):
    html.append('<aside class="notice">')
    head(heading)
    para(copy)
    html.append("</aside>")


def link(url, desc):
    html.append(f'<p class="source"><a href="{e(url)}">{e(desc)}</a></p>')


def refs(rows):
    html.append("<ol>")
    for authors, work, url in rows:
        html.append(f'<li>{e(authors)}. <a href="{e(url)}">{e(work)}</a>.</li>')
    html.append("</ol>")


def finish(path, author, title):
    html.append(f"""<p class="source"><a href="https://creativecommons.org/licenses/by/4.0/">Paper and project data © 2026 {e(author)} · CC BY 4.0</a></p>
</section></article></main>
<footer><a href="../">Try the demo</a><a href="{repo}/blob/v0.1.0/CITATION.cff">Cite the project</a><a href="strandkit.pdf">Download the paper</a></footer>
</body></html>""")
    Path(path).write_text("\n".join(html) + "\n")
