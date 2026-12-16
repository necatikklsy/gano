import { DEFAULTS } from './rules.js';

// Yeni sürüm temiz başlar; eski 'gano.v1' kaydı tarayıcıda silinmeden durur.
const KEY = 'gano.v3';

/** "2026-2027 Güz · 2. sınıf" gibi bir addan akademik dönemi çıkarır: "2026-2027 Güz". */
export function termOf(name) {
  const m = String(name || '').match(/(\d{4})\s*-\s*(\d{4})\s+(Güz|Bahar|Yaz)/i);
  if (!m) return '';
  const t = m[3].toLocaleLowerCase('tr-TR');
  return `${m[1]}-${m[2]} ${t === 'güz' ? 'Güz' : t === 'bahar' ? 'Bahar' : 'Yaz'}`;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

function emptyState() {
  const id = uid();
  return {
    version: 1,
    settings: { ...DEFAULTS },
    semesters: [{ id, name: '2026-2027 Güz', term: '2026-2027 Güz', startDate: '2026-09-14', courses: [] }],
    activeSemester: id,
    profile: {},
    share: {},
    events: [],
  };
}

function normalize(s) {
  if (!s || !Array.isArray(s.semesters) || !s.semesters.length) throw new Error('geçersiz dosya');
  s.settings = { ...DEFAULTS, ...(s.settings || {}) };
  s.semesters.forEach((sem) => {
    sem.id = sem.id || uid();
    sem.term = sem.term || termOf(sem.name);
    sem.courses = (sem.courses || []).map((c) => ({ absences: [], slots: [], ...c, id: c.id || uid() }));
  });
  s.profile = s.profile || {};
  s.share = s.share || {};
  s.events = (s.events || []).map((e) => ({ ...e, id: e.id || uid() }));
  if (!s.semesters.some((x) => x.id === s.activeSemester)) s.activeSemester = s.semesters[s.semesters.length - 1].id;
  return s;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalize(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Gizli sekme ya da kapalı depolama: veriler yalnızca bu oturumda kalır.
  }
}

export function exportJson(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gano-yedek-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function importJson(text) {
  return normalize(JSON.parse(text));
}

/** Arayüzü denemek için örnek veriler (gerçek ders bilgisi değildir). */
export function sampleData() {
  const s1 = uid();
  const s2 = uid();
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const c = (o) => ({ id: uid(), absences: [], slots: [], midterm: null, midterm2: null, final: null, makeup: null, letter: '', ...o });
  return {
    version: 1,
    settings: { ...DEFAULTS },
    activeSemester: s2,
    profile: {
      name: 'Örnek Öğrenci', number: '000000000', department: 'Bilgisayar Mühendisliği', faculty: 'Bilgisayar ve Bilişim Bilimleri Fakültesi', year: '2',
      advisor: 'Örnek Danışman', advisorEmail: '', advisorPhone: '', advisorRoom: 'B-305',
    },
    events: [
      { id: uid(), title: 'Veri Yapıları ödev 2', type: 'homework', date: day(2), time: '23:59', note: '' },
      { id: uid(), title: 'Diferansiyel Denklemler finali', type: 'final', date: '2027-01-04', time: '10:00', note: 'A-104' },
      { id: uid(), title: 'Devre Analizi laboratuvar raporu', type: 'project', date: day(5), time: '17:00', note: '' },
      { id: uid(), title: 'Mesleki İngilizce sunumu', type: 'other', date: day(14), time: '10:30', note: '' },
    ],
    semesters: [
      {
        id: s1, name: '2025-2026 Bahar', startDate: '2026-02-16',
        courses: [
          c({ code: 'MAT1002', name: 'Matematik II', instructor: 'Örnek Hoca 1', theory: 4, practice: 0, credit: 4, ects: 6, letter: 'BB' }),
          c({ code: 'FIZ1002', name: 'Fizik II', instructor: 'Örnek Hoca 2', theory: 3, practice: 2, credit: 4, ects: 5, letter: 'CB' }),
          c({ code: 'TDL1002', name: 'Türk Dili II', instructor: 'Örnek Hoca 3', theory: 2, practice: 0, credit: 2, ects: 2, letter: 'AA' }),
        ],
      },
      {
        id: s2, name: '2026-2027 Güz', startDate: '2026-09-14',
        courses: [
          c({ code: 'BIL2001', name: 'Veri Yapıları', instructor: 'Örnek Hoca 4', room: 'D-201', theory: 3, practice: 2, credit: 4, ects: 6, midterm: 72, midterm2: 64, final: 80,
            slots: [{ day: 0, start: '09:30', end: '12:20' }, { day: 2, start: '13:30', end: '15:20' }],
            absences: [{ id: uid(), date: '2026-10-05', hours: 3, note: '' }, { id: uid(), date: '2026-11-09', hours: 2, note: 'rapor' }] }),
          c({ code: 'MAT2001', name: 'Diferansiyel Denklemler', instructor: 'Örnek Hoca 5', room: 'A-104', theory: 4, practice: 0, credit: 4, ects: 5, midterm: 45, midterm2: 58,
            slots: [{ day: 1, start: '08:30', end: '12:20' }],
            absences: [{ id: uid(), date: '2026-09-29', hours: 4, note: '' }, { id: uid(), date: '2026-10-20', hours: 4, note: '' }, { id: uid(), date: '2026-11-17', hours: 4, note: '' }] }),
          c({ code: 'ELK2003', name: 'Devre Analizi', instructor: 'Örnek Hoca 6', room: 'Lab-3', theory: 2, practice: 2, credit: 3, ects: 5, kind: 'practice', midterm: 60, midterm2: 70,
            slots: [{ day: 3, start: '13:30', end: '17:20' }],
            absences: [{ id: uid(), date: '2026-10-08', hours: 4, note: '' }] }),
          c({ code: 'ING2001', name: 'Mesleki İngilizce', instructor: 'Örnek Hoca 7', room: 'B-12', theory: 2, practice: 0, credit: 2, ects: 3, elective: true, midterm: 88, final: 92,
            slots: [{ day: 4, start: '10:30', end: '12:20' }] }),
        ],
      },
    ],
  };
}
