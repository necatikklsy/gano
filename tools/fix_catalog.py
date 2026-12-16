"""Kataloğu resmi öğretim planı PDF'lerinden okunan değerlerle düzeltir ve tamamlar.

Girdi dosyaları tools/raw/ altındadır (2026-12-16'da ktun.edu.tr'den okundu):
- mim-plan.txt  Mimarlık 2026-2027 Öğretim Planı (yy|seçmeli|kod|ad|T|U|Kredi|AKTS)
- cev-guz.txt   Çevre Müh. 2026-2027 Güz öğretim planları (taranmış PDF, gözle okundu) + sorumlu
- fix.txt       Diğer planlarda kayan sütunların düzeltmesi (kod:T/U/Kredi/AKTS/yy/seçmeli)
- mim.json, cev.json  "Bölüm Dersleri" listeleri (koordinatör adları ve Bahar dersleri için)

Kullanım: python3 tools/fix_catalog.py data/ktun-dersler.json
"""
import json
import re
import sys
from pathlib import Path

RAW = Path(__file__).parent / 'raw'
sys.path.insert(0, str(Path(__file__).parent))
from add_bolum_dersleri import tr_title  # noqa: E402

ALIAS = {
    'end-2023': 'endustri-muhendisligi-2023-ve-oncesi-girisliler',
    'end-2024': 'endustri-muhendisligi-2024-ve-sonrasi-girisliler',
    'makine-muh': 'makine-muhendisligi-normal-ve-ikinci-ogretim',
    'met-ime': 'metalurji-ve-malzeme-muhendisligi-isletmede-mesleki-egitim-guncel-plan',
    'ins-eski': 'insaat-muhendisligi-2024-2025-guz-oncesi-kayitlilar',
    'ins-yeni': 'insaat-muhendisligi-2024-2025-guz-ve-sonrasi-kayitlilar',
}
# Elektrik (MYO) iki dersi PDF'te belirsiz; katalogdaki değer korunur.
SKIP_FIX = {'elektrik'}
NUM = lambda v: int(float(v)) if float(v) == int(float(v)) else float(v)  # noqa: E731


def apply_fixes(P):
    for line in (RAW / 'fix.txt').read_text().splitlines():
        if not line.strip():
            continue
        key, *rows = line.split()
        key = key[1:]
        if key in SKIP_FIX:
            continue
        prog = P[ALIAS.get(key, key)]
        byc = {c['c']: c for c in prog['courses']}
        for r in rows:
            code, v = r.split(':')
            t, u, k, a, s, e = v.split('/')
            c = byc.get(code)
            if not c:
                continue
            c.update(t=NUM(t), u=NUM(u), k=NUM(k), a=NUM(a), s=int(s))
            if e == '1':
                c['e'] = 1
            else:
                c.pop('e', None)


def hoca_map(path):
    return {r[1]: r[4] for r in json.load(open(path)) if r[4]}


def mimarlik(P):
    names = {r[1]: tr_title(r[2]) for r in json.load(open(RAW / 'mim.json'))}
    hoca = hoca_map(RAW / 'mim.json')
    courses, slots = [], {}
    for line in (RAW / 'mim-plan.txt').read_text().splitlines():
        s, e, code, name, t, u, k, a = line.split('|')
        s = int(s)
        if '..' in code:  # "Teknik Seçmeli Ders" yeri
            slots[s] = slots.get(s, 0) + 1
            continue
        c = {'c': code, 'n': name or names.get(code, code), 's': s, 't': NUM(t), 'u': NUM(u), 'k': NUM(k), 'a': NUM(a)}
        if not name and code in names:
            c['n'] = names[code]
        if e == '1':
            c['e'] = 1
        if code in hoca:
            c['h'] = [hoca[code]]
        courses.append(c)
    courses.sort(key=lambda c: (c['s'], c.get('e', 0), c['c']))
    prog = P['mimarlik-yeni-plan']
    prog.update(
        variant='2024 ve sonrası girişliler (MIM kodlu)',
        year='2026-2027',
        source='https://www.ktun.edu.tr/Dosyalar/1031/files/2026_2027_Ogretim_Plani2.pdf',
        courses=courses,
        electiveSlots={str(k): v for k, v in slots.items()},
    )
    prog.pop('hoursMissing', None)
    old = P['mimarlik-eski-plan']
    old['variant'] = '2023 ve öncesi girişliler (3501 kodlu)'


