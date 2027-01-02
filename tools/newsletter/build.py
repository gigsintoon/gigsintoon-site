import json, urllib.request, datetime, hashlib, os, html, random, io
from PIL import Image
B='https://www.gigsintoon.co.uk'
def get(p):
    return json.load(urllib.request.urlopen(B+p, timeout=30))
e=html.escape
today=datetime.date(2027,1,2)
MON=['January','February','March','April','May','June','July','August','September','October','November','December']
ordn=lambda n: f"{n}{'th' if 11<=n%100<=13 else {1:'st',2:'nd',3:'rd'}.get(n%10,'th')}"
# last 7 days anniversaries (public)
rels=[]
for i in range(7):
    d=today-datetime.timedelta(days=i)
    for r in get(f'/api/onthisday?month={d.month}&day={d.day}').get('releases',[]):
        r['_d']=d; r['_ago']=today.year-r['ReleaseYear']; rels.append(r)
big=sorted([r for r in rels if r['_ago']%5==0 and r['_ago']>0 and r.get('CoverUrl')], key=lambda r:(-r['_ago'], r['Artist']))[:6]
if len(big)<4: big+= [r for r in rels if r.get('CoverUrl') and r not in big][:4-len(big)]
week=get('/api/week')['days']
fav=get('/api/favourites'); up=(fav.get('upcoming') or [])[:4]
league=get('/api/guess?league=week')
gq=get('/api/guess')
atts=[]; 
def img(url, name):
    MB='https://gigsintoonmedia.blob.core.windows.net/media/'
    u=url  # full-size original; cropped and resized below
    data=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read()
    return save(data,name)
