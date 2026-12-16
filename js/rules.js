// KTÜN Önlisans ve Lisans Eğitim-Öğretim ve Sınav Yönetmeliği kuralları.
// Kaynaklar:
//  - RG 21.04.2019 / 30752 (asıl yönetmelik)
//  - RG 10.07.2026 / 33306 (değişiklik; 15. madde 2026-2027 başında yürürlüğe girdi)

export const SCALES = {
  y2026: {
    id: 'y2026',
    label: '2026-2027 ve sonrası (RG 10.07.2026)',
    // [alt sınır, harf, katsayı]
    table: [
      [90, 'AA', 4.0],
      [82, 'BA', 3.5],
      [75, 'BB', 3.0],
      [67, 'CB', 2.5],
      [60, 'CC', 2.0],
      [50, 'DC', 1.5],
      [45, 'DD', 1.0],
      [0, 'FF', 0.0],
    ],
    // DC ve DD şartlı geçer: YANO >= 2,50 ise başarılı sayılır.
    conditional: ['DC', 'DD'],
    conditionalYano: 2.5,
    failing: ['FF', 'F'],
  },
  y2019: {
    id: 'y2019',
    label: '2025-2026 ve öncesi (RG 21.04.2019)',
    table: [
      [82, 'AA', 4.0],
      [74, 'BA', 3.5],
      [65, 'BB', 3.0],
      [58, 'CB', 2.5],
      [50, 'CC', 2.0],
      [40, 'DC', 1.5],
      [35, 'DD', 1.0],
      [25, 'FD', 0.5],
      [0, 'FF', 0.0],
    ],
    // DC şartlı geçer (mezuniyet için en çok 6 derste). DD, FD, FF başarısız.
    conditional: ['DC'],
    conditionalYano: null,
    maxConditionalForGraduation: 6,
    failing: ['DD', 'FD', 'FF', 'F'],
  },
};

export const DEFAULTS = {
  scale: 'y2026',
  midtermWeight: 40, // yarıyıl içi etkinliği %40
  finalMin: 35, // genel sınav / bütünlemeden en az 35 (eski yönetmelikte önlisans için 30)
  theoryLimit: 30, // teorik derslerde devamsızlık sınırı %30
  practiceLimit: 20, // uygulamalı derslerde %20
  weeks: 14,
};

export function getScale(id) {
  return SCALES[id] || SCALES[DEFAULTS.scale];
}

export function coefficient(letter, scaleId) {
  if (letter === 'F') return 0;
  const row = getScale(scaleId).table.find((r) => r[1] === letter);
  return row ? row[2] : null;
}