def cevre(P):
    prog = P['cevre-muhendisligi']
    hoca = hoca_map(RAW / 'cev.json')
    guz = {}
    for line in (RAW / 'cev-guz.txt').read_text().splitlines():
        s, e, code, name, t, u, k, a, h = line.split('|')
        c = {'c': code, 'n': name, 's': int(s), 't': NUM(t), 'u': NUM(u), 'k': NUM(k), 'a': NUM(a)}
        if e == '1':
            c['e'] = 1
        c['h'] = [hoca.get(code) or h]
        guz[code] = c
    guz_sems = {c['s'] for c in guz.values()}
    keep = [c for c in prog['courses'] if c['s'] not in guz_sems and c['c'] not in guz]
    prog['courses'] = sorted(list(guz.values()) + keep, key=lambda c: (c['s'], c.get('e', 0), c['c']))
    prog['electiveSlots'] = {'5': 2, '7': 2}
    prog['year'] = '2026-2027'
    prog['source'] = 'https://www.ktun.edu.tr/Dosyalar/1021/files/Cevre%20Muh%2026-27%20Guz%20Ogretim%20Planlari%201s%C4%B1n%C4%B1f%20yeni%20_260831_120456.pdf'
    prog['note'] = 'Güz dönemleri 2026-2027 öğretim planından; Bahar dersleri Bölüm Dersleri listesinden (kredi/saat bilgisi yok, düzenlenebilir).'
    prog['hoursMissing'] = True


def clone_io(d, P, src_id, new_id, variant, src_variant, prefix, new_prefix, source):
    src = P[src_id]
    if src_variant:
        src['variant'] = src_variant
    if new_id in P:
        return
    io = json.loads(json.dumps(src))
    io.update(id=new_id, variant=variant, source=source)
    for c in io['courses']:
        c['c'] = re.sub('^' + prefix, new_prefix, c['c'])
    d['programs'].insert(d['programs'].index(src) + 1, io)
    P[new_id] = io


def makine_io(d, P):
    no = P['makine-muhendisligi-normal-ve-ikinci-ogretim']
    no['variant'] = 'Normal öğretim'
    io = json.loads(json.dumps(no))
    io['id'] = 'makine-muhendisligi-ikinci-ogretim'
    io['variant'] = 'İkinci öğretim'
    io['source'] = 'https://www.ktun.edu.tr/Dosyalar/1027/files/2026-2027%20Ders%20Plan%C4%B1-2%C3%96.pdf'
    for c in io['courses']:
        c['c'] = re.sub(r'^1210', '1215', c['c'])
    if 'makine-muhendisligi-ikinci-ogretim' not in P:
        d['programs'].insert(d['programs'].index(no) + 1, io)


def ic_mimarlik(P):
    # Planda 1-4. yarıyıllarda seçmeli grup yok; dipnot işaretleri seçmeli sanılmıştı.
    for c in P['ic-mimarlik']['courses']:
        if c['s'] <= 4:
            c.pop('e', None)


def main(path):
    d = json.load(open(path))
    P = {p['id']: p for p in d['programs']}
    apply_fixes(P)
    mimarlik(P)
    cevre(P)
    makine_io(d, P)
    ic_mimarlik(P)
    clone_io(d, P, 'insaat-muhendisligi-2024-2025-guz-oncesi-kayitlilar', 'insaat-muhendisligi-ikinci-ogretim', 'İkinci öğretim', None, '1204', '1214',
             'https://www.ktun.edu.tr/Dosyalar/1024/files/2026-2027%20%C3%96%C4%9Fretim%20Plan%C4%B1%20(%C4%B0kinci%20%C3%96%C4%9Fretim).pdf')
    d['read'] = '2026-12-16'
    json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(d['programs']), 'program,', sum(len(p['courses']) for p in d['programs']), 'ders')


if __name__ == '__main__':
    main(sys.argv[1])
