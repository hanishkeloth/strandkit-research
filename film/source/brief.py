"""Rebuild the A4 study brief. Requires ReportLab 5.0.1 and Pillow 12.3.0."""
import csv
import os
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean
from datetime import datetime, timezone
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics as pm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF

os.environ['SOURCE_DATE_EPOCH']=str(int(datetime(2026,12,23,tzinfo=timezone.utc).timestamp()))
here=Path(__file__).resolve().parent
dest=Path(sys.argv[1]) if len(sys.argv)>1 else here.parent/'rendered'/'StrandKit-Brief.pdf'
dest.parent.mkdir(parents=True,exist_ok=True)
site='https://hanishkeloth.github.io/strandkit-research/'
doi='10.5281/zenodo.25569109'
case=site+'explore/#B070/box/Flat/6217/error'
paper='https://doi.org/'+doi
repo='https://github.com/hanishkeloth/strandkit-research'
author=site+'publications/'
source=here.parent/'study'/'occlusion.csv'
if not source.is_file():
    source=here.parents[1]/'data'/'occlusion.csv'
with source.open(encoding='utf-8',newline='') as stream:
    rows=list(csv.DictReader(stream))
assert len(rows)==8240
cells=defaultdict(list)
example={}
for r in rows:
    cells[r['model'],r['object'],r['portrait']].append(float(r['inside']))
    if (r['portrait'],r['model'],r['seed'])==('B070','Flat','6217'):
        example[r['object']]=(round(float(r['inside'])*int(r['interior_pixels'])),int(r['interior_pixels']))
assert example['flatBox']==(12,3438) and example['stripeBox']==(2947,3438)
names=['Base','Standard','Flat','Mixed']
def rates(m,o):
    series=[cells[m,o,'B%03d'%i] for i in range(1,104)]
    assert all(len(a)==(1 if m=='Base' else 3) for a in series)
    return [mean(a) for a in series]
pairs={m:[rates(m,o) for o in ['flatBox','stripeBox']] for m in names}
pct=lambda v:f'{100*v:.2f}%'
assert [pct(mean(a)) for a in pairs['Flat']]==['1.78%','60.26%']
assert sum(b>a+1e-7 for a,b in zip(*pairs['Flat']))==91
assert [pct(mean(rates(m,'dark'))) for m in ['Flat','Mixed']]==['12.15%','63.19%']
assert pct(mean(pairs['Mixed'][1]))=='45.77%'

fonts=Path('/System/Library/Fonts/Supplemental')
def face(name,fallback):
    path=fonts/(name+'.ttf')
    if not path.is_file():return fallback
    key='Brief'+name.replace(' ','')
    pm.registerFont(TTFont(key,str(path)))
    return key
S=face('Arial','Helvetica')
SB=face('Arial Bold','Helvetica-Bold')
T=face('Georgia','Times-Roman')
TI=face('Georgia Italic','Times-Italic')
W,H=A4
left=37
right=W-left
width=right-left
ink,muted,green,red,line,cream='#0E332E','#3C5A54','#006858','#AE431F','#C1D3CA','#F9F8F2'
bg='#E8F2EC'
c=canvas.Canvas(str(dest),pagesize=A4,lang='en',invariant=1,pageCompression=1)
c.setTitle('When stripes look like hair | StrandKit Research')
c.setAuthor('Hanish Keloth')
c.setCreator('StrandKit Research / ReportLab')
c.setSubject('A visual brief on the AI-assisted preprint Hair mask refinement under occlusion')
c.setKeywords('StrandKit, hair segmentation, synthetic portraits, occlusion, CPU, '+doi)
def label(x,y,s,size=11,font=S,color=ink,align='left',limit=None,url=None):
    w=pm.stringWidth(s,font,size)
    if align=='right':x-=w
    if align=='center':x-=w/2
    assert x>=left-2 and x+w<=right+2 and (limit is None or w<=limit),(x,y,s,w,limit)
    c.setFont(font,size);c.setFillColor(HexColor(color));c.drawString(x,H-y,s)
    if url:
        c.linkURL(url,(x-1,H-y-size*.23,x+w+1,H-y+size*.97),relative=0,thickness=0)
    return w
def rect(x,y,w,h,color):
    c.setFillColor(HexColor(color));c.rect(x,H-y-h,w,h,stroke=0,fill=1)
def rule(y):rect(left,y,width,.65,line)
def point(x,y,r,color):
    c.setFillColor(HexColor(color));c.circle(x,H-y,r,fill=1,stroke=0)
def bar(x1,x2,y,r,color):
    c.setLineWidth(r);c.setStrokeColor(HexColor(color));c.line(x1,H-y,x2,H-y)
rect(0,0,W,H,cream)
point(left+9,34,9,green)
c.setLineWidth(1.14);c.setStrokeColor(HexColor(cream));c.setLineCap(1)
for x0,y0,xa,ya,xb,yb in [(3.4,35.6,6,27,14.7,28.5),(5,37.6,8.2,29,15,31.3),(7.4,39,11,33.8,15,33.8)]:
    c.bezier(left+x0,H-y0,left+xa,H-ya,left+(xa+xb)/2,H-(ya+yb)/2,left+xb,H-yb)