export function lettersOf(scaleId) {
  return [...getScale(scaleId).table.map((r) => r[1]), 'F'];
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function round(n, d = 2) {
  const p = 10 ** d;
  return Math.round((n + Number.EPSILON) * p) / p;
}

/**
 * Dersin başarı puanını ve harf notunu hesaplar.
 * course: { midterm, final, makeup, letter, attendanceFail }
 * Bütünleme girildiyse final yerine geçer.
 * Sonuç: { score, letter, coef, reason } ya da not yoksa null.
 */
export function courseResult(course, settings = DEFAULTS) {
  const s = { ...DEFAULTS, ...settings };
  if (course.attendanceFail) {
    return { score: null, letter: 'F', coef: 0, reason: 'Devamsızlıktan kaldı' };
  }
  if (course.letter) {
    return { score: null, letter: course.letter, coef: coefficient(course.letter, s.scale), reason: 'Elle girilen harf notu' };
  }
  const exam = isNum(course.makeup) ? course.makeup : course.final;
  const mid = midtermAverage(course);
  if (!isNum(mid) || !isNum(exam)) return null;
  const w = s.midtermWeight / 100;
  const score = round(mid * w + exam * (1 - w), 2);
  if (exam < s.finalMin) {
    return { score, letter: 'FF', coef: 0, reason: `Final/bütünleme ${s.finalMin} altında` };
  }
  const letter = letterFor(score, s.scale);
  return { score, letter, coef: coefficient(letter, s.scale), reason: null };
}

/**
 * Yarıyıl içi puanı: girilen vizelerin (Vize 1, Vize 2) ortalaması.
 * Tek vize girildiyse o puan kullanılır; hiç girilmediyse null.
 */
export function midtermAverage(course) {
  const vals = [course.midterm, course.midterm2].filter(isNum);
  if (!vals.length) return null;
  return round(vals.reduce((a, b) => a + b, 0) / vals.length, 2);
}

/** Harf notu aralıkları: [{ letter, min, max, coef }] (yüksekten düşüğe). */
export function letterRanges(scaleId) {
  const t = getScale(scaleId).table;
  return t.map(([min, letter, coef], i) => ({ letter, min, max: i === 0 ? 100 : t[i - 1][0] - 1, coef }));
}

export function letterFor(score, scaleId) {
  // Yönetmelik tam sayı aralıklar verir; ondalıklı puan en yakın tam sayıya yuvarlanır.
  const r = Math.round(score);
  const row = getScale(scaleId).table.find((t) => r >= t[0]);
  return row[1];
}

/** AKTS ağırlıklı ortalama. items: [{ ects, coef }] (coef null olanlar dahil edilmez) */
export function weightedAverage(items) {
  let sum = 0;
  let ects = 0;
  for (const it of items) {
    if (!isNum(it.coef) || !isNum(it.ects) || it.ects <= 0) continue;
    sum += it.coef * it.ects;
    ects += it.ects;
  }
  return ects > 0 ? { avg: round(sum / ects, 2), ects } : { avg: null, ects: 0 };
}

/**
 * Dönemlerden YANO ve GANO hesaplar.
 * Aynı ders kodu birden fazla dönemde varsa GANO'ya en son alınan not girer.
 * semesters: [{ id, name, courses: [{ code, name, ects, ... }] }] (kronolojik sırada)
 */
export function summarize(semesters, settings = DEFAULTS) {
  const s = { ...DEFAULTS, ...settings };
  const scale = getScale(s.scale);
  const latest = new Map();
  const perSemester = semesters.map((sem) => {
    const rows = sem.courses.map((c) => ({ course: c, result: courseResult(c, s) }));
    const yano = weightedAverage(rows.map((r) => ({ ects: Number(r.course.ects), coef: r.result?.coef ?? null })));
    for (const r of rows) {
      if (!r.result) continue;
      const key = (r.course.code || r.course.name || r.course.id).trim().toUpperCase();
      latest.set(key, { ects: Number(r.course.ects), coef: r.result.coef });
    }
    const statuses = rows.map((r) => status(r.result, yano.avg, scale));
    return { semester: sem, rows: rows.map((r, i) => ({ ...r, status: statuses[i] })), yano };
  });
  const gano = weightedAverage([...latest.values()]);
  const ectsPassed = perSemester
    .flatMap((p) => p.rows)
    .filter((r) => r.status === 'passed' || r.status === 'conditional-passed' || r.status === 'conditional')
    .reduce((a, r) => a + (Number(r.course.ects) || 0), 0);
  return { perSemester, gano, ectsPassed };
}

/**
 * Ders durumu: 'passed' | 'conditional-passed' | 'conditional' | 'failed' | 'pending'
 */
export function status(result, yano, scale) {
  if (!result) return 'pending';
  if (scale.failing.includes(result.letter)) return 'failed';
  if (scale.conditional.includes(result.letter)) {
    if (scale.conditionalYano != null) {
      return isNum(yano) && yano >= scale.conditionalYano ? 'conditional-passed' : 'failed';
    }
    return 'conditional';
  }
  return 'passed';
}

/**
 * Vize puanına göre her harf notu için finalden gereken en düşük puan.
 * Sonuç: [{ letter, need }] (need > 100 ise ulaşılamaz)
 */
export function requiredFinal(midterm, settings = DEFAULTS) {
  const s = { ...DEFAULTS, ...settings };
  const w = s.midtermWeight / 100;
  const scale = getScale(s.scale);
  return scale.table
    .filter((t) => t[2] > 0)
    .map(([min, letter]) => {
      // Güvenli tarafta kalmak için yuvarlama payı kullanılmaz.
      const target = min;
      let need = Math.ceil(((target - midterm * w) / (1 - w)) * 100) / 100;
      need = Math.max(need, s.finalMin, 0);
      return { letter, need: Math.ceil(need) };
    });
}

/**
 * Devamsızlık durumu.
 * course: { weeklyHours | theory + practice, kind: 'theory'|'practice', absences: [{ hours }] }
 */
export function attendance(course, settings = DEFAULTS) {
  const s = { ...DEFAULTS, ...settings };
  const weekly = course.weeklyHours != null
    ? Number(course.weeklyHours) || 0
    : (Number(course.theory) || 0) + (Number(course.practice) || 0);
  const total = weekly * s.weeks;
  const limitPct = course.kind === 'practice' ? s.practiceLimit : s.theoryLimit;
  const limit = Math.floor((total * limitPct) / 100);
  const used = (course.absences || []).reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const left = limit - used;
  let level = 'ok';
  if (total === 0) level = 'unknown';
  else if (used > limit) level = 'over';
  else if (left <= weekly) level = 'danger';
  else if (used >= limit / 2) level = 'warn';
  return { total, limit, limitPct, used, left, level };
}
