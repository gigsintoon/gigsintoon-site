"""Read Michael's MUSIC RELEASES spreadsheet into rows for /api/manage/sheet-sync (15 Dec 2026).

usage: python3 read_sheet.py "MUSIC RELEASESv7.xlsx" rows.json
Sheet per month (January..December); columns A Day | B Slot | C Band | D Title | E Year | F Chart.
Row colour (column C's fill): green = theme 9 (posted and on Sonos), orange = theme 5, red = FF0000, none = no fill.
"""
import json, sys, openpyxl

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

def colour(cell):
    f = cell.fill
    if not f or f.fill_type != 'solid': return 'none'
    c = f.start_color
    if c.type == 'theme': return {9: 'green', 5: 'orange'}.get(c.theme, 'other')
    if c.type == 'rgb': return {'FFFF0000': 'red', 'FF00B050': 'green', 'FF92D050': 'green', 'FFED7D31': 'orange', 'FFFFC000': 'orange'}.get(c.rgb, 'other')
    return 'other'

def main(src, out):
    wb = openpyxl.load_workbook(src, data_only=True)
    rows, other = [], 0
    for ws in wb.worksheets:
        if ws.title not in MONTHS: continue
        m = MONTHS.index(ws.title) + 1
        day = None
        for r in ws.iter_rows(min_row=1):
            if len(r) < 4: continue
            if isinstance(r[0].value, (int, float)): day = int(r[0].value)
            band, title = r[2].value, r[3].value
            if not band or not title or not day or str(band).strip().lower() == 'band': continue
            col = colour(r[2])
            if col == 'other': other += 1; continue
            year = r[4].value if len(r) > 4 else None
            try: year = int(str(year)[:4]) if year else None
            except ValueError: year = None
            chart = r[5].value if len(r) > 5 else None
            rows.append({'month': m, 'day': day, 'band': str(band).strip(), 'title': str(title).strip(), 'year': year,
                         'chart': chart if isinstance(chart, int) else None, 'slot': (r[1].value or '').strip() if isinstance(r[1].value, str) else None,
                         'colour': col, 'order': r[0].row})
    json.dump(rows, open(out, 'w'))
    print(len(rows), 'rows;', other, 'rows with an unknown colour left out')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
