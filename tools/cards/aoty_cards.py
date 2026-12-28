#!/usr/bin/env python3
"""Gigs in toon "My albums of the year" cards (Dec 2026).

Usage: python3 aoty_cards.py aoty.json OUTDIR [--only teaser,overview,1,26]
aoty.json = {"year": 2026, "list": [{"pos": 1, "band": "...", "title": "...", "pick": "Swallow", "cover": "https://..."}, ...]}
Makes:
  teaser-X.jpg / teaser-IG.jpg       the grid with a ? in place of every cover (nothing given away)
  overview-X.jpg / overview-IG.jpg   every cover in a numbered grid (the round-up)
  NN-X.jpg / NN-IG.jpg               one card per album (number, band, album, favourite songs)
House style: black #111214, gold #f2b134, Inter, logo top left.
"""
import json, os, sys, html
from playwright.sync_api import sync_playwright

A = '#f2b134'
LOGO = 'https://gigsintoonmedia.blob.core.windows.net/media/social/Gigs%20in%20toon%20-%20logo.png'
CSS = "*{box-sizing:border-box;margin:0}body{margin:0;font-family:Inter,sans-serif;color:#ececec;background:#111214}"
e = lambda s: html.escape(str(s or ''))


def head(year, size, sub=None):
    s = f'<div style="font-size:{int(size*0.6)}px;font-weight:700;color:#b8bcc4">{e(sub)}</div>' if sub else ''
    return f'''<div style="display:flex;align-items:center;gap:16px"><img src="{LOGO}" style="width:{size*2}px;height:{size*2}px">
<div><div style="color:{A};font-weight:900;font-size:{size}px;letter-spacing:.12em;text-transform:uppercase;line-height:1.1">My albums of {year}</div>{s}</div></div>'''


def grid(d, w, h, cols, cell, ig, teaser=False, sub=None, foot=None):
    items = d['list']
    q = lambda r: f'<div style="width:100%;height:100%;border-radius:8px;border:2px solid #2c2f35;background:#1b1d21;display:flex;align-items:center;justify-content:center;font-size:{int(cell*0.5)}px;font-weight:900;color:{A}">?</div>'
    im = lambda r: f'<img src="{e(r["cover"])}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;border:{3 if r["pos"] == 1 else 2}px solid {A if r["pos"] == 1 else "#2c2f35"};display:block">'
    def wide1(r):
        # Instagram: #1 stretches across the whole first row (cover + band/title), so 2-26 fill a neat 5x5 below
        t = (f'<div style="font-size:52px;font-weight:900;color:{A}">#1</div><div style="font-size:34px;font-weight:800;color:#b8bcc4">To be revealed…</div>' if teaser else
             f'<div style="font-size:52px;font-weight:900;color:{A};line-height:1">#1</div><div style="font-size:38px;font-weight:900;line-height:1.1">{e(r["band"])}</div><div style="font-size:30px;font-weight:800;color:{A};line-height:1.15">{e(r["title"])}</div>')
        return f'''<div style="grid-column:1 / -1;height:{cell}px;display:flex;gap:28px;align-items:center;background:#1b1d21;border:3px solid {A};border-radius:12px;padding:0 28px 0 0;overflow:hidden">
<div style="flex:none;width:{cell}px;height:{cell}px">{q(r) if teaser else im(r).replace('border-radius:8px', 'border-radius:0').replace('border:3px', 'border:0px')}</div>
<div style="display:flex;flex-direction:column;gap:6px;min-width:0">{t}</div></div>'''
    tiles = ''.join(wide1(r) if (ig and r['pos'] == 1) else f'''<div style="position:relative;width:{cell}px;height:{cell}px">
{q(r) if teaser else im(r)}
<div style="position:absolute;top:-8px;left:-8px;min-width:{34 if ig else 28}px;height:{34 if ig else 28}px;padding:0 6px;border-radius:999px;background:{A};color:#111214;font-weight:900;font-size:{18 if ig else 15}px;display:flex;align-items:center;justify-content:center">{r['pos']}</div></div>''' for r in items)
    return f'''<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div style="width:{w}px;height:{h}px;padding:{56 if ig else 36}px {56 if ig else 44}px;display:flex;flex-direction:column;justify-content:space-between;border:8px solid {A}">
{head(d['year'], 30 if ig else 24, sub or (f"Top {len(items)} – the countdown starts today" if teaser else f"Top {len(items)} for {d['year']}"))}
<div style="display:grid;grid-template-columns:repeat({cols},{cell}px);gap:{20 if ig else 14}px;justify-content:center">{tiles}</div>
<div style="display:flex;justify-content:space-between;font-size:{26 if ig else 20}px;font-weight:800"><span style="color:{A}">{foot or ("Follow along – one by one from #" + str(len(items)) if teaser else "Full list and write-ups on the site")}</span><span style="color:#b8bcc4">www.gigsintoon.co.uk</span></div>
</div></body></html>'''


