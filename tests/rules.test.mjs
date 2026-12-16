import test from 'node:test';
import assert from 'node:assert/strict';
import { courseResult, letterFor, summarize, requiredFinal, attendance, coefficient, midtermAverage, letterRanges, DEFAULTS } from '../js/rules.js';

test('yeni tablo harf aralıkları', () => {
  const s = 'y2026';
  assert.equal(letterFor(90, s), 'AA');
  assert.equal(letterFor(89, s), 'BA');
  assert.equal(letterFor(75, s), 'BB');
  assert.equal(letterFor(74.4, s), 'CB');
  assert.equal(letterFor(74.5, s), 'BB');
  assert.equal(letterFor(60, s), 'CC');
  assert.equal(letterFor(50, s), 'DC');
  assert.equal(letterFor(45, s), 'DD');
  assert.equal(letterFor(44, s), 'FF');
});

test('eski tablo harf aralıkları', () => {
  const s = 'y2019';
  assert.equal(letterFor(82, s), 'AA');
  assert.equal(letterFor(40, s), 'DC');
  assert.equal(letterFor(35, s), 'DD');
  assert.equal(letterFor(25, s), 'FD');
  assert.equal(letterFor(24, s), 'FF');
  assert.equal(coefficient('FD', s), 0.5);
});

test('başarı notu %40/%60 ve final alt sınırı', () => {
  assert.deepEqual(courseResult({ midterm: 80, final: 70 }).score, 74);
  assert.equal(courseResult({ midterm: 80, final: 70 }).letter, 'CB');
  const r = courseResult({ midterm: 100, final: 30 });
  assert.equal(r.letter, 'FF');
  assert.equal(courseResult({ midterm: 50, final: 20, makeup: 80 }).letter, 'CB');
  assert.equal(courseResult({ attendanceFail: true, midterm: 90, final: 90 }).letter, 'F');
  assert.equal(courseResult({ midterm: 50 }), null);
});

test('YANO/GANO AKTS ağırlıklı, tekrar edilen dersin son notu', () => {
  const sems = [
    { id: 1, courses: [
      { code: 'MAT101', ects: 6, midterm: 30, final: 30 },   // FF
      { code: 'FIZ101', ects: 4, letter: 'AA' },
    ]},
    { id: 2, courses: [
      { code: 'MAT101', ects: 6, letter: 'BB' },
    ]},
  ];
  const r = summarize(sems);
  assert.equal(r.perSemester[0].yano.avg, 1.6);
  assert.equal(r.perSemester[1].yano.avg, 3);
  assert.equal(r.gano.avg, 3.4); // (6*3 + 4*4) / 10
});

test('DC/DD şartlı geçme YANO 2,50', () => {
  const r = summarize([{ id: 1, courses: [
    { code: 'A', ects: 5, letter: 'DD' },
    { code: 'B', ects: 15, letter: 'AA' },
  ]}]);
  assert.equal(r.perSemester[0].rows[0].status, 'conditional-passed');
  const r2 = summarize([{ id: 1, courses: [
    { code: 'A', ects: 5, letter: 'DD' },
    { code: 'B', ects: 5, letter: 'CC' },
  ]}]);
  assert.equal(r2.perSemester[0].rows[0].status, 'failed');
});

test('finalden gereken puan', () => {
  const need = Object.fromEntries(requiredFinal(50).map((x) => [x.letter, x.need]));
  assert.equal(need.AA, 117); // ulaşılamaz
  assert.equal(need.CC, 67);  // 0.4*50 + 0.6*67 = 60.2
  assert.equal(need.DD, 42);
  assert.equal(requiredFinal(100).find((x) => x.letter === 'DD').need, 35);
});

test('devamsızlık sınırları', () => {
  const t = attendance({ weeklyHours: 3, kind: 'theory', absences: [{ hours: 6 }] });
  assert.equal(t.total, 42);
  assert.equal(t.limit, 12);
  assert.equal(t.left, 6);
  const p = attendance({ weeklyHours: 2, kind: 'practice', absences: [{ hours: 6 }] });
  assert.equal(p.limit, 5);
  assert.equal(p.level, 'over');
  assert.equal(attendance({ theory: 2, practice: 2, kind: 'theory' }).limit, 16);
});

test('iki vize ortalaması yarıyıl içi puanı olur', () => {
  assert.equal(midtermAverage({ midterm: 60, midterm2: 80 }), 70);
  assert.equal(midtermAverage({ midterm: 60, midterm2: null }), 60);
  assert.equal(midtermAverage({ midterm: null, midterm2: null }), null);
  // 70 * 0.4 + 80 * 0.6 = 76 -> BB
  const r = courseResult({ midterm: 60, midterm2: 80, final: 80 }, DEFAULTS);
  assert.equal(r.score, 76);
  assert.equal(r.letter, 'BB');
});

test('harf aralıkları tabloyla uyumlu', () => {
  const r = letterRanges('y2026');
  assert.deepEqual(r[0], { letter: 'AA', min: 90, max: 100, coef: 4 });
  assert.deepEqual(r.find((x) => x.letter === 'CC'), { letter: 'CC', min: 60, max: 66, coef: 2 });
  assert.equal(r[r.length - 1].max, 44);
});
