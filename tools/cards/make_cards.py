#!/usr/bin/env python3
"""Gigs in toon branded post images (Dec 2026).

Makes two JPEGs per post in the house style (black #111214, gold #f2b134, Inter):
  <out>-X.jpg   1200x675  for X and Bluesky
  <out>-IG.jpg  1080x1350 for Instagram (card only, no second picture)

Usage: python3 make_cards.py cards.json OUTDIR
cards.json = [{
  "out": "2026-12-05 Stone Roses",          # file name stem
  "kind": "release" | "gig" | "run",
  "kicker": "On this day" | "Out today" | "Gig memory",
  "date": "5 December 1994",
  "small": "Album" (release type) | "Kung Fu Records Tour" (gig tour, optional),
  "headline": "The Stone Roses",            # band
  "sub": "Second Coming" (release title) | "with Audio Karate & Tsunami Bomb" (gig supports, optional),
  "box": venue for gigs; leave it out for releases (Michael, 4 Dec 2026: band, title,
         release type and date only – no chart/single/album-count facts on release cards),
  "foot": "32 years ago today" | "New release today" | "24 years ago tonight",
  "image": "https://gigsintoonmedia.blob.core.windows.net/media/..."   # cover or gig photo
}]
Releases with two or three covers (CD1, CD2, CD3 / 7", Dec 2026): add "image2" (and "image3")
  plus optional "labels": ["CD1", "CD2", "CD3"]; all the covers sit side by side on the one card.
Run posts (kind "run", Dec 2026): two pictures side by side, whole (not cropped):
  "image" = the route/stats screenshot, "image2" = the music screenshot;
  kicker "Today's run", date "5 December 2026", headline = e.g. "5K in 27:41" (only from the
  route screenshot; optional), sub = "Soundtrack: <Band> – <Album>" (optional).
Extra gig pictures (kind "photo", Dec 2026 – Michael: every extra photo/ticket on a gig memory post is branded too):
  one card per extra picture, the whole picture shown (not cropped) in a gold frame, with
  kicker "Gig memory", date, headline = band, "sub" = venue (optional), "label" = e.g.
  "Photo 2 of 3" or "The ticket". Use these as the 2nd, 3rd… images after the main gig card.
Needs: pip install playwright pillow && python3 -m playwright install chromium; Inter font installed.
Only use facts that are in the post's own text or the site.
"""
import json, os, sys, html, urllib.request, tempfile
from playwright.sync_api import sync_playwright
from PIL import Image

A = '#f2b134'
LOGO = 'https://gigsintoonmedia.blob.core.windows.net/media/social/Gigs%20in%20toon%20-%20logo.png'
CSS = "*{box-sizing:border-box;margin:0}body{margin:0;font-family:Inter,sans-serif;color:#ececec;background:#111214}"
e = lambda s: html.escape(s or '')

def pair(imgs, labels, size, border, radius):
    """Two covers side by side, each with a small label under it (CD1 / CD2)."""
    out = ''
    for i, u in enumerate(imgs):
        lab = f'<div style="margin-top:10px;text-align:center;font-size:{max(18, size // 14)}px;font-weight:800;color:{A};letter-spacing:.08em">{e(labels[i])}</div>' if labels and i < len(labels) else ''
        out += f'<div style="flex:none;width:{size}px"><div style="width:{size}px;height:{size}px;border-radius:{radius}px;overflow:hidden;border:{border}px solid {A};background:#1b1d21"><img src="{u}" style="width:100%;height:100%;object-fit:cover;display:block"></div>{lab}</div>'
    return out

