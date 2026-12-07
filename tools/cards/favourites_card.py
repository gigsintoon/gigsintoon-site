#!/usr/bin/env python3
"""Gigs in toon "Followers' favourites" card (Dec 2026): the most-loved releases of a month, from the ❤️ on the site.

Usage: python3 favourites_card.py fav.json OUTDIR
fav.json = {"out": "2026-12-01 Followers favourites November 2026", "label": "November 2026",
            "list": [{"Artist": "...", "Title": "...", "ReleaseYear": 2009, "CoverUrl": "https://...", "Hearts": 12}, ...]}
(the list is /api/reacts/top?period=month&month=YYYY-MM → list; the first 5 are used)
Makes <out>-X.jpg (1200x675, X and Bluesky) and <out>-IG.jpg (1080x1350, Instagram).
Needs: pip install playwright && python3 -m playwright install chromium (or the system Chrome); Inter font.
"""
import json, os, sys, html
from playwright.sync_api import sync_playwright

A = '#f2b134'
LOGO = 'https://gigsintoonmedia.blob.core.windows.net/media/social/Gigs%20in%20toon%20-%20logo.png'
e = lambda s: html.escape(str(s or ''))
HEART = '<svg width="{s}" height="{s}" viewBox="0 0 24 24" style="flex:none"><path d="M12 20.5s-7.5-4.6-9.5-9.3C1.1 7.9 3.3 4.5 6.7 4.5c2.1 0 3.6 1.1 4.3 2.6h2c.7-1.5 2.2-2.6 4.3-2.6 3.4 0 5.6 3.4 4.2 6.7-2 4.7-9.5 9.3-9.5 9.3z" fill="' + A + '"/></svg>'


def thumb(u):
    base = 'https://gigsintoonmedia.blob.core.windows.net/media/'
    return base + 'thumbs/320/' + u[len(base):].split('?')[0] if u and u.startswith(base) and '/thumbs/' not in u else u


def cover(u, size, first):
    st = f"width:{size}px;height:{size}px;object-fit:cover;border-radius:{10 if size < 170 else 12}px;border:3px solid {A if first else '#2c2f35'};background:#1b1d21;display:block"
    return f'<img src="{thumb(u)}" style="{st}">' if u else f'<div style="{st}"></div>'


def page(d, w, h, ig):
    items = d['list'][:5]
    head = f'''<div style="display:flex;align-items:center;gap:18px"><img src="{LOGO}" style="height:{84 if ig else 64}px">
      <div><div style="font-size:{28 if ig else 22}px;font-weight:800;letter-spacing:.12em;color:{A};text-transform:uppercase">Followers' favourites</div>
      <div style="font-size:{44 if ig else 36}px;font-weight:900;line-height:1.1">{e(d['label'])}</div></div></div>'''
    if ig:   # a list, one row per release
        rows = ''.join(f'''<div style="display:flex;align-items:center;gap:24px">
          <div style="width:44px;font-size:44px;font-weight:900;color:{A};text-align:center">{i + 1}</div>
          {cover(r.get('CoverUrl'), 150, i == 0)}
          <div style="flex:1;min-width:0"><div style="font-size:34px;font-weight:800;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{e(r.get('Title'))}</div>
          <div style="font-size:28px;color:#b8bcc4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{e(r.get('Artist'))} · {e(r.get('ReleaseYear'))}</div></div>
          <div style="display:flex;align-items:center;gap:8px;font-size:34px;font-weight:800">{HEART.format(s=34)}{e(r.get('Hearts'))}</div></div>''' for i, r in enumerate(items))
        body = f'<div style="display:flex;flex-direction:column;gap:28px">{rows}</div>'
    else:    # covers side by side
        n = len(items); size = 190 if n >= 5 else 220
        cols = ''.join(f'''<div style="width:{size}px;display:flex;flex-direction:column;gap:8px">
          <div style="position:relative">{cover(r.get('CoverUrl'), size, i == 0)}
          <div style="position:absolute;top:-14px;left:-14px;width:44px;height:44px;border-radius:50%;background:{A};color:#111214;font-weight:900;font-size:24px;display:flex;align-items:center;justify-content:center">{i + 1}</div></div>
          <div style="font-size:21px;font-weight:800;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{e(r.get('Title'))}</div>
          <div style="font-size:18px;color:#b8bcc4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{e(r.get('Artist'))}</div>
          <div style="display:flex;align-items:center;gap:6px;font-size:20px;font-weight:800">{HEART.format(s=20)}{e(r.get('Hearts'))}</div></div>''' for i, r in enumerate(items))
        body = f'<div style="display:flex;gap:28px;justify-content:center">{cols}</div>'
    foot = f'<div style="font-size:{30 if ig else 22}px;font-weight:700;color:#9aa0a6">Tap ❤️ on your favourites at gigsintoon.co.uk</div>'
    return f'''<html><head><meta charset="utf-8"><style>*{{box-sizing:border-box;margin:0}}body{{margin:0;font-family:Inter,sans-serif;color:#ececec;background:#111214}}</style></head><body>
<div style="width:{w}px;height:{h}px;padding:{72 if ig else 48}px;display:flex;flex-direction:column;justify-content:space-between;border:8px solid {A}">{head}{body}{foot}</div></body></html>'''


def main():
    d = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
    with sync_playwright() as pw:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        b = pw.chromium.launch(**({'executable_path': exe} if exe else {}))
        for name, w, h, ig in [('X', 1200, 675, False), ('IG', 1080, 1350, True)]:
            p = b.new_page(viewport={'width': w, 'height': h})
            p.set_content(page(d, w, h, ig)); p.wait_for_load_state('networkidle'); p.wait_for_timeout(800)
            p.screenshot(path=os.path.join(out, f"{d['out']}-{name}.jpg"), type='jpeg', quality=92)
        b.close()


if __name__ == '__main__':
    main()
