"""KTÜN "Bölüm Dersleri" sayfasından (ktun.edu.tr/tr/Birim/BolumDersListesiGetir?id=...) alınan
ders listelerini kataloğa ekler. Bu listede kredi ve haftalık saat yoktur; dönem, kod, ad, AKTS ve
koordinatör vardır. Kullanım: python3 tools/add_bolum_dersleri.py mim.json cev.json data/ktun-dersler.json
"""
import json, re, sys

LOW = str.maketrans({'I': 'ı', 'İ': 'i'})
UP = str.maketrans({'i': 'İ', 'ı': 'I'})
SMALL = {'ve', 'ile', 'için', 'veya', 'de', 'da'}
ROMAN = re.compile(r'^(i{1,3}|iv|v|vi{0,3}|ix|x)$')


def tr_title(s):
    if s != s.upper():
        return s
    out = []
    for i, w in enumerate(s.translate(LOW).lower().split(' ')):
        parts = []
        for p in re.split(r'([-(/])', w):
            if ROMAN.match(p):
                parts.append(p.upper().replace('ı', 'I'))
            elif p and (i == 0 or p not in SMALL):
                parts.append(p[0].translate(UP).upper() + p[1:])
            else:
                parts.append(p)
        out.append(''.join(parts))
    return ' '.join(out).replace('3d ', '3D ').replace('3b ', '3B ').replace('Cad', 'CAD')


def course(row, elective):
    s, c, n, a, h = row
    d = {'c': c, 'n': tr_title(n), 's': s, 'a': a}
    if elective:
        d['e'] = 1
    if h:
        d['h'] = [h]
    return d


def mimarlik(rows):
    new = [r for r in rows if not r[1][0].isdigit()]
    old = [r for r in rows if r[1][0].isdigit()]
    new_c = [course(r, bool(re.match(r'^MIM\d5', r[1]))) for r in new]
    # Eski planda seçmeliler: 5. yarıyıldan itibaren 4 AKTS'lik ve sıra numarası 59 ve üzeri dersler
    old_c = [course(r, r[0] >= 5 and r[3] == 4 and int(r[1][-2:]) >= 59) for r in old]
    return new_c, old_c


def cevre(rows):
    drop = {'1201205', '1201211', '1201598'}  # aynı dersin eski kayıtları
    out = []
    for r in rows:
        if r[1] in drop:
            continue
        out.append(course(r, r[0] >= 5 and r[3] == 4 and int(r[1][-2:]) > 10))
    return out


def main(mim_p, cev_p, cat_p):
    cat = json.load(open(cat_p))
    src = 'https://www.ktun.edu.tr/tr/Birim/BolumDersleri/?brm='
    new_c, old_c = mimarlik(json.load(open(mim_p)))
    cev = cevre(json.load(open(cev_p)))
    base = {'faculty': None, 'year': '', 'hoursMissing': True}
    extra = [
        {**base, 'id': 'mimarlik-yeni-plan', 'faculty': 'Mimarlık ve Tasarım Fakültesi', 'department': 'Mimarlık', 'program': 'Mimarlık',
         'variant': 'Güncel plan (MIM kodlu dersler)', 'source': src + 'OZc3BWmeHGYuCdEdr3h/vQ==', 'courses': new_c},
        {**base, 'id': 'mimarlik-eski-plan', 'faculty': 'Mimarlık ve Tasarım Fakültesi', 'department': 'Mimarlık', 'program': 'Mimarlık',
         'variant': 'Eski plan (3501 ile başlayan kodlar)', 'source': src + 'OZc3BWmeHGYuCdEdr3h/vQ==', 'courses': old_c},
        {**base, 'id': 'cevre-muhendisligi', 'faculty': 'Mühendislik ve Doğa Bilimleri Fakültesi', 'department': 'Çevre Mühendisliği', 'program': 'Çevre Mühendisliği',
         'variant': '', 'source': src + 'OU+Jg44umZdYpe09BNsLWQ==', 'courses': cev},
    ]
    ids = {p['id'] for p in extra}
    cat['programs'] = [p for p in cat['programs'] if p['id'] not in ids] + extra
    json.dump(cat, open(cat_p, 'w'), ensure_ascii=False, separators=(',', ':'))
    for p in extra:
        print(p['id'], len(p['courses']), 'ders,', sum(1 for c in p['courses'] if c.get('e')), 'seçmeli')


if __name__ == '__main__':
    main(*sys.argv[1:4])