def wide(c, img, logo, img2=None, img3=None):
    gig = c['kind'] == 'gig'
    fw, fh = (560, 420) if gig else (520, 520)
    sub = f'<div style="font-size:{26 if gig else 38}px;line-height:{1.25 if gig else 1.1};font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    small = f'<div style="font-size:22px;font-weight:600;color:#b8bcc4">{e(c.get("small"))}</div>' if c.get('small') else ''
    box = f'<div style="background:#1b1d21;border:1px solid #2c2f35;border-radius:14px;padding:14px 20px;font-size:22px;font-weight:600;line-height:1.35">{e(c.get("box"))}</div>' if c.get('box') else ''
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1200px;height:675px;padding:{56 if gig else 64}px;display:flex;gap:{52 if gig else 60}px;align-items:center">
{('<div style="flex:none;display:flex;gap:' + ('16' if img3 else '22') + 'px;align-items:flex-start">' + pair([u for u in (img, img2, img3) if u], c.get('labels'), 215 if img3 else 300, 4, 14) + '</div>') if img2 else f'<div style="flex:none;width:{fw}px;height:{fh}px;border-radius:16px;overflow:hidden;border:5px solid {A};background:#1b1d21"><img src="{img}" style="width:100%;height:100%;object-fit:cover;display:block"></div>'}
<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:{16 if gig else 18}px">
<div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:76px;height:76px"><div style="display:flex;flex-direction:column;gap:2px">
<span style="color:{A};font-weight:900;font-size:30px;letter-spacing:.12em;text-transform:uppercase;line-height:1.1">{e(c["kicker"])}</span>
<span style="font-size:30px;font-weight:800;line-height:1.1">{e(c["date"])}</span></div></div>
{small}
<div style="font-size:{56 if gig else 50}px;line-height:1.04;font-weight:900">{e(c["headline"])}</div>
{sub}
{box}
<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px 16px;margin-top:6px"><span style="font-size:22px;font-weight:800;color:{A}">{e(c["foot"])}</span><span style="font-size:22px;font-weight:800;color:#b8bcc4">www.gigsintoon.co.uk</span></div>
</div></div></body></html>'''

def tall(c, img, logo, img2=None, img3=None):
    gig = c['kind'] == 'gig'
    fw, fh = (920, 690) if gig else (800, 800)
    small = f'<div style="font-size:24px;font-weight:700;color:#b8bcc4;letter-spacing:.08em;text-transform:uppercase">{e(c.get("small"))}</div>' if gig and c.get('small') else ''
    sub = f'<div style="font-size:{36 if gig else 42}px;line-height:1.12;font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    box = f'<span style="background:#1b1d21;border:1px solid #2c2f35;border-radius:10px;padding:10px 18px;font-size:22px;font-weight:600">{e(c.get("box"))}</span>' if c.get('box') else ''
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1080px;height:1350px;padding:48px 80px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:{26 if gig else 28}px">
<div style="width:100%;display:flex;align-items:center;justify-content:space-between"><div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:72px;height:72px"><span style="color:{A};font-weight:800;font-size:24px;letter-spacing:.14em;text-transform:uppercase">{e(c["kicker"])}</span></div><span style="font-size:26px;font-weight:800">{e(c["date"])}</span></div>
{('<div style="display:flex;gap:' + ('22' if img3 else '30') + 'px;flex:none">' + pair([u for u in (img, img2, img3) if u], c.get('labels'), 292 if img3 else 445, 5, 18) + '</div>') if img2 else f'<div style="width:{fw}px;height:{fh}px;border-radius:20px;overflow:hidden;border:6px solid {A};background:#1b1d21;flex:none"><img src="{img}" style="width:100%;height:100%;object-fit:cover;display:block"></div>'}
<div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center">{small}<div style="font-size:{72 if gig else 54}px;line-height:1.04;font-weight:900">{e(c["headline"])}</div>{sub}</div>
<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:center"><span style="background:{A};color:#111214;font-weight:900;font-size:22px;padding:10px 18px;border-radius:10px">{e(c["foot"]).upper()}</span>{box}</div>
<div style="font-size:38px;font-weight:900">www.gigsintoon.co.uk</div>
</div></body></html>'''

def run_wide(c, img, img2, logo):
    head = f'<div style="font-size:44px;line-height:1.05;font-weight:900">{e(c.get("headline"))}</div>' if c.get('headline') else ''
    sub = f'<div style="font-size:26px;line-height:1.2;font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    frame = lambda u: f'<div style="flex:1;height:100%;border-radius:14px;overflow:hidden;border:4px solid {A};background:#1b1d21"><img src="{u}" style="width:100%;height:100%;object-fit:contain;display:block"></div>'
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1200px;height:675px;padding:44px 56px;display:flex;gap:44px;align-items:stretch">
<div style="flex:none;width:360px;display:flex;flex-direction:column;justify-content:center;gap:18px">
<div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:72px;height:72px"><div style="display:flex;flex-direction:column;gap:2px">
<span style="color:{A};font-weight:900;font-size:28px;letter-spacing:.12em;text-transform:uppercase;line-height:1.1">{e(c["kicker"])}</span>
<span style="font-size:26px;font-weight:800;line-height:1.1">{e(c["date"])}</span></div></div>
{head}{sub}
<div style="font-size:22px;font-weight:800;color:#b8bcc4;margin-top:8px">www.gigsintoon.co.uk</div>
</div>
<div style="flex:1;min-width:0;display:flex;gap:20px">{frame(img)}{frame(img2)}</div>
</div></body></html>'''

def run_tall(c, img, img2, logo):
    head = f'<div style="font-size:56px;line-height:1.05;font-weight:900">{e(c.get("headline"))}</div>' if c.get('headline') else ''
    sub = f'<div style="font-size:36px;line-height:1.15;font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    frame = lambda u: f'<div style="flex:1;height:100%;border-radius:18px;overflow:hidden;border:5px solid {A};background:#1b1d21"><img src="{u}" style="width:100%;height:100%;object-fit:contain;display:block"></div>'
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1080px;height:1350px;padding:48px 60px;display:flex;flex-direction:column;align-items:center;gap:26px">
<div style="width:100%;display:flex;align-items:center;justify-content:space-between"><div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:72px;height:72px"><span style="color:{A};font-weight:800;font-size:26px;letter-spacing:.14em;text-transform:uppercase">{e(c["kicker"])}</span></div><span style="font-size:26px;font-weight:800">{e(c["date"])}</span></div>
<div style="width:100%;flex:1;min-height:0;display:flex;gap:24px">{frame(img)}{frame(img2)}</div>
<div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center">{head}{sub}</div>
<div style="font-size:38px;font-weight:900">www.gigsintoon.co.uk</div>
</div></body></html>'''

