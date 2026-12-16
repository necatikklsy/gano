import test from 'node:test';
import assert from 'node:assert/strict';
import { ACADEMIC_EVENTS, ACADEMIC_KINDS, academicOn, academicUpcoming } from '../js/academic.js';

test('akademik takvim kayıtları geçerli', () => {
  for (const e of ACADEMIC_EVENTS) {
    assert.match(e.start, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.start <= e.end, e.title);
    assert.ok(ACADEMIC_KINDS[e.kind], e.kind);
  }
});

test('gün sorgusu ve sıradakiler', () => {
  assert.ok(academicOn('2027-01-04').some((e) => e.title.includes('Güz genel')));
  assert.equal(academicOn('2026-10-15').length, 0); // ders dönemi ortası gösterilmez
  assert.equal(academicUpcoming('2026-12-16')[0].title, 'Güz ders dönemi');
});
