#!/usr/bin/env python3
"""Weekly site backup (Dec 2026): reads a Site jobs log for manage/backup-links and makes one zip.

Usage: python3 make_backup.py LOG.txt OUT.zip
The log's JSON has files:[{as, url}] (1-hour read links): the newest daily catalogue copy and tables.json.gz.
Never prints the links.
"""
import json, re, sys, urllib.request, zipfile, io

log = open(sys.argv[1], encoding='utf-8').read()
log = re.sub(r'^\S+Z ', '', log, flags=re.M)          # GitHub log timestamps
files, seen = [], set()
for m in re.finditer(r'"as":\s*"([^"]+)",\s*"url":\s*"([^"]+)"', log):
    if m.group(1) not in seen: seen.add(m.group(1)); files.append((m.group(1), m.group(2)))
day = (re.search(r'"catalogueDay":\s*"([\d-]+)"', log) or [None, '?'])[1]
if not files: sys.exit('No backup links found in the log')
total = 0
with zipfile.ZipFile(sys.argv[2], 'w', zipfile.ZIP_STORED) as z:
    for name, url in files:
        data = urllib.request.urlopen(url, timeout=120).read()
        z.writestr(name, data); total += len(data)
    z.writestr('README.txt', f'Gigs in toon site backup.\ncatalogue/ = daily copy of the catalogue from {day} (gzipped JSON, as kept in Azure).\n'
               'tables.json.gz = every Table Storage table (visits, votes, Guess the Cover, Albums of the year, taps, memories...).\n')
print(f'{len(files)} files, {total // 1024} KB, catalogue copy {day}')