def save(data,name,ratio=1.0,w=472):
    # centre-crop to the same shape (square covers, 16:9 videos) so every card lines up
    im=Image.open(io.BytesIO(data)).convert('RGB'); W,H=im.size
    if W/H>ratio: nw=int(H*ratio); im=im.crop(((W-nw)//2,0,(W-nw)//2+nw,H))
    else: nh=int(W/ratio); im=im.crop((0,(H-nh)//2,W,(H-nh)//2+nh))
    im=im.resize((w,int(w/ratio)),Image.LANCZOS)
    fn=f'{len(atts):02d}-{name}.jpg'; im.save(fn,quality=85); atts.append(fn); return f'cid:att{len(atts)-1}'
cards=''
for r in big:
    src=img(r['CoverUrl'],'cover')
    when=f"{r['_ago']} years ago" if r['_ago'] else 'Out now'
    cards+=f'''<td width="50%" valign="top" style="padding:8px"><a href="{B}/day/{r['_d'].month:02d}-{r['_d'].day:02d}?utm_source=newsletter" style="text-decoration:none;color:#f1f2f4">
<img src="{src}" width="236" height="236" alt="{e(r['Title'])} by {e(r['Artist'])}" style="display:block;width:100%;max-width:236px;height:auto;border-radius:8px"></a>
<p style="margin:8px 0 2px;font:700 15px/1.3 Arial,sans-serif;color:#f1f2f4">{e(r['Artist'])}</p>
<p style="margin:0;font:14px/1.3 Arial,sans-serif;color:#c2c5cb">{e(r['Title'])}</p>
<p style="margin:4px 0 0;font:12px/1.3 Arial,sans-serif;color:#e8b04a">{when} · {ordn(r['_d'].day)} {MON[r['_d'].month-1]}</p></td>'''
rows=''.join(f'<tr>{"".join(cards.split("</td>")[i:i+2]).replace("<td","</td><td").lstrip("</td>")}</tr>' for i in range(0,0))
# simpler: build rows of 2
cl=[c+'</td>' for c in cards.split('</td>') if c.strip()]
rows=''.join('<tr>'+''.join(cl[i:i+2])+'</tr>' for i in range(0,len(cl),2))
wk=''.join(f'''<tr><td style="padding:6px 0;border-bottom:1px solid #34363d;font:14px Arial,sans-serif;color:#f1f2f4">{['Today','Tomorrow'][i] if i<2 else (today+datetime.timedelta(days=i)).strftime('%A')} <span style="color:#9a9ea6">{ordn(x['day'])} {MON[x['month']-1]}</span></td>
<td align="right" style="padding:6px 0;border-bottom:1px solid #34363d;font:14px Arial,sans-serif;color:#e8b04a">{x['releases']} release{'s' if x['releases']!=1 else ''}{f" · {x['gigs']} gig memor{'ies' if x['gigs']!=1 else 'y'}" if x['gigs'] else ''}</td></tr>''' for i,x in enumerate(week))
lg=''.join(f'<tr><td style="padding:4px 0;font:14px Arial,sans-serif;color:#f1f2f4">{["🥇","🥈","🥉"][i] if i<3 else i+1} {e(t["name"])}</td><td align="right" style="font:14px Arial,sans-serif;color:#9a9ea6">{t["points"]} pts</td></tr>' for i,t in enumerate(league.get('table',[])[:5]))
upl=''.join(f'<li style="margin:0 0 6px">{e(r["Artist"])} – <b>{e(r["Title"])}</b> <span style="color:#9a9ea6">({datetime.date.fromisoformat(r["ReleaseDate"][:10]).day} {MON[int(r["ReleaseDate"][5:7])-1]})</span></li>' for r in up)
SEP='<tr><td style="padding:28px 24px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="1" style="height:1px;line-height:1px;font-size:1px;background:#34363d">&nbsp;</td><td width="48" height="3" bgcolor="#e8b04a" style="width:48px;height:3px;line-height:3px;font-size:1px;background:#e8b04a">&nbsp;</td><td height="1" style="height:1px;line-height:1px;font-size:1px;background:#34363d">&nbsp;</td></tr></table></td></tr>'
_g=Image.open(io.BytesIO(urllib.request.urlopen(f"{B}/api/guess-image/{gq['day']}.jpg",timeout=60).read())).crop((110,100,970,960)); _b=io.BytesIO(); _g.save(_b,'JPEG')
gimg=save(_b.getvalue(),'guess',1.0,440)
MAXV=int(os.environ.get('MAXV','6'))  # Gmail test sends allow 10 images in all
vids=get('/api/youtube/latest?days=7')[:MAXV]
vc=[]
for v in vids:
    short=v.get('short')
    src=save(urllib.request.urlopen(v['thumb'],timeout=30).read(),'video',9/16 if short else 16/9,320 if short else 472)
    t=v['title'].split(' | ')
    w,h=(152,270) if short else (236,133)
    vc.append(f'''<td width="{33 if short else 50}%" valign="top" style="padding:6px"><a href="{v['url']}" style="text-decoration:none;color:#f1f2f4"><img src="{src}" width="{w}" height="{h}" alt="{e(v['title'])}" style="display:block;width:100%;max-width:{w}px;height:auto;border-radius:8px">
<p style="margin:6px 0 2px;font:700 13px/1.3 Arial,sans-serif;color:#f1f2f4">▶ {e(t[0])}</p>
<p style="margin:0;font:12px/1.3 Arial,sans-serif;color:#9a9ea6">{e(t[1]) if len(t)>1 else ''}</p></a></td>''')
per=3 if vids and all(v.get('short') for v in vids) else 2
vrows=''.join('<tr>'+''.join(vc[i:i+per])+'</tr>' for i in range(0,len(vc),per))
sec=lambda t, first=False: ('' if first else SEP)+f'<tr><td style="padding:{24 if not first else 28}px 24px 8px;font:700 20px Arial,sans-serif;color:#f1f2f4">{t}</td></tr>'
H=f'''<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>This week on Gigs in toon</title></head>
<body bgcolor="#0f1012" style="margin:0;background:#0f1012">
<div style="display:none;max-height:0;overflow:hidden">Big anniversaries, today's mystery cover, the league and new live videos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0f1012" style="background:#0f1012"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#1b1c20" style="max-width:560px;background:#1b1c20;border:1px solid #2c2e34;border-radius:14px;overflow:hidden">
<tr><td bgcolor="#141518" style="padding:24px 24px 6px;background:#141518;border-bottom:3px solid #e8b04a">
<p style="margin:0;font:800 26px Arial,sans-serif;color:#ffffff">Gigs in <span style="color:#e8b04a">toon</span></p>
<p style="margin:6px 0 16px;font:14px Arial,sans-serif;color:#c9ccd1">This week in my collection · {ordn(today.day)} {MON[today.month-1]} {today.year}</p></td></tr>
<tr><td style="padding:20px 24px 0;font:15px/1.5 Arial,sans-serif;color:#d8dadf">Hello! Here's what's been happening on Gigs in toon this week, and what's coming up. Thanks for being here. 🤘</td></tr>
{sec('🎂 Anniversaries this week', True)}
<tr><td style="padding:0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr>
{sec('📅 Coming up this week')}
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{wk}</table>
<p style="margin:10px 0 0;font:13px Arial,sans-serif;color:#9a9ea6">No spoilers – each day's releases appear on the site and socials on the day.</p></td></tr>
{sec('🕵️ Guess today\'s cover')}
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#101114" style="background:#101114;border:1px solid #34363d;border-radius:12px"><tr>
<td width="46%" valign="middle" style="padding:16px"><a href="{B}/guess?utm_source=newsletter"><img src="{gimg}" width="220" height="220" alt="Today's mystery cover, blurred" style="display:block;width:100%;max-width:220px;height:auto;border-radius:8px"></a></td>
<td valign="middle" style="padding:16px 18px 16px 4px;font:14px/1.5 Arial,sans-serif;color:#c9ccd1">
<p style="margin:0 0 8px;font:800 20px/1.25 Arial,sans-serif;color:#ffffff">Can you name it in <span style="color:#e8b04a">one guess?</span></p>
<p style="margin:0 0 4px">📅 Released in <b style="color:#ffffff">{gq['year']}</b></p>
<p style="margin:0 0 4px">💿 {e(gq.get('type') or 'Release')}</p>
<p style="margin:0 0 4px">🔤 Band starts with <b style="color:#ffffff">{e(gq.get('letter') or '?')}</b></p>
<p style="margin:0 0 14px">🎯 {gq.get('tally',{}).get('correct',0)} right so far today</p>
<a href="{B}/guess?utm_source=newsletter" style="display:inline-block;background:#e8b04a;color:#111;font:700 15px Arial,sans-serif;padding:11px 18px;border-radius:8px;text-decoration:none">Play now ›</a>
<p style="margin:10px 0 0;font:12px Arial,sans-serif;color:#8d9198">A new cover every day. Keep your streak going 🔥</p></td></tr></table></td></tr>
{sec('🏆 This week\'s league')}
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{lg}</table>
<p style="margin:10px 0 0;font:13px Arial,sans-serif;color:#9a9ea6">10 points for the fastest right answer each day, down to 1 point for everyone who gets it and adds a name.</p></td></tr>
{sec('💿 New releases on the way')}
<tr><td style="padding:0 24px"><ul style="margin:0;padding-left:18px;font:14px/1.4 Arial,sans-serif;color:#f1f2f4">{upl}</ul>
<p style="margin:10px 0 0;font:14px Arial,sans-serif"><a href="{B}/?page=upcoming&amp;tab=releases&amp;utm_source=newsletter" style="color:#e8b04a;font-weight:700">See everything coming up ›</a></p></td></tr>
{sec('▶️ New on YouTube this week')}
<tr><td style="padding:0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{vrows}</table></td></tr>
<tr><td style="padding:4px 24px 0;font:14px/1.5 Arial,sans-serif;color:#d8dadf"><p style="margin:8px 0 0"><a href="https://www.youtube.com/@gigsintoon" style="display:inline-block;background:#d62d20;color:#ffffff;font:700 15px Arial,sans-serif;padding:11px 18px;border-radius:8px;text-decoration:none">See all the videos</a></p></td></tr>
{SEP}
<tr><td align="center" style="padding:20px 24px 24px;font:13px/1.5 Arial,sans-serif;color:#9a9ea6;text-align:center">
<p style="margin:0 0 10px;font-size:14px"><a href="{B}/?utm_source=newsletter" style="color:#e8b04a;font-weight:700">gigsintoon.co.uk</a> · <a href="https://x.com/gigsintoon" style="color:#9a9ea6">X</a> · <a href="https://bsky.app/profile/gigsintoon.bsky.social" style="color:#9a9ea6">Bluesky</a> · <a href="https://www.instagram.com/gigsintoon" style="color:#9a9ea6">Instagram</a> · <a href="https://www.youtube.com/@gigsintoon" style="color:#9a9ea6">YouTube</a></p>
<p style="margin:0">You're getting this because you signed up on Gigs in toon. <a href="#" style="color:#9a9ea6">Unsubscribe</a> (link added when sign-ups go live).</p>
<p style="margin:8px 0 0;color:#e8b04a">TEST – sent to Michael only.</p></td></tr>
</table></td></tr></table></body></html>'''
open('newsletter.html','w').write(H)
json.dump(atts,open('atts.json','w'))
print(len(H), atts, [ (r['Artist'],r['Title'],r['_ago']) for r in big])
