// KTÜN 2026-2027 Eğitim-Öğretim Yılı Önlisans ve Lisans Akademik Takvimi.
// Kaynak: https://www.ktun.edu.tr/tr/Universite/AkademikTakvim (PDF, 16.12.2026'da okundu).
// Dosya adında "Taslak" geçtiği için tarihler değişebilir; üniversite güncellerse burası da güncellenmeli.

export const ACADEMIC_SOURCE = 'https://www.ktun.edu.tr/tr/Universite/AkademikTakvim';
export const ACADEMIC_YEAR = '2026-2027';

// kind: exam (sınav dönemi), term (ders dönemi), reg (kayıt/başvuru), result (not ilanı), holiday (tatil)
export const ACADEMIC_EVENTS = [
  // Güz yarıyılı
  { term: 'Güz', kind: 'reg', title: 'Ders kayıt', start: '2026-09-07', end: '2026-09-09' },
  { term: 'Güz', kind: 'reg', title: 'Danışman kontrolü', start: '2026-09-07', end: '2026-09-10' },
  { term: 'Güz', kind: 'term', title: 'Güz ders dönemi', start: '2026-09-14', end: '2026-12-25' },
  { term: 'Güz', kind: 'reg', title: 'Ders ekleme-bırakma', start: '2026-09-17', end: '2026-09-18' },
  { term: 'Güz', kind: 'reg', title: 'Mazeretli geç kayıt ve kayıt dondurma son gün', start: '2026-09-25', end: '2026-09-25' },
  { term: 'Güz', kind: 'exam', title: 'Güz ara sınavları', start: '2026-10-31', end: '2026-11-08' },
  { term: 'Güz', kind: 'result', title: 'Güz ara sınav sonuçları (son gün)', start: '2026-12-11', end: '2026-12-11' },
  { term: 'Güz', kind: 'exam', title: 'Güz genel sınavları (final)', start: '2026-12-28', end: '2027-01-08' },
  { term: 'Güz', kind: 'result', title: 'Güz final sonuçları (son gün)', start: '2027-01-15', end: '2027-01-15' },
  { term: 'Güz', kind: 'exam', title: 'Güz bütünleme sınavları', start: '2027-01-18', end: '2027-01-24' },
  { term: 'Güz', kind: 'result', title: 'Güz bütünleme sonuçları (son gün)', start: '2027-01-29', end: '2027-01-29' },
  { term: 'Güz', kind: 'exam', title: 'Güz sonu tek ders sınavı', start: '2027-02-10', end: '2027-02-10' },
  // Bahar yarıyılı
  { term: 'Bahar', kind: 'reg', title: 'Ders kayıt', start: '2027-02-01', end: '2027-02-03' },
  { term: 'Bahar', kind: 'reg', title: 'Danışman kontrolü', start: '2027-02-01', end: '2027-02-04' },
  { term: 'Bahar', kind: 'term', title: 'Bahar ders dönemi', start: '2027-02-08', end: '2027-06-04' },
  { term: 'Bahar', kind: 'reg', title: 'Ders ekleme-bırakma', start: '2027-02-11', end: '2027-02-12' },
  { term: 'Bahar', kind: 'reg', title: 'Mazeretli geç kayıt ve kayıt dondurma son gün', start: '2027-02-19', end: '2027-02-19' },
  { term: 'Bahar', kind: 'exam', title: 'Bahar ara sınavları', start: '2027-04-03', end: '2027-04-11' },
  { term: 'Bahar', kind: 'result', title: 'Bahar ara sınav sonuçları (son gün)', start: '2027-05-28', end: '2027-05-28' },
  { term: 'Bahar', kind: 'exam', title: 'Bahar genel sınavları (final)', start: '2027-06-07', end: '2027-06-18' },
  { term: 'Bahar', kind: 'result', title: 'Bahar final sonuçları (son gün)', start: '2027-06-26', end: '2027-06-26' },
  { term: 'Bahar', kind: 'exam', title: 'Bahar bütünleme sınavları', start: '2027-06-28', end: '2027-07-04' },
  { term: 'Bahar', kind: 'result', title: 'Bahar bütünleme sonuçları (son gün)', start: '2027-07-10', end: '2027-07-10' },
  { term: 'Bahar', kind: 'exam', title: 'Bahar sonu tek ders sınavı', start: '2027-07-21', end: '2027-07-21' },
  // Resmî tatiller (takvimde yer alanlar)
  { term: '', kind: 'holiday', title: 'Yılbaşı', start: '2027-01-01', end: '2027-01-01' },
  { term: '', kind: 'holiday', title: 'Ramazan Bayramı (arife yarım gün)', start: '2027-03-08', end: '2027-03-11' },
  { term: '', kind: 'holiday', title: 'Ulusal Egemenlik ve Çocuk Bayramı', start: '2027-04-23', end: '2027-04-23' },
  { term: '', kind: 'holiday', title: 'Emek ve Dayanışma Günü', start: '2027-05-01', end: '2027-05-01' },
  { term: '', kind: 'holiday', title: 'Kurban Bayramı (arife yarım gün)', start: '2027-05-15', end: '2027-05-19' },
  { term: '', kind: 'holiday', title: "Atatürk'ü Anma, Gençlik ve Spor Bayramı", start: '2027-05-19', end: '2027-05-19' },
  { term: '', kind: 'holiday', title: 'Demokrasi ve Millî Birlik Günü', start: '2027-07-15', end: '2027-07-15' },
];

export const ACADEMIC_KINDS = {
  exam: { label: 'Sınav dönemi', color: '#c53030' },
  term: { label: 'Ders dönemi', color: '#2b6cb0' },
  reg: { label: 'Kayıt / başvuru', color: '#2f855a' },
  result: { label: 'Not ilanı', color: '#6b46c1' },
  holiday: { label: 'Resmî tatil', color: '#b7791f' },
};

/** Verilen gün (YYYY-AA-GG) içine düşen akademik takvim kayıtları. Ders dönemi kendi başı ve sonu dışında gösterilmez. */
export function academicOn(iso) {
  return ACADEMIC_EVENTS.filter((e) => iso >= e.start && iso <= e.end && (e.kind !== 'term' || iso === e.start || iso === e.end));
}

/** Henüz bitmemiş kayıtlar, başlangıca göre sıralı. */
export function academicUpcoming(todayIso) {
  return ACADEMIC_EVENTS.filter((e) => e.end >= todayIso).sort((a, b) => a.start.localeCompare(b.start));
}