def one(d, r, w, h, ig):
    n = len(d['list'])
    pick = f'<div style="font-size:{30 if ig else 24}px;font-weight:600;color:#b8bcc4;line-height:1.3">Favourite{"s" if " & " in r.get("pick","") else ""}: <span style="color:#ececec;font-weight:800">{e(r["pick"])}</span></div>' if r.get('pick') else ''
    num = f'<div style="font-size:{120 if ig else 104}px;font-weight:900;color:{A};line-height:.9">#{r["pos"]}<span style="font-size:{34 if ig else 28}px;color:#b8bcc4;font-weight:800"> of {n}</span></div>'
    text = f'''{num}<div style="font-size:{58 if ig else 44}px;font-weight:900;line-height:1.05">{e(r["band"])}</div>
<div style="font-size:{44 if ig else 34}px;font-weight:800;color:{A};line-height:1.1">{e(r["title"])}</div>{pick}'''
    foot = f'<div style="display:flex;justify-content:space-between;width:100%;font-size:{26 if ig else 20}px;font-weight:800"><span style="color:{A}">Full list on the site</span><span style="color:#b8bcc4">www.gigsintoon.co.uk</span></div>'
    if ig:
        body = f'''<div style="width:{w}px;height:{h}px;padding:56px 80px;display:flex;flex-direction:column;justify-content:space-between;align-items:center">
<div style="width:100%">{head(d['year'], 26)}</div>
<img src="{e(r['cover'])}" style="width:720px;height:720px;object-fit:cover;border-radius:16px;border:5px solid {A}">
<div style="width:100%;display:flex;flex-direction:column;gap:12px">{text}</div>{foot}</div>'''
    else:
        body = f'''<div style="width:{w}px;height:{h}px;padding:56px 64px;display:flex;gap:56px;align-items:center">
<img src="{e(r['cover'])}" style="flex:none;width:540px;height:540px;object-fit:cover;border-radius:16px;border:5px solid {A}">
<div style="flex:1;min-width:0;height:540px;display:flex;flex-direction:column;justify-content:space-between">{head(d['year'], 22)}
<div style="display:flex;flex-direction:column;gap:12px">{text}</div>{foot}</div></div>'''
    return f'<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>{body}</body></html>'


def main():
    d = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
    only = None
    if '--only' in sys.argv: only = sys.argv[sys.argv.index('--only') + 1].split(',')
    jobs = []
    if not only or 'overview' in only:
        jobs += [('overview-X', grid(d, 1200, 675, 9, 108, False), 1200, 675), ('overview-IG', grid(d, 1080, 1350, 5, 160, True), 1080, 1350)]
    if not only or 'teaser' in only:
        jobs += [('teaser-X', grid(d, 1200, 675, 9, 108, False, True), 1200, 675), ('teaser-IG', grid(d, 1080, 1350, 5, 160, True, True), 1080, 1350)]
    if not only or 'buildup' in only:
        bs, bf = f"Top {len(d['list'])} – 1 day to go", "Revealed from 10am tomorrow"
        jobs += [('buildup-X', grid(d, 1200, 675, 9, 108, False, True, bs, bf), 1200, 675), ('buildup-IG', grid(d, 1080, 1350, 5, 160, True, True, bs, bf), 1080, 1350)]
    for r in d['list']:
        if only and str(r['pos']) not in only: continue
        jobs += [(f"{r['pos']:02d}-X", one(d, r, 1200, 675, False), 1200, 675), (f"{r['pos']:02d}-IG", one(d, r, 1080, 1350, True), 1080, 1350)]
    with sync_playwright() as pw:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        b = pw.chromium.launch(executable_path=exe) if exe else pw.chromium.launch()
        for name, page, w, h in jobs:
            p = b.new_page(viewport={'width': w, 'height': h})
            p.set_content(page, wait_until='networkidle')
            p.screenshot(path=os.path.join(out, name + '.jpg'), type='jpeg', quality=90)
            p.close(); print(name)
        b.close()


if __name__ == '__main__':
    main()
