# Weekly newsletter template (2 Jan 2027, test sent to Michael only). Builds newsletter.html plus inline cover images
# from the public API. Not wired to any mailing list yet – sign-ups to come with the membership work.
import json, urllib.request, datetime, hashlib, os, html, random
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
atts=[]; 
def img(url, name):
    MB='https://gigsintoonmedia.blob.core.windows.net/media/'
    u=MB+'thumbs/320/'+url[len(MB):].split('?')[0] if url.startswith(MB) else url
    data=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read()
    fn=f'{len(atts):02d}-{name}.jpg'; open(fn,'wb').write(data); atts.append(fn); return f'cid:att{len(atts)-1}'
cards=''
for r in big:
    src=img(r['CoverUrl'],'cover')
    when=f"{r['_ago']} years ago" if r['_ago'] else 'Out now'
    cards+=f'''<td width="50%" valign="top" style="padding:8px"><a href="{B}/day/{r['_d'].month:02d}-{r['_d'].day:02d}?utm_source=newsletter" style="text-decoration:none;color:#f2f2f2">
<img src="{src}" width="236" alt="{e(r['Title'])} by {e(r['Artist'])}" style="display:block;width:100%;max-width:236px;border-radius:8px"></a>
<p style="margin:8px 0 2px;font:700 15px/1.3 Arial,sans-serif;color:#f2f2f2">{e(r['Artist'])}</p>
<p style="margin:0;font:14px/1.3 Arial,sans-serif;color:#c9ccd1">{e(r['Title'])}</p>
<p style="margin:4px 0 0;font:12px/1.3 Arial,sans-serif;color:#e8b04a">{when} · {ordn(r['_d'].day)} {MON[r['_d'].month-1]}</p></td>'''
rows=''.join(f'<tr>{"".join(cards.split("</td>")[i:i+2]).replace("<td","</td><td").lstrip("</td>")}</tr>' for i in range(0,0))
# simpler: build rows of 2
cl=[c+'</td>' for c in cards.split('</td>') if c.strip()]
rows=''.join('<tr>'+''.join(cl[i:i+2])+'</tr>' for i in range(0,len(cl),2))
wk=''.join(f'''<tr><td style="padding:6px 0;border-bottom:1px solid #2b2d33;font:14px Arial,sans-serif;color:#f2f2f2">{['Today','Tomorrow'][i] if i<2 else (today+datetime.timedelta(days=i)).strftime('%A')} <span style="color:#a7abb2">{ordn(x['day'])} {MON[x['month']-1]}</span></td>
<td align="right" style="padding:6px 0;border-bottom:1px solid #2b2d33;font:14px Arial,sans-serif;color:#e8b04a">{x['releases']} release{'s' if x['releases']!=1 else ''}{f" · {x['gigs']} gig memor{'ies' if x['gigs']!=1 else 'y'}" if x['gigs'] else ''}</td></tr>''' for i,x in enumerate(week))
lg=''.join(f'<tr><td style="padding:4px 0;font:14px Arial,sans-serif;color:#f2f2f2">{["🥇","🥈","🥉"][i] if i<3 else i+1} {e(t["name"])}</td><td align="right" style="font:14px Arial,sans-serif;color:#a7abb2">{t["points"]} pts</td></tr>' for i,t in enumerate(league.get('table',[])[:5]))
upl=''.join(f'<li style="margin:0 0 6px">{e(r["Artist"])} – <b>{e(r["Title"])}</b> <span style="color:#a7abb2">({datetime.date.fromisoformat(r["ReleaseDate"][:10]).day} {MON[int(r["ReleaseDate"][5:7])-1]})</span></li>' for r in up)
sec=lambda t: f'<tr><td style="padding:28px 24px 8px;font:700 20px Arial,sans-serif;color:#f2f2f2">{t}</td></tr>'
H=f'''<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>This week on Gigs in toon</title></head>
<body style="margin:0;background:#0d0e10">
<div style="display:none;max-height:0;overflow:hidden">Big anniversaries, what's coming this week and the Guess the Cover league.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0e10"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#141518;border-radius:14px;overflow:hidden">
<tr><td style="padding:24px 24px 6px;background:#1c1d21;border-bottom:3px solid #e8b04a">
<p style="margin:0;font:800 26px Arial,sans-serif;color:#f2f2f2">Gigs in <span style="color:#e8b04a">toon</span></p>
<p style="margin:6px 0 16px;font:14px Arial,sans-serif;color:#a7abb2">This week in my collection · {ordn(today.day)} {MON[today.month-1]} {today.year}</p></td></tr>
<tr><td style="padding:20px 24px 0;font:15px/1.5 Arial,sans-serif;color:#d7d9dd">Hello! Here's what's been happening on Gigs in toon this week, and what's coming up. Thanks for being here. 🤘</td></tr>
{sec('🎂 Anniversaries this week')}
<tr><td style="padding:0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr>
{sec('📅 Coming up this week')}
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{wk}</table>
<p style="margin:10px 0 0;font:13px Arial,sans-serif;color:#a7abb2">No spoilers – each day's releases appear on the site and socials on the day.</p></td></tr>
{sec('🏆 Guess the Cover league')}
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{lg}</table>
<p style="margin:14px 0 0"><a href="{B}/guess?utm_source=newsletter" style="display:inline-block;background:#e8b04a;color:#111;font:700 15px Arial,sans-serif;padding:11px 18px;border-radius:8px;text-decoration:none">Play today's cover</a></p></td></tr>
{sec('💿 New releases on the way')}
<tr><td style="padding:0 24px"><ul style="margin:0;padding-left:18px;font:14px/1.4 Arial,sans-serif;color:#f2f2f2">{upl}</ul>
<p style="margin:10px 0 0;font:14px Arial,sans-serif"><a href="{B}/?page=upcoming&amp;tab=releases&amp;utm_source=newsletter" style="color:#e8b04a">See everything coming up ›</a></p></td></tr>
<tr><td style="padding:28px 24px 24px;font:13px/1.5 Arial,sans-serif;color:#8d9198;border-top:1px solid #2b2d33">
<p style="margin:0 0 8px"><a href="{B}/?utm_source=newsletter" style="color:#e8b04a">gigsintoon.co.uk</a> · <a href="https://x.com/gigsintoon" style="color:#a7abb2">X</a> · <a href="https://bsky.app/profile/gigsintoon.bsky.social" style="color:#a7abb2">Bluesky</a> · <a href="https://www.instagram.com/gigsintoon" style="color:#a7abb2">Instagram</a></p>
<p style="margin:0">You're getting this because you signed up on Gigs in toon. <a href="#" style="color:#a7abb2">Unsubscribe</a> (link added when sign-ups go live).</p>
<p style="margin:8px 0 0;color:#e8b04a">TEST – sent to Michael only.</p></td></tr>
</table></td></tr></table></body></html>'''
open('newsletter.html','w').write(H)
json.dump(atts,open('atts.json','w'))
print(len(H), atts, [ (r['Artist'],r['Title'],r['_ago']) for r in big])
