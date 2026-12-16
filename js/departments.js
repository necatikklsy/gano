// Bölüm seçimi ekranı için semboller ve pastel renkler.
// Ders verisi data/ktun-dersler.json dosyasından (KTÜN "Eğitim Öğretim Planı" sayfaları) gelir.

export const PASTELS = [
  { bg: '#e8e4fb', ink: '#4a3d8f' }, // lavanta
  { bg: '#dcecfb', ink: '#1f4f7a' }, // gök mavisi
  { bg: '#dcf2e7', ink: '#22604a' }, // nane
  { bg: '#fde6da', ink: '#8a4527' }, // şeftali
  { bg: '#fbf0c9', ink: '#7a5d12' }, // tereyağı
  { bg: '#f9dfe8', ink: '#8c3555' }, // gül
  { bg: '#dff3f5', ink: '#1d5e66' }, // su yeşili
  { bg: '#ece9e4', ink: '#55493a' }, // kum
];

export const FACULTY_STYLE = {
  'Bilgisayar ve Bilişim Bilimleri Fakültesi': { icon: '🖥️', short: 'Bilgisayar ve Bilişim', p: 0 },
  'Mimarlık ve Tasarım Fakültesi': { icon: '📐', short: 'Mimarlık ve Tasarım', p: 3 },
  'Mühendislik ve Doğa Bilimleri Fakültesi': { icon: '🔬', short: 'Mühendislik ve Doğa Bilimleri', p: 1 },
  'Teknik Bilimler Meslek Yüksekokulu': { icon: '🛠️', short: 'Teknik Bilimler MYO', p: 2 },
};

// Sıra önemli: ilk eşleşen sembol kullanılır.
const ICONS = [
  [/yapay zeka/i, '🤖'],
  [/yazılım/i, '🧑‍💻'],
  [/bilgisayar programc/i, '⌨️'],
  [/bilgisayar/i, '💻'],
  [/iç mimar/i, '🛋️'],
  [/endüstri ürünleri/i, '🎨'],
  [/mimarlık/i, '🏛️'],
  [/şehir/i, '🏙️'],
  [/elektrik-elektronik/i, '⚡'],
  [/endüstri/i, '🏭'],
  [/harita ve kadastro/i, '📍'],
  [/harita/i, '🗺️'],
  [/jeoloji/i, '🪨'],
  [/kimya müh/i, '⚗️'],
  [/kimya/i, '🧪'],
  [/maden/i, '⛏️'],
  [/makine resim/i, '📏'],
  [/tarım/i, '🚜'],
  [/makine/i, '⚙️'],
  [/metalurji/i, '🔩'],
  [/inşaat müh/i, '🏗️'],
  [/inşaat/i, '👷'],
  [/çevre/i, '🌿'],
  [/basım/i, '🖨️'],
  [/haberleşme/i, '📡'],
  [/kontrol/i, '🎛️'],
  [/elektronik/i, '🔋'],
  [/elektrik/i, '🔌'],
  [/giyim/i, '🧵'],
  [/gıda/i, '🥫'],
  [/mobilya/i, '🪑'],
  [/nükleer/i, '☢️'],
  [/yalıtım/i, '🧱'],
  [/iklimlendirme/i, '❄️'],
  [/iş sağlığı/i, '🦺'],
];

export function iconFor(name) {
  const low = name.toLocaleLowerCase('tr-TR');
  const hit = ICONS.find(([re]) => re.test(low));
  return hit ? hit[1] : '🎓';
}

// KTÜN sitesinde öğretim planı okunabilir biçimde bulunamayan bölümler.
// Seçilebilirler; dersler elle eklenir.
export const MISSING = [
  { faculty: 'Mimarlık ve Tasarım Fakültesi', name: 'Mimarlık' },
  { faculty: 'Mimarlık ve Tasarım Fakültesi', name: 'Endüstri Ürünleri Tasarımı' },
  { faculty: 'Mühendislik ve Doğa Bilimleri Fakültesi', name: 'Çevre Mühendisliği' },
];

/**
 * Katalogdaki programları ekranda gösterilecek bölüm kartlarına çevirir.
 * Fakültelerde bir bölümün birden çok planı (giriş yılı, ikinci öğretim…) tek kartta toplanır.
 * Meslek yüksekokulunda her program ayrı karttır.
 */
export function departmentCards(catalog) {
  const map = new Map();
  for (const p of catalog.programs) {
    const myo = /Meslek Yüksekokulu/i.test(p.faculty);
    const name = myo ? p.program : p.department;
    const key = `${p.faculty}|${name}`;
    if (!map.has(key)) map.set(key, { key, faculty: p.faculty, name, programs: [] });
    map.get(key).programs.push(p);
  }
  for (const m of MISSING) {
    const key = `${m.faculty}|${m.name}`;
    if (!map.has(key)) map.set(key, { key, faculty: m.faculty, name: m.name, programs: [], missing: true });
  }
  const cards = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  cards.forEach((c, i) => { c.icon = iconFor(c.name); c.pastel = PASTELS[i % PASTELS.length]; });
  const faculties = Object.keys(FACULTY_STYLE).filter((f) => cards.some((c) => c.faculty === f));
  return faculties.map((f) => ({ faculty: f, ...FACULTY_STYLE[f], cards: cards.filter((c) => c.faculty === f) }));
}

/** Programdaki en yüksek yarıyıla göre sınıf sayısı (lisans 4, önlisans 2). */
export function classCount(program) {
  if (!program || !program.courses.length) return /Meslek/i.test(program?.faculty || '') ? 2 : 4;
  const maxS = Math.max(...program.courses.map((c) => c.s || 1));
  return Math.max(1, Math.ceil(maxS / 2));
}
