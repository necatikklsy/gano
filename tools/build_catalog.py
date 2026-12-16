"""KTÜN öğretim planlarından okunan ham veriyi sitenin kullandığı data/ktun-dersler.json dosyasına çevirir.

Kullanım: python3 tools/build_catalog.py ham.json data/ktun-dersler.json

Ham veri, bölümlerin ktun.edu.tr'deki "Eğitim-Öğretim Planı" sayfalarındaki PDF/XLSX dosyalarından
tarayıcıda pdf.js / SheetJS ile okunmuştur. Her kayıt: i (iş no), f (birim), d (bölüm), file, lab, head, c (dersler).
"""
import json
import re
import sys

FACULTY = {
    'MDBF': 'Mühendislik ve Doğa Bilimleri Fakültesi',
    'MTF': 'Mimarlık ve Tasarım Fakültesi',
    'BBBF': 'Bilgisayar ve Bilişim Bilimleri Fakültesi',
    'TBMYO': 'Teknik Bilimler Meslek Yüksekokulu',
}

# Aynı bölümde birden fazla plan varsa hangi öğrenciler için olduğu
VARIANT = {
    1: '2024-2025 Güz öncesi kayıtlılar',
    3: '2024-2025 Güz ve sonrası kayıtlılar',
    5: 'Normal ve ikinci öğretim',
    8: '2025 ve sonrası girişliler',
    9: '2024 ve öncesi girişliler',
    10: 'İkinci öğretim',
    11: '2023 ve öncesi girişliler',
    12: '2024 ve sonrası girişliler',
    14: 'İşletmede mesleki eğitim (güncel plan)',
    15: 'İşbaşı eğitim, 2023-2024 öncesi girişliler',
    19: 'Mühendislik ve Doğa Bilimleri Fakültesi öğrencileri',
    20: 'Bilgisayar ve Bilişim Bilimleri Fakültesi öğrencileri',
    21: '2023 ve öncesi girişliler',
    22: '2024 ve sonrası girişliler',
}


def year_of(text):
    m = re.search(r'20(\d\d)\s*[-_ ]\s*(?:20)?(\d\d)', text)
    return f'20{m.group(1)}-20{m.group(2)}' if m else ''


def myo_program(head):
    m = re.search(r'Bölümü\s*[/-]\s*(.+?)\s*(?:Programı)?\s*(?:\((NÖ|İÖ)\))?\s*/', head)
    return m.group(1).strip() if m else ''


def slug(s):
    tr = str.maketrans('çğıöşüÇĞİÖŞÜ', 'cgiosuCGIOSU')
    return re.sub(r'[^a-z0-9]+', '-', s.translate(tr).lower()).strip('-')


def clean_course(c):
    out = {'c': c['c'], 'n': re.sub(r'\s+', ' ', c['n']).strip(' *'), 's': c.get('s'),
           't': c.get('t'), 'u': c.get('u'), 'a': c.get('a')}
    if c.get('k') is not None:
        out['k'] = c['k']
    if c.get('e'):
        out['e'] = 1
    if c.get('h'):
        names = []
        for h in c['h']:
            h = re.sub(r'^(Şube\s*\d+\s*:|\d+\s*:)\s*', '', h).strip(' ,;')
            if h and h not in names and len(h) < 80:
                names.append(h)
        if names:
            out['h'] = names[:4]
    return out


def main(src, dst):
    raw = json.load(open(src, encoding='utf-8'))
    programs = []
    for r in raw:
        dept = r['d']
        name = dept
        if r['f'] == 'TBMYO':
            name = myo_program(r['head']) or dept
        variant = VARIANT.get(r['i'], '')
        year = year_of(r['file']) or year_of(r['head'])
        seen = set()
        courses = []
        for c in r['c']:
            key = (c['c'], c.get('s'))
            if key in seen or not c.get('s'):
                continue
            seen.add(key)
            courses.append(clean_course(c))
        if not courses:
            continue
        pid = slug(f"{name}-{variant}") if variant else slug(name)
        programs.append({
            'id': pid, 'faculty': FACULTY.get(r['f'], r['f']), 'department': dept, 'program': name,
            'variant': variant, 'year': year, 'source': 'https://www.ktun.edu.tr' + r['file'].replace(' ', '%20'),
            'courses': courses,
        })
    programs.sort(key=lambda p: (p['faculty'], p['program'], p['variant']))
    ids = [p['id'] for p in programs]
    assert len(ids) == len(set(ids)), 'tekrarlanan program kimliği'
    json.dump({'source': 'https://www.ktun.edu.tr (bölüm öğretim planları)', 'read': '2026-12-16', 'programs': programs},
              open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(programs), 'program,', sum(len(p['courses']) for p in programs), 'ders')


if __name__ == '__main__':
    main(*sys.argv[1:3])