def photo_wide(c, img, logo):
    sub = f'<div style="font-size:26px;line-height:1.2;font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    lab = f'<div style="align-self:flex-start;background:{A};color:#111214;font-weight:900;font-size:20px;padding:8px 14px;border-radius:10px;text-transform:uppercase;letter-spacing:.04em">{e(c.get("label"))}</div>' if c.get('label') else ''
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1200px;height:675px;padding:44px 52px;display:flex;gap:44px;align-items:stretch">
<div style="flex:none;width:340px;display:flex;flex-direction:column;justify-content:center;gap:18px">
<div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:72px;height:72px"><div style="display:flex;flex-direction:column;gap:2px">
<span style="color:{A};font-weight:900;font-size:26px;letter-spacing:.12em;text-transform:uppercase;line-height:1.1">{e(c["kicker"])}</span>
<span style="font-size:24px;font-weight:800;line-height:1.1">{e(c["date"])}</span></div></div>
<div style="font-size:44px;line-height:1.05;font-weight:900">{e(c.get("headline"))}</div>{sub}{lab}
<div style="font-size:22px;font-weight:800;color:#b8bcc4;margin-top:8px">www.gigsintoon.co.uk</div>
</div>
<div style="flex:1;min-width:0;border-radius:16px;overflow:hidden;border:5px solid {A};background:#1b1d21"><img src="{img}" style="width:100%;height:100%;object-fit:contain;display:block"></div>
</div></body></html>'''

def photo_tall(c, img, logo):
    sub = f'<div style="font-size:34px;line-height:1.15;font-weight:800;color:{A}">{e(c.get("sub"))}</div>' if c.get('sub') else ''
    lab = f'<span style="background:{A};color:#111214;font-weight:900;font-size:22px;padding:10px 18px;border-radius:10px;text-transform:uppercase">{e(c.get("label"))}</span>' if c.get('label') else ''
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:1080px;height:1350px;padding:48px 60px;display:flex;flex-direction:column;align-items:center;gap:24px">
<div style="width:100%;display:flex;align-items:center;justify-content:space-between"><div style="display:flex;align-items:center;gap:16px"><img src="{logo}" style="width:72px;height:72px"><span style="color:{A};font-weight:800;font-size:26px;letter-spacing:.14em;text-transform:uppercase">{e(c["kicker"])}</span></div><span style="font-size:26px;font-weight:800">{e(c["date"])}</span></div>
<div style="width:100%;flex:1;min-height:0;border-radius:20px;overflow:hidden;border:6px solid {A};background:#1b1d21"><img src="{img}" style="width:100%;height:100%;object-fit:contain;display:block"></div>
<div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center"><div style="font-size:58px;line-height:1.04;font-weight:900">{e(c.get("headline"))}</div>{sub}</div>
<div style="display:flex;gap:18px;align-items:center">{lab}<span style="font-size:34px;font-weight:900">www.gigsintoon.co.uk</span></div>
</div></body></html>'''

def fetch(url, path):
    with urllib.request.urlopen(url, timeout=60) as r, open(path, 'wb') as f: f.write(r.read())
    return 'file://' + path

def main(spec, outdir):
    os.makedirs(outdir, exist_ok=True)
    tmp = tempfile.mkdtemp()
    logo = fetch(LOGO, os.path.join(tmp, 'logo.png'))
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--allow-file-access-from-files'])
        for i, c in enumerate(json.load(open(spec))):
            img = fetch(c['image'], os.path.join(tmp, f'img{i}'))
            img2 = fetch(c['image2'], os.path.join(tmp, f'img{i}b')) if c.get('image2') else None
            img3 = fetch(c['image3'], os.path.join(tmp, f'img{i}c')) if c.get('image3') else None
            run, photo = c['kind'] == 'run', c['kind'] == 'photo'
            for tag, fn, (w, h) in (('X', run_wide if run else photo_wide if photo else wide, (1200, 675)), ('IG', run_tall if run else photo_tall if photo else tall, (1080, 1350))):
                page_path = os.path.join(tmp, f'c{i}{tag}.html')
                open(page_path, 'w').write(fn(c, img, img2, logo) if run else fn(c, img, logo) if photo else fn(c, img, logo, img2, img3))
                pg = b.new_page(viewport={'width': w, 'height': h})
                pg.goto('file://' + page_path); pg.wait_for_timeout(400)
                png = os.path.join(tmp, f'c{i}{tag}.png'); pg.screenshot(path=png); pg.close()
                out = os.path.join(outdir, f'{c["out"]}-{tag}.jpg')
                Image.open(png).convert('RGB').save(out, quality=92)
                print(out)
        b.close()

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