label(left+24,38,'StrandKit Research',13,SB,green,url=site)
label(right,37,'COMPUTER VISION    /    23 DEC 2026',8.6,SB,green,'right')
rule(53)
pos=label(left-1,103,'When stripes ',40,T)
label(left-1+pos,103,'look like hair',40,TI,green)
label(left,128,'Hanish Keloth',12,SB,green,url=author)
label(left+93,128,'Hair mask refinement under occlusion',12,S,muted,url=paper)
label(left,160,'Across 103 synthetic portraits, the Flat model mistook 1.78% of a solid rectangle for hair.',12.25,S)
label(left,178,'Adding stripes raised the average to 60.26%. The size, angle and position stayed fixed.',12.25,S)
rule(199)
label(left,221,'One synthetic portrait',18,T)
label(right,220,'B070     /     FLAT MODEL     /     SEED 6217',8.8,SB,muted,'right')
g=22
pw=(width-g)/2
side=(pw-5)/2
for j,(k,title) in enumerate([('flatBox','Solid'),('stripeBox','Striped')]):
    x=left+j*(pw+g)
    label(x,243,title+' rectangle',11,SB)
    n,total=example[k]
    label(x+pw,243,pct(n/total),14,SB,red if j else green,'right')
    for i,suffix in enumerate(['','-mask']):
        xx=x+i*(side+5)
        # Register each graphic by pixel content so moving the working
        # directory does not change its internal PDF resource identifier.
        c.drawImage(ImageReader(str(here/'plates'/(k+suffix+'.png'))),xx,H-252-side,side,side)
        c.linkURL(case,(xx,H-252-side,xx+side,H-252),thickness=0)
    label(x,391,f'{n:,} of {total:,} interior pixels marked as hair',10.5,S,ink,limit=pw)
label(left,412,'Each image sits beside its mask. Green shows predicted hair. Orange marks errors inside the patch.',10,S,muted)
rule(428)
label(left,454,'Across 103 synthetic portraits',20,T)
label(left,474,'Mean share of the patch interior labeled as hair. Lower is better.',11,S,muted)
x0=left+153
x1=right-128
label(left,498,'MODEL',8.5,SB,muted)
label(x0,498,'0%',8.5,SB,muted,'center')
label((x0+x1)/2,498,'50%',8.5,SB,muted,'center')
label(x1,498,'100%',8.5,SB,muted,'center')
point(right-98,494.8,3.2,green)
label(right-90,498,'SOLID',8.5,SB,green)
rect(right-52,491.7,6.2,6.2,red)
label(right,498,'STRIPED',8.5,SB,red,'right')
rect(left-6,557,width+12,24,bg)
for x in [x0,(x1+x0)/2,x1]:rect(x-.36,504,.72,102,line)
for j,m in enumerate(names):
    y=517+26*j
    a,b=[mean(v) for v in pairs[m]]
    xa=x0+(x1-x0)*a
    xb=x0+(x1-x0)*b
    label(left,y+4,['Base (MediaPipe)','Standard (no covers)','Flat (solid covers)','Mixed (with textures)'][j],11,SB if j==2 else S)
    bar(x0,x1,y,.6,line);bar(xa,xb,y,2.1,'#708E83')
    point(xa,y,4.3,green);rect(xb-4,y-4,8,8,red)
    label(right-63,y+4,pct(a),11,SB if j==2 else S,green,'right')
    label(right,y+4,pct(b),11,SB if j==2 else S,red,'right')
label(left,626,'Each trained model averages three seeds per portrait. The base model runs once per portrait and patch.',10.5,S,muted)
label(left,653,'The trade-off',15,T)
label(left,672,'Adding stripes increased the Flat model’s error on 91 of 103 portraits. Training with textures (Mixed)',11,S)
label(left,688,'cut striped error to 45.77%, but raised error on a separate dark rectangle from 12.15% to 63.19%.',11,S)
rule(708)
label(left,734,'Explore all 8,240 masks',17.5,T,green,url=case)
label(left,753,'Scan the code or choose a link to compare models and inspect a case.',10.4,S,muted,limit=width-102)
links=[('Interactive demo',case),('Source code',repo),('Study data',site+'data/'),('27-second film',site+'film/')]
x=left
for name,url in links:
    w=label(x,774,name,10.2,SB,green,url=url)
    rect(x,777,w,.6,green)
    x+=w+21
assert x<=right-74
label(left,798,'AI-assisted preprint. No peer review. Real-camera accuracy remains unmeasured.',9.7,S,muted,limit=width-95)
label(left,814,'doi.org/'+doi,10.2,SB,green,url=paper)
label(left+207,814,'© 2026 Hanish Keloth   /   CC BY 4.0',9.6,S,muted,url='https://creativecommons.org/licenses/by/4.0/')
size=101.25
x=right-size
y=H-716-size
qr=QrCodeWidget(case,barLevel='M',barWidth=size,barHeight=size,barBorder=4,barFillColor=HexColor(ink))
d=Drawing(size,size)
d.add(qr)
rect(x,716,size,size,'#ffffff')
renderPDF.draw(d,c,x,y)
c.linkURL(case,(x,y,x+size,y+size),thickness=0)
c.showPage()
c.save()
print('Verified figures and wrote',dest.name)
