import {
  SCALES, DEFAULTS, getScale, lettersOf, courseResult, summarize, requiredFinal, attendance,
  midtermAverage, letterRanges,
} from './rules.js';
import { PASTELS, departmentCards, classCount } from './departments.js';
import { load, save, uid, exportJson, importJson, sampleData, termOf } from './store.js';
import { initShare, renderShare, shareAfterSave, toggleShare } from './share.js';
import { ACADEMIC_EVENTS, ACADEMIC_KINDS, ACADEMIC_SOURCE, ACADEMIC_YEAR, academicOn, academicUpcoming } from './academic.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const dialog = $('#dialog');

let state = load();
let calOffset = 0; // takvimde gösterilen ay (bugüne göre)

const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'];

const STATUS_TEXT = {
  passed: 'Geçti',
  conditional: 'Şartlı geçti',
  'conditional-passed': 'Şartlı geçti (YANO ≥ 2,50)',
  failed: 'Kaldı',
  pending: 'Not bekleniyor',
};
const LEVEL_TEXT = { ok: 'Güvende', warn: 'Dikkat', danger: 'Sınırda', over: 'Devamsızlıktan kalma riski', unknown: 'Saat girilmemiş' };

/* ---------------- yardımcılar ---------------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 2) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }));
/** Yerel saate göre YYYY-AA-GG (toISOString UTC'ye kaydırır). */
const localIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));

function persist(msg) {
  save(state);
  shareAfterSave();
  if (msg) toast(msg);
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

function currentSemester() {
  return state.semesters.find((s) => s.id === state.activeSemester) || state.semesters[state.semesters.length - 1];
}

function allCourses() {
  return state.semesters.flatMap((s) => s.courses);
}

function coursePastel(course) {
  if (course.color) return { bg: `color-mix(in srgb, ${course.color} 24%, #fff)`, ink: course.color };
  const idx = allCourses().findIndex((c) => c.id === course.id);
  return PASTELS[(idx < 0 ? 0 : idx) % PASTELS.length];
}
function courseColor(course) {
  return course.color || coursePastel(course).ink;
}
const pastelVars = (c) => { const p = coursePastel(c); return `--pb:${p.bg};--pi:${p.ink};--c:${p.ink}`; };

/** Düzenli sayfa başlığı: üst etiket, başlık, alt satır ve sağda eylemler. */
function pageHead(kicker, title, sub = '', actions = '') {
  return `<header class="page-h reveal"><div><div class="kicker">${kicker}</div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</header>`;
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const OPT = '<span class="opt-tag">Zorunlu değil</span>';

function weekOf(dateStr, startStr) {
  if (!dateStr || !startStr) return null;
  const d = new Date(`${dateStr}T00:00`);
  const s = new Date(`${startStr}T00:00`);
  const w = Math.floor((d - s) / (7 * 864e5)) + 1;
  return w >= 1 && w <= state.settings.weeks ? w : null;
}

/** Sayıyı 0'dan hedefe doğru sayarak gösterir. */
function countUp(el, target, decimals = 2, ms = 1100) {
  if (target == null) { el.textContent = '—'; return; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(target, decimals); return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - p) ** 3;
    el.textContent = fmt(target * e, decimals);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Bir sonraki karede genişlik/ofset değerlerini uygular ki CSS geçişi oynasın. */
function animateIn(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll('[data-width]').forEach((el) => { el.style.width = el.dataset.width; });
    root.querySelectorAll('[data-offset]').forEach((el) => { el.style.strokeDashoffset = el.dataset.offset; });
    root.querySelectorAll('[data-height]').forEach((el) => { el.style.height = el.dataset.height; });
    root.querySelectorAll('[data-left]').forEach((el) => { el.style.left = `${Math.max(0, Math.min(100, num(el.dataset.left)))}%`; });
    root.querySelectorAll('.trend, .dist').forEach((el) => el.classList.add('go'));
    root.querySelectorAll('[data-count]').forEach((el) => countUp(el, num(el.dataset.count), Number(el.dataset.dec ?? 2)));
  }));
}


/** Tarayıcının confirm/prompt pencereleri yerine sayfa içi onay penceresi. */
function ask(message, defaultValue, okText) {
  const withInput = defaultValue !== undefined;
  dialog.innerHTML = `<form method="dialog" id="askForm">
    <p style="margin:0;font-weight:600">${esc(message)}</p>
    ${withInput ? `<input name="v" value="${esc(defaultValue)}" required>` : ''}
    <div class="actions"><button type="button" class="ghost" data-close>Vazgeç</button><button type="submit" class="${withInput || okText ? '' : 'danger'}">${okText || (withInput ? 'Kaydet' : 'Evet, sil')}</button></div>
  </form>`;
  return new Promise((resolve) => {
    const form = $('#askForm', dialog);
    let result = withInput ? null : false;
    form.addEventListener('click', (x) => { if (x.target.matches('[data-close]')) dialog.close(); });
    form.addEventListener('submit', (x) => {
      x.preventDefault();
      result = withInput ? new FormData(form).get('v').trim() : true;
      dialog.close();
    });
    dialog.addEventListener('close', () => resolve(result), { once: true });
    dialog.showModal();
  });
}

/* ---------------- yönlendirme ---------------- */
const VIEWS = { sinif: () => renderShare(), diger: renderMore, kurulum: renderSetup, ozet: renderSummary, dersler: renderCourses, notlar: renderGrades, devamsizlik: renderAttendance, program: renderSchedule, takvim: renderCalendar, transkript: renderTranscript, hesap: renderCalc, ayarlar: renderSettings };

function route() {
  const fresh = isFresh();
  let name = (location.hash || '#ozet').slice(1);
  if (fresh && name !== 'kurulum') name = 'kurulum';
  document.body.classList.toggle('onboarding', fresh);
  const fn = VIEWS[name] || renderSummary;
  const tab = !VIEWS[name] ? 'ozet' : ['dersler', 'transkript', 'hesap', 'kurulum', 'ayarlar', 'takvim'].includes(name) ? 'diger' : name;
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === tab));
  renderSemesterSelect();
  view.classList.remove('view-enter');
  view.innerHTML = fn();
  void view.offsetWidth;
  view.classList.add('view-enter');
  animateIn(view);
  $('#tabs a.active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

function renderSemesterSelect() {
  const sel = $('#semesterSelect');
  const cur = currentSemester();
  sel.innerHTML = state.semesters.map((s) => `<option value="${s.id}" ${s.id === cur?.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
}

$('#semesterSelect').addEventListener('change', (e) => {
  state.activeSemester = e.target.value;
  persist();
  route();
});
window.addEventListener('hashchange', route);

/* ---------------- Ana sayfa ---------------- */
function renderSummary() {
  const sum = summarize(state.semesters, state.settings);
  const sem = currentSemester();
  const semSum = sum.perSemester.find((p) => p.semester.id === sem?.id);
  const gano = sum.gano.avg;
  const prof = state.profile || {};
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const atts = (sem?.courses || []).map((c) => ({ c, a: attendance(c, state.settings) }));
  const risky = atts.filter((x) => ['danger', 'over'].includes(x.a.level));
  const semEcts = (sem?.courses || []).reduce((a, c) => a + (Number(c.ects) || 0), 0);

  const info = [prof.department, sem?.name].filter(Boolean);
  const hero = `<section class="hero reveal">
    <div class="avatar" aria-hidden="true">${prof.name ? esc(initials(prof.name)) : '🎓'}</div>
    <div>
      <div class="small">${hello}${prof.name ? ',' : ''}</div>
      <h1>${esc(prof.name || 'Hoş geldin')}</h1>
      <div class="chips" style="margin-top:6px">${info.map((x) => `<span class="chip">${esc(x)}</span>`).join('') || '<span class="small">Bölümünü seçerek başla.</span>'}</div>
    </div>
    <div class="row" style="margin-left:auto">
      ${prof.advisor ? `<div class="advisor small"><span>Danışman</span><b>${esc(prof.advisor)}</b>${prof.advisorRoom ? `<span>Oda: ${esc(prof.advisorRoom)}</span>` : ''}</div>` : ''}
    </div>
  </section>`;

  if (!allCourses().length) {
    return `${hero}
      <div class="card empty reveal">
        <span class="big">🎓</span>
        <p><b>Önce bölümünü, sınıfını ve dönemini seç.</b><br>Derslerin KTÜN öğretim planından kredisi ve AKTS'siyle gelsin; sonra vize ve final notlarını gir.</p>
        <div class="row" style="justify-content:center">
          <a class="btn" href="#kurulum" style="text-decoration:none">🏫 Bölümümü seç</a>
          <button class="ghost" data-action="sample">Örnek verilerle dene</button>
        </div>
      </div>`;
  }

  const kpis = `<div class="kpis">
    <div class="kpi" style="--i:0;--pb:var(--lav);--pi:var(--lav-ink)"><span class="ico">🎓</span><div class="lbl">GANO</div><div class="num" data-count="${gano ?? ''}">—</div><div class="hint">4,00 üzerinden</div></div>
    <div class="kpi" style="--i:1;--pb:var(--sky);--pi:var(--sky-ink)"><span class="ico">📊</span><div class="lbl">Dönem ortalaması</div><div class="num" data-count="${semSum?.yano.avg ?? ''}">—</div><div class="hint">${esc(sem?.name)} YANO</div></div>
    <div class="kpi" style="--i:2;--pb:var(--mint);--pi:var(--mint-ink)"><span class="ico">📚</span><div class="lbl">Bu dönem</div><div class="num"><span data-count="${sem?.courses.length || 0}" data-dec="0">0</span> <small style="font-size:1rem">ders</small></div><div class="hint">${fmt(semEcts, 0)} AKTS · başarılı toplam ${fmt(sum.ectsPassed, 0)} AKTS</div></div>
    <div class="kpi" style="--i:3;--pb:var(${risky.length ? '--rose' : '--peach'});--pi:var(${risky.length ? '--rose-ink' : '--peach-ink'})"><span class="ico">📅</span><div class="lbl">Devamsızlık</div><div class="num" data-count="${risky.length}" data-dec="0">0</div><div class="hint">${risky.length ? 'derste sınıra yakınsın' : 'riskli ders yok'}</div></div>
  </div>`;

  const rows = (semSum?.rows || []).map(({ course: c, result: r, status: st }, i) => {
    const a = attaFor(atts, c);
    const pct = a.limit ? Math.min(100, (a.used / a.limit) * 100) : 0;
    const mid = midtermAverage(c);
    let gradeCell;
    if (r) gradeCell = `<span class="letter st-${st}">${esc(r.letter)}</span> <span class="small muted">${r.score != null ? fmt(r.score) : ''}</span>`;
    else if (mid != null) {
      const g = passNeed(mid);
      gradeCell = g > 100 ? '<span class="small" style="color:var(--over)">Finalle geçmek zor</span>' : `<span class="small">Finalden <b>${g}</b>+</span>`;
    } else gradeCell = '<span class="small muted">Not yok</span>';
    return `<tr style="--i:${i};${pastelVars(c)}">
      <td><div class="cname"><span class="dot"></span><span><b>${esc(c.name)}</b><small>${esc(c.code)} · ${esc(c.ects)} AKTS</small></span></div></td>
      <td>${mid != null ? fmt(mid) : '—'}</td>
      <td>${gradeCell}</td>
      <td><div class="mini ${a.level}"><i data-width="${pct}%"></i></div><div class="mini-t">${a.total ? `${a.used} / ${a.limit} saat` : 'saat yok'}</div></td>
    </tr>`;
  }).join('');

  return `${hero}${dupNotice()}${kpis}
  <div class="home-grid">
    <div class="card reveal" style="--i:2">
      <div class="card-h"><h2>Bu dönemki derslerim</h2><a class="small" href="#notlar">Not gir →</a></div>
      <div class="table-wrap"><table class="ctable">
        <thead><tr><th>Ders</th><th>Vize ort.</th><th>Not</th><th>Devamsızlık</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card reveal" style="--i:3">${todayCard()}</div>
      <div class="card reveal" style="--i:4">
        <div class="card-h"><h2>Yaklaşanlar</h2><a class="small" href="#takvim">Takvim →</a></div>
        ${(() => { const x = nextExamPeriod(); if (!x) return ''; const d = dayDiff(x.start); return `<div class="exam-banner"><span>🎯 <b>${esc(x.title)}</b><br><span class="small">${rangeText(x)}</span></span><span class="ev-count">${d <= 0 ? '<b>Şu an</b>' : `<b data-count="${d}" data-dec="0">0</b><small>gün</small>`}</span></div>`; })()}
        ${(() => { const up = upcomingEvents().slice(0, 3); return up.length ? `<ul class="upcoming">${up.map((e, i) => eventRow(e, i)).join('')}</ul>` : '<p class="muted small" style="margin:0">Yaklaşan sınav ya da ödev yok. <a href="#takvim">Ekle</a></p>'; })()}
      </div>
    </div>
  </div>`;
}

/* ---------------- Diğer ---------------- */
function renderMore() {
  const items = [
    ['#takvim', '⏰', 'Takvim', 'Akademik takvim, sınav ve ödevlerin', 'rose'],
    ['#dersler', '📇', 'Ders kartları', 'Kod, kredi, hoca, derslik bilgileri', 'sky'],
    ['#transkript', '📄', 'Transkript ve grafikler', 'Tüm dönemler, ortalama gidişatı, yazdırma', 'lav'],
    ['#hesap', '🧮', 'Not hesaplayıcı', 'Finalden kaç almalıyım?', 'mint'],
    ['#kurulum', '🏫', 'Bölüm / sınıf / dönem', 'Seçimini değiştir ya da yeni döneme geç', 'peach'],
    ['#ayarlar', '⚙️', 'Ayarlar', 'Profil, kurallar, yedekleme', 'butter'],
  ];
  return `${pageHead('Menü', 'Diğer', '')}<div class="big-choices">${items.map(([h, e, t, d, c], i) => `<a class="choice" href="${h}" style="--i:${i};--pb:var(--${c});--pi:var(--${c}-ink);text-decoration:none"><span class="emo">${e}</span><b>${t}</b><small>${d}</small></a>`).join('')}</div>`;
}

const attaFor = (atts, c) => (atts.find((x) => x.c.id === c.id) || { a: attendance(c, state.settings) }).a;

/** Geçmek için (koşulsuz geçen en düşük harf) finalden gereken puan. */
function passLetters() {
  const scale = getScale(state.settings.scale);
  const passing = scale.table.filter((t) => t[2] > 0 && !scale.failing.includes(t[1])).map((t) => t[1]);
  const goal = [...passing].reverse().find((l) => !scale.conditional.includes(l));
  const cond = [...passing].reverse().find((l) => scale.conditional.includes(l)) || null;
  return { goal, cond, scale };
}
function passNeed(mid) {
  const { goal } = passLetters();
  return requiredFinal(mid, state.settings).find((x) => x.letter === goal).need;
}

const toMin = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
const todayIndex = () => (new Date().getDay() + 6) % 7; // Pazartesi = 0

/** Ana sayfadaki "Bugünkü derslerim" zaman çizelgesi. */
function todayCard() {
  const sem = currentSemester();
  let di = todayIndex();
  let title = 'Bugünkü derslerim';
  if (di > 4) { di = 0; title = 'Pazartesi dersleri'; }
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const isToday = di === todayIndex();
  const list = [];
  (sem?.courses || []).forEach((c) => (c.slots || []).forEach((s) => { if (Number(s.day) === di) list.push({ c, s }); }));
  list.sort((a, b) => toMin(a.s.start) - toMin(b.s.start));
  const items = list.map(({ c, s }, i) => {
    const st = isToday && nowMin >= toMin(s.end) ? 'past' : isToday && nowMin >= toMin(s.start) ? 'now' : '';
    return `<li class="${st}" style="--i:${i};${pastelVars(c)}"><span class="t">${esc(s.start)}<small>${esc(s.end)}</small></span><span><b>${esc(c.name)}</b><br><span class="small">${st === 'now' ? '● Şu an derste' : esc(s.room || c.room || c.code || '')}</span></span></li>`;
  }).join('');
  return `<div class="card-h"><h2>${title}</h2><a class="small" href="#program">Program →</a></div>
    ${list.length ? `<ul class="today-list">${items}</ul>` : `<p class="muted small" style="margin:0">${(sem?.courses || []).some((c) => c.slots?.length) ? 'Bu gün dersin yok. 🎉' : 'Ders saatlerini <a href="#program">Ders programı</a> bölmesinden ekleyebilirsin.'}</p>`}`;
}

function initials(name) {
  return (name || 'Ö').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase('tr-TR')).join('');
}

/** Dönem dönem YANO ve birikimli GANO çizgisi; çizgiler ekrana çizilerek gelir. */
function trendChart(sum) {
  const pts = [];
  const latest = new Map();
  sum.perSemester.forEach((p) => {
    p.rows.forEach((r) => {
      if (!r.result) return;
      const key = (r.course.code || r.course.name || r.course.id).trim().toUpperCase();
      latest.set(key, { ects: Number(r.course.ects), coef: r.result.coef });
    });
    let t = 0; let e = 0;
    latest.forEach((v) => { if (v.coef != null && v.ects > 0) { t += v.coef * v.ects; e += v.ects; } });
    pts.push({ name: p.semester.name, yano: p.yano.avg, gano: e ? t / e : null });
  });
  if (!pts.some((p) => p.yano != null)) return '<p class="muted small">Not girdikçe grafik burada oluşacak.</p>';
  const W = 460; const H = 190; const L = 30; const R = 12; const T = 12; const B = 34;
  const x = (i) => (pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const y = (v) => T + (1 - v / 4) * (H - T - B);
  const line = (key) => {
    const d = pts.map((p, i) => (p[key] == null ? null : `${x(i)},${y(p[key])}`)).filter(Boolean);
    return d.length ? `M${d.join(' L')}` : '';
  };
  const grid = [0, 1, 2, 3, 4].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v}</text>`).join('');
  const dots = (key, cls) => pts.map((p, i) => (p[key] == null ? '' : `<circle cx="${x(i)}" cy="${y(p[key])}" r="4.5" class="${cls}" style="--i:${i}"><title>${esc(p.name)}: ${fmt(p[key])}</title></circle>`)).join('');
  const short = (n) => n.replace(/20(\d\d)\s*-\s*20(\d\d)/, '$1-$2');
  const anchor = (i) => (pts.length < 2 ? 'middle' : i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle');
  const labels = pts.map((p, i) => `<text x="${x(i)}" y="${H - 10}" text-anchor="${anchor(i)}" class="ax">${esc(short(p.name))}</text>`).join('');
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="YANO ve GANO grafiği">
      ${grid}
      <path d="${line('gano')}" class="ln gano" pathLength="1"/>
      <path d="${line('yano')}" class="ln yano" pathLength="1"/>
      ${dots('gano', 'dt gano')}${dots('yano', 'dt yano')}${labels}
    </svg>
    <div class="legend small"><span class="lg yano"></span>YANO <span class="lg gano"></span>GANO</div>`;
}

function letterChart(sum) {
  const counts = new Map(lettersOf(state.settings.scale).map((l) => [l, 0]));
  sum.perSemester.forEach((p) => p.rows.forEach((r) => { if (r.result && counts.has(r.result.letter)) counts.set(r.result.letter, counts.get(r.result.letter) + 1); }));
  const max = Math.max(1, ...counts.values());
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (!total) return '<p class="muted small">Harf notları oluştukça dağılım burada görünecek.</p>';
  const scale = getScale(state.settings.scale);
  return `<div class="dist">${[...counts].map(([l, n], i) => {
    const cls = scale.failing.includes(l) ? 'f' : scale.conditional.includes(l) ? 'c' : 'p';
    return `<div class="dcol" title="${l}: ${n} ders"><span class="dn">${n || ''}</span><div class="dbar ${cls}" style="--h:${(n / max) * 100}%;--i:${i}"></div><span class="dl">${l}</span></div>`;
  }).join('')}</div>`;
}

/* ---------------- Takvim (sınav, ödev, etkinlik) ---------------- */
const EVENT_TYPES = {
  midterm: { label: 'Vize', icon: '📝', color: '#2b6cb0' },
  final: { label: 'Final', icon: '🎯', color: '#c53030' },
  makeup: { label: 'Bütünleme', icon: '🔁', color: '#9c4221' },
  homework: { label: 'Ödev', icon: '📌', color: '#2f855a' },
  project: { label: 'Proje / Rapor', icon: '🧪', color: '#6b46c1' },
  other: { label: 'Diğer', icon: '⭐', color: '#b7791f' },
};

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const dayDiff = (dateStr) => Math.round((new Date(`${dateStr}T00:00`) - today()) / 864e5);

function upcomingEvents() {
  return (state.events || [])
    .filter((e) => e.date && dayDiff(e.date) >= 0 && !e.done)
    .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
}

function eventRow(e, i) {
  const t = EVENT_TYPES[e.type] || EVENT_TYPES.other;
  const d = dayDiff(e.date);
  const when = d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : d < 0 ? `${-d} gün önce` : null;
  return `<li class="ev reveal ${d >= 0 && d <= 3 && !e.done ? 'soon' : ''} ${e.done ? 'done' : ''}" style="--i:${i};--c:${t.color}">
    <span class="ev-icon" aria-hidden="true">${t.icon}</span>
    <span class="ev-body"><b>${esc(e.title)}</b><span class="small muted">${t.label} · ${new Date(`${e.date}T00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'short' })}${e.time ? ` · ${esc(e.time)}` : ''}${e.note ? ` · ${esc(e.note)}` : ''}</span></span>
    <span class="ev-count">${when ? `<b>${when}</b>` : `<b data-count="${d}" data-dec="0">0</b><small>gün</small>`}</span>
  </li>`;
}

function renderCalendar() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + calOffset);
  const y = base.getFullYear(); const m = base.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // Pazartesi = 0
  const daysIn = new Date(y, m + 1, 0).getDate();
  const iso = (d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const todayIso = localIso();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<div class="cd empty-cell"></div>');
  for (let d = 1; d <= daysIn; d++) {
    const evs = (state.events || []).filter((e) => e.date === iso(d));
    const acad = academicOn(iso(d));
    const ak = acad.find((a) => a.kind === 'exam') || acad.find((a) => a.kind === 'holiday') || acad[0];
    const tip = acad.map((a) => a.title).join(', ');
    cells.push(`<button class="cd ${iso(d) === todayIso ? 'today' : ''} ${ak ? `ak-${ak.kind}` : ''}" data-action="add-event" data-date="${iso(d)}" style="--i:${d}" title="${esc(tip)}" aria-label="${d} ${base.toLocaleDateString('tr-TR', { month: 'long' })}${tip ? `, ${esc(tip)}` : ''}${evs.length ? `, ${evs.length} etkinlik` : ''}">
      <span class="cn">${d}</span>
      <span class="cdots">${evs.slice(0, 3).map((e) => `<i style="background:${(EVENT_TYPES[e.type] || EVENT_TYPES.other).color}"></i>`).join('')}</span>
    </button>`);
  }
  const all = [...(state.events || [])].sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
  const next = all.filter((e) => dayDiff(e.date) >= 0);
  const past = all.filter((e) => dayDiff(e.date) < 0).reverse();
  const list = (arr) => `<ul class="upcoming">${arr.map((e, i) => eventRow(e, i).replace('</li>', `<span class="ev-tools"><button class="icon" data-action="toggle-event" data-id="${e.id}" title="Tamamlandı">${e.done ? '↩️' : '✓'}</button><button class="icon" data-action="edit-event" data-id="${e.id}" title="Düzenle">✏️</button><button class="icon" data-action="delete-event" data-id="${e.id}" title="Sil">🗑️</button></span></li>`)).join('')}</ul>`;
  return `${pageHead('Planlama', 'Takvim', `KTÜN ${ACADEMIC_YEAR} akademik takvimi ve kendi sınav / ödev tarihlerin`, '<button data-action="add-event">+ Sınav / ödev ekle</button>')}
    <div class="grid cols-2">
      <div class="card reveal">
        <div class="row spread cal-head">
          <button class="icon" data-action="cal-prev" aria-label="Önceki ay">‹</button>
          <b>${base.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</b>
          <button class="icon" data-action="cal-next" aria-label="Sonraki ay">›</button>
        </div>
        <div class="cal">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => `<div class="cw">${d}</div>`).join('')}${cells.join('')}</div>
        <div class="legend small">${Object.values(EVENT_TYPES).map((t) => `<span class="lg" style="background:${t.color}"></span>${t.label}`).join(' ')}</div>
        <div class="legend small"><b>KTÜN:</b> <span class="lg ak-exam"></span>Sınav dönemi <span class="lg ak-holiday"></span>Tatil <span class="lg ak-reg"></span>Kayıt <span class="lg ak-result"></span>Not ilanı <span class="lg ak-term"></span>Dönem başı/sonu</div>
        ${monthAcademic(y, m)}
      </div>
      <div class="card reveal" style="--i:1">
        ${academicCard()}
        <h2 style="margin-top:18px">Sınavlarım ve ödevlerim</h2>
        ${next.length ? list(next) : '<p class="muted small">Yaklaşan etkinlik yok. Takvimde bir güne dokunarak ekleyebilirsin.</p>'}
        ${past.length ? `<details><summary class="small muted">Geçmiş (${past.length})</summary>${list(past)}</details>` : ''}
      </div>
    </div>`;
}

/** Bu aydaki KTÜN akademik takvim kayıtları. */
function monthAcademic(y, m) {
  const a = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const b = `${y}-${String(m + 1).padStart(2, '0')}-31`;
  const items = ACADEMIC_EVENTS.filter((e) => e.start <= b && e.end >= a).sort((p, q) => p.start.localeCompare(q.start));
  if (!items.length) return '';
  return `<ul class="acad-month small">${items.map((e) => `<li><span class="lg ak-${e.kind}"></span>${esc(e.title)} <span class="muted">${rangeText(e)}</span></li>`).join('')}</ul>`;
}

function rangeText(e) {
  const f = (iso, opt) => new Date(`${iso}T00:00`).toLocaleDateString('tr-TR', opt);
  if (e.start === e.end) return f(e.start, { day: 'numeric', month: 'long' });
  return `${f(e.start, { day: 'numeric', month: 'short' })} – ${f(e.end, { day: 'numeric', month: 'short' })}`;
}

/** Akademik takvimde sıradaki kayıtlar, geri sayımla. */
function academicCard(limit = 6) {
  const t = localIso();
  const list = academicUpcoming(t).filter((e) => e.kind !== 'term' || e.start >= t);
  const row = (e, i) => {
    const d = dayDiff(e.start);
    const ongoing = d <= 0;
    return `<li class="ev reveal ${e.kind === 'exam' && d <= 14 ? 'soon' : ''}" style="--i:${i};--c:${ACADEMIC_KINDS[e.kind].color}">
      <span class="ev-icon" aria-hidden="true">${{ exam: '🎯', term: '🏫', reg: '🗂️', result: '📢', holiday: '🎉' }[e.kind]}</span>
      <span class="ev-body"><b>${esc(e.title)}</b><span class="small muted">${ACADEMIC_KINDS[e.kind].label} · ${rangeText(e)}</span></span>
      <span class="ev-count">${ongoing ? '<b>Şu an</b>' : `<b data-count="${d}" data-dec="0">0</b><small>gün</small>`}</span>
    </li>`;
  };
  return `<div class="row spread"><h2>KTÜN akademik takvimi</h2><a class="small" href="${ACADEMIC_SOURCE}" target="_blank" rel="noopener">Kaynak ↗</a></div>
    <ul class="upcoming">${list.slice(0, limit).map(row).join('')}</ul>
    ${list.length > limit ? `<details><summary class="small muted">Tümünü göster (${list.length})</summary><ul class="upcoming">${list.slice(limit).map(row).join('')}</ul></details>` : ''}
    <p class="small muted">${ACADEMIC_YEAR} önlisans ve lisans takvimi. Üniversitenin yayımladığı dosya adı "taslak" içeriyor; kesin tarihler için kaynağa bak.</p>`;
}

/** Özet sayfası için sıradaki sınav dönemi. */
function nextExamPeriod() {
  const t = localIso();
  return ACADEMIC_EVENTS.filter((e) => e.kind === 'exam' && e.end >= t).sort((a, b) => a.start.localeCompare(b.start))[0];
}

function openEventDialog(ev, presetDate) {
  const e = ev || {};
  const courses = currentSemester().courses;
  dialog.innerHTML = `<form method="dialog" id="eventForm">
    <h2>${ev ? 'Etkinliği düzenle' : 'Sınav / ödev ekle'}</h2>
    <div class="form-grid">
      <label class="field">Tür<select name="type">${Object.entries(EVENT_TYPES).map(([k, t]) => `<option value="${k}" ${e.type === k ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}</select></label>
      <label class="field">Ders<select name="course"><option value="">—</option>${courses.map((c) => `<option value="${c.id}" ${e.courseId === c.id ? 'selected' : ''}>${esc(c.code || c.name)}</option>`).join('')}</select></label>
      <label class="field wide">Başlık<input name="title" value="${esc(e.title)}" placeholder="Boş bırakırsan ders ve türden oluşur"></label>
      <label class="field">Tarih<input type="date" name="date" required value="${esc(e.date || presetDate || localIso())}"></label>
      <label class="field">Saat<input type="time" name="time" value="${esc(e.time || '')}"></label>
      <label class="field wide">Not / yer<input name="note" value="${esc(e.note)}" placeholder="ör. A-104, konu 1-5"></label>
    </div>
    <div class="actions"><button type="button" class="ghost" data-close>Vazgeç</button><button type="submit">Kaydet</button></div>
  </form>`;
  const form = $('#eventForm', dialog);
  form.addEventListener('click', (x) => { if (x.target.matches('[data-close]')) dialog.close(); });
  form.addEventListener('submit', (x) => {
    x.preventDefault();
    const fd = new FormData(form);
    const course = courses.find((c) => c.id === fd.get('course'));
    const type = fd.get('type');
    const data = {
      type, courseId: course?.id || '', date: fd.get('date'), time: fd.get('time'), note: fd.get('note').trim(),
      title: fd.get('title').trim() || `${course ? `${course.name} ` : ''}${EVENT_TYPES[type].label.toLocaleLowerCase('tr-TR')}`,
    };
    if (ev) Object.assign(ev, data);
    else state.events.push({ id: uid(), done: false, ...data });
    dialog.close();
    const d = dayDiff(data.date);
    persist(d > 0 ? `Kaydedildi · ${d} gün kaldı` : 'Kaydedildi');
    route();
  });
  dialog.showModal();
}

/* ---------------- Transkript ---------------- */
function renderTranscript() {
  const sum = summarize(state.semesters, state.settings);
  const prof = state.profile || {};
  const scale = getScale(state.settings.scale);
  const blocks = sum.perSemester.map((p, i) => `
    <section class="card tr-sem reveal" style="--i:${i}">
      <div class="row spread"><h2>${esc(p.semester.name)}</h2><span class="small muted">YANO <b>${fmt(p.yano.avg)}</b> · ${p.yano.ects} AKTS</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Kod</th><th>Ders adı</th><th>Kredi</th><th>AKTS</th><th>Not</th><th>Katsayı</th><th>Ağırlıklı</th></tr></thead>
        <tbody>${p.rows.map((r) => `<tr>
          <td>${esc(r.course.code)}</td><td>${esc(r.course.name)}</td><td>${esc(r.course.credit ?? '—')}</td><td>${esc(r.course.ects)}</td>
          <td><span class="letter st-${r.status}">${esc(r.result?.letter || '—')}</span></td>
          <td>${r.result?.coef != null ? fmt(r.result.coef) : '—'}</td>
          <td>${r.result?.coef != null ? fmt(r.result.coef * Number(r.course.ects)) : '—'}</td></tr>`).join('')}</tbody>
      </table></div>
    </section>`).join('');
  return `<div class="no-print">${pageHead('Belgeler', 'Transkript', 'Tüm dönemlerin notları, YANO ve GANO', '<button class="ghost" data-action="print">🖨️ Yazdır / PDF</button>')}</div>
    <div class="card tr-head reveal">
      <div><b>${esc(prof.name || 'Öğrenci')}</b> ${prof.number ? `· ${esc(prof.number)}` : ''}<br><span class="small muted">${esc(prof.department || '')} · Konya Teknik Üniversitesi</span></div>
      <div class="tr-gano"><span class="small muted">GANO</span><b data-count="${sum.gano.avg ?? ''}">—</b><span class="small muted">${sum.gano.ects} AKTS</span></div>
    </div>
    <div class="grid cols-2 no-print" style="margin-bottom:14px">
      <div class="card reveal"><h2>Ortalama gidişatı</h2>${trendChart(sum)}</div>
      <div class="card reveal" style="--i:1"><h2>Harf notu dağılımı</h2>${letterChart(sum)}</div>
    </div>
    ${blocks}
    <p class="small muted">Bu belge resmî değildir; öğrencinin kendi girdiği notlardan hesaplanmıştır. Tablo: ${esc(scale.label)}.</p>`;
}

/* ---------------- Derslerim ---------------- */
function renderCourses() {
  const sem = currentSemester();
  const cards = sem.courses.map((c, i) => {
    const r = courseResult(c, state.settings);
    const slots = (c.slots || []).map((s) => `${DAYS[s.day]?.slice(0, 3)} ${s.start}-${s.end}`).join(', ');
    return `<article class="card course-card reveal" style="--i:${i};--c:${courseColor(c)}">
      <div class="code">${esc(c.code)}</div>
      <h3>${esc(c.name)}</h3>
      <div class="chips">
        <span class="chip">${esc(c.theory || 0)}+${esc(c.practice || 0)} saat</span>
        <span class="chip">Kredi ${esc(c.credit ?? '—')}</span>
        <span class="chip">${esc(c.ects)} AKTS</span>
        <span class="chip">${c.kind === 'practice' ? 'Uygulamalı' : 'Teorik'}</span>
        ${c.elective ? '<span class="chip">Seçmeli</span>' : ''}
        ${r ? `<span class="chip letter st-${courseStatus(c)}">${esc(r.letter)}</span>` : ''}
      </div>
      <dl class="meta">
        <dt>Öğretim üyesi</dt><dd>${esc(c.instructor) || '—'}</dd>
        <dt>Derslik</dt><dd>${esc(c.room) || '—'}</dd>
        <dt>Saatler</dt><dd>${esc(slots) || '—'}</dd>
        ${c.email ? `<dt>E-posta</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}
        ${c.notes ? `<dt>Not</dt><dd>${esc(c.notes)}</dd>` : ''}
      </dl>
      <div class="tools">
        <button class="icon" data-action="edit-course" data-id="${c.id}" aria-label="Düzenle">✏️ Düzenle</button>
        <button class="icon" data-action="delete-course" data-id="${c.id}" aria-label="Sil">🗑️</button>
      </div>
    </article>`;
  }).join('');
  return `${pageHead(esc(sem.name), 'Ders bilgileri', 'Kod, kredi, AKTS, öğretim üyesi ve derslik', '<button class="accent" data-action="import-plan">🏫 KTÜN planından ekle</button><button class="ghost" data-action="add-course">+ Elle ekle</button>')}
    ${sem.courses.length ? `<div class="grid cols-2">${cards}</div>` : `<div class="card empty reveal"><span class="big">📚</span><p>Bu döneme henüz ders eklenmedi.</p><p class="small muted">Bölümünü ve sınıfını seç, dersler KTÜN öğretim planından kodu, kredisi, AKTS'si ve hocasıyla gelsin.</p><button class="accent" data-action="import-plan">🏫 KTÜN planından ekle</button></div>`}`;
}

function courseStatus(c) {
  const sum = summarize(state.semesters, state.settings);
  for (const p of sum.perSemester) {
    const row = p.rows.find((r) => r.course.id === c.id);
    if (row) return row.status;
  }
  return 'pending';
}

function courseForm(c = {}) {
  const slots = c.slots?.length ? c.slots : [];
  const slotRow = (s = {}, i) => `<div class="row slot" data-i="${i}">
      <select name="day">${DAYS.map((d, k) => `<option value="${k}" ${Number(s.day) === k ? 'selected' : ''}>${d}</option>`).join('')}</select>
      <input type="time" name="start" value="${esc(s.start || '08:30')}" step="300">
      <input type="time" name="end" value="${esc(s.end || '10:20')}" step="300">
      <button type="button" class="icon" data-remove-slot>✕</button>
    </div>`;
  const fromPlan = c.source && catalog?.programs.find((p) => p.id === c.source)?.courses.find((x) => x.c === c.code);
  return `<form method="dialog" id="courseForm">
    <h2>${c.id ? '✏️ Dersi düzenle' : '✍️ Elle ders ekle'}</h2>
    ${fromPlan ? `<p class="small muted" style="margin:0">KTÜN planındaki değer: ${fromPlan.t ?? 0}+${fromPlan.u ?? 0} saat · ${fromPlan.k ?? '—'} kredi · ${fromPlan.a} AKTS. Farklıysa değiştir; yalnızca senin kaydında değişir.</p>` : ''}
    <div class="form-grid">
      <label class="field wide">Ders adı<input name="name" required value="${esc(c.name)}" placeholder="ör. Yapı Statiği"></label>
      <label class="field wide">Öğretim üyesi (hoca)<input name="instructor" value="${esc(c.instructor)}" placeholder="ör. Dr. Öğr. Üyesi ..."></label>
      <label class="field">Kredi<input inputmode="decimal" name="credit" value="${esc(c.credit ?? '')}" placeholder="ör. 3"></label>
      <label class="field">AKTS<input inputmode="decimal" name="ects" required value="${esc(c.ects ?? 5)}"></label>
      <label class="field">Teorik saat / hafta<input type="number" min="0" name="theory" value="${esc(c.theory ?? 3)}"></label>
      <label class="field">Uygulama saat / hafta<input type="number" min="0" name="practice" value="${esc(c.practice ?? 0)}"></label>
      <label class="field">Devamsızlık sınırı
        <select name="kind">
          <option value="theory" ${c.kind !== 'practice' ? 'selected' : ''}>Teorik ders · %${state.settings.theoryLimit}</option>
          <option value="practice" ${c.kind === 'practice' ? 'selected' : ''}>Uygulamalı ders · %${state.settings.practiceLimit}</option>
        </select>
      </label>
      <label class="field">Bu ders
        <select name="extra">
          <option value="" ${!c.extra ? 'selected' : ''}>Bu dönemin dersi</option>
          <option value="alttan" ${c.extra === 'alttan' ? 'selected' : ''}>Alttan / üstten</option>
          <option value="secmeli" ${c.extra === 'secmeli' || (!c.extra && c.elective) ? 'selected' : ''}>Seçmeli</option>
          ${c.extra === 'elle' ? '<option value="elle" selected>Elle eklendi</option>' : ''}
        </select>
      </label>
    </div>
    <details class="more"><summary>Diğer bilgiler <span class="small muted">(kod, derslik, e-posta, renk, ders saatleri) · ${OPT}</span></summary>
      <div class="form-grid" style="margin-top:10px">
        <label class="field">Ders kodu<input name="code" value="${esc(c.code)}" placeholder="ör. MIM2001"></label>
        <label class="field">Derslik<input name="room" value="${esc(c.room)}" placeholder="ör. D-204"></label>
        <label class="field">Hocanın e-postası<input type="email" name="email" value="${esc(c.email)}"></label>
        <label class="field">Renk<input type="color" name="color" value="${esc(c.color || courseColor(c.id ? c : { id: 'x' }))}"></label>
        <label class="field wide">Not<textarea name="notes" rows="2">${esc(c.notes)}</textarea></label>
      </div>
      <div style="margin-top:10px">
        <div class="row spread"><b>Ders saatleri</b><button type="button" class="ghost" data-add-slot>+ Saat ekle</button></div>
        <div id="slots">${slots.map(slotRow).join('')}</div>
      </div>
    </details>
    <div class="actions">
      <button type="button" class="ghost" data-close>Vazgeç</button>
      <button type="submit" value="ok">Kaydet</button>
    </div>
  </form>`;
}

function openCourseDialog(course, preset = {}) {
  dialog.innerHTML = courseForm(course || preset);
  const form = $('#courseForm', dialog);
  form.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) dialog.close();
    if (e.target.matches('[data-remove-slot]')) e.target.closest('.slot').remove();
    if (e.target.matches('[data-add-slot]')) {
      const div = document.createElement('div');
      div.innerHTML = courseForm({ slots: [{}] }).match(/<div class="row slot"[\s\S]*?<\/div>/)[0];
      $('#slots', form).append(div.firstElementChild);
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const extra = fd.get('extra') || (course?.id ? '' : 'elle');
    const data = {
      code: fd.get('code').trim(),
      name: fd.get('name').trim(),
      instructor: fd.get('instructor').trim(),
      email: fd.get('email').trim(),
      room: fd.get('room').trim(),
      theory: num(fd.get('theory')) || 0,
      practice: num(fd.get('practice')) || 0,
      credit: num(fd.get('credit')),
      ects: num(fd.get('ects')) || 0,
      kind: fd.get('kind'),
      extra,
      elective: extra === 'secmeli' || (!!course?.elective && !extra),
      color: fd.get('color'),
      notes: fd.get('notes').trim(),
      slots: [...form.querySelectorAll('.slot')].map((s) => ({
        day: Number($('[name=day]', s).value), start: $('[name=start]', s).value, end: $('[name=end]', s).value,
      })),
    };
    if (data.credit != null && Number.isNaN(data.credit)) data.credit = null;
    const sem = currentSemester();
    if (course?.id) Object.assign(course, data);
    else sem.courses.push({ id: uid(), absences: [], midterm: null, midterm2: null, final: null, makeup: null, letter: '', ...data });
    dialog.close();
    persist(course?.id ? 'Ders güncellendi ✓' : 'Ders eklendi 🎉');
    route();
  });
  dialog.showModal();
}

/** "+ Ders ekle" düğmesi: üç seçenekli küçük pencere. */
function openAddMenu() {
  dialog.innerHTML = `<form method="dialog" class="addmenu"><h2>Hangi dersi ekleyeceksin?</h2>${addBox().replace(/<section[^>]*>|<\/section>|<div class="card-h">[\s\S]*?<\/div>/g, '')}<div class="actions"><button type="button" class="ghost" data-close>Vazgeç</button></div></form>`;
  dialog.querySelector('form').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { dialog.close(); return; }
    const b = e.target.closest('[data-action]');
    if (!b) return;
    e.preventDefault();
    const mode = b.dataset.action.replace('add-', '');
    if (mode === 'elle') openCourseDialog(null, { extra: 'elle' }); else openPlanDialog(mode);
  });
  dialog.showModal();
}

/* ---------------- KTÜN öğretim planından ders ekleme ---------------- */
let catalog = null;
async function loadCatalog() {
  if (catalog) return catalog;
  const res = await fetch('data/ktun-dersler.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  catalog = await res.json();
  return catalog;
}

const yariyil = (sinif, donem) => (Number(sinif) - 1) * 2 + (donem === 'bahar' ? 2 : 1);

/**
 * KTÜN planından ders seçme penceresi.
 * mode: 'donem' (bu dönemin dersleri), 'alttan' (planın tüm dönemleri), 'secmeli' (seçmeli dersler)
 */
async function openPlanDialog(mode = 'donem') {
  const sem = currentSemester();
  dialog.innerHTML = '<form method="dialog" id="planForm"><p class="muted">Öğretim planları yükleniyor…</p></form>';
  dialog.showModal();
  let cat;
  try { cat = await loadCatalog(); } catch (err) {
    dialog.innerHTML = `<form method="dialog"><p>Öğretim planları yüklenemedi (${esc(err.message)}). İnternet bağlantını kontrol et.</p><div class="actions"><button>Kapat</button></div></form>`;
    return;
  }
  const prof = state.profile || {};
  const myProg = [sem.programId, prof.programId].find((id) => id && cat.programs.some((p) => p.id === id));
  const progId = myProg || cat.programs[0].id;
  const ys = sem.yariyil || yariyil(Math.min(Math.max(Number(prof.year) || 1, 1), 4), /bahar/i.test(sem.name) ? 'bahar' : 'guz');
  const faculties = [...new Set(cat.programs.map((p) => p.faculty))];
  const progLabel = (p) => `${p.program}${p.variant ? ` (${p.variant})` : ''}`;
  const TITLES = { donem: '🏫 Bu dönemin dersleri', alttan: '🔁 Alttan / üstten ders ekle', secmeli: '🎯 Seçmeli ders ekle' };
  const HINT = {
    donem: `${ys}. yarıyılın dersleri`,
    alttan: 'Daha önce alıp kaldığın ya da öne aldığın dersleri işaretle. Ders adı ya da koduyla arayabilirsin.',
    secmeli: 'Bölümünün seçmeli dersleri. Bu dönemin seçmelileri en üstte.',
  };
  dialog.innerHTML = `<form method="dialog" id="planForm" class="plan-form">
    <h2>${TITLES[mode]}</h2>
    <p class="small muted" style="margin:0">${HINT[mode]}</p>
    <input name="q" type="search" placeholder="🔎 Ders adı ya da kodu" aria-label="Ders ara">
    <details class="more" ${myProg ? '' : 'open'}><summary class="small">Plan: <b id="planName"></b> <span class="muted">(değiştir)</span></summary>
      <select name="program" style="margin-top:8px;width:100%">${faculties.map((f) => `<optgroup label="${esc(f)}">${cat.programs.filter((p) => p.faculty === f).map((p) => `<option value="${p.id}" ${p.id === progId ? 'selected' : ''}>${esc(progLabel(p))}</option>`).join('')}</optgroup>`).join('')}</select>
    </details>
    <div id="planList" class="plan-list"></div>
    <div class="actions"><span id="planCount" class="small muted" style="margin-right:auto"></span><button type="button" class="ghost" data-close>Vazgeç</button><button type="submit">Seçilenleri ekle</button></div>
  </form>`;
  const form = $('#planForm', dialog);
  const picked = new Map(); // ders kodu -> ders
  const current = () => cat.programs.find((p) => p.id === form.program.value);
  const already = new Set(sem.courses.map((c) => (c.code || '').toUpperCase()));
  const row = (c, i) => {
    const on = picked.has(c.c);
    const have = already.has(c.c.toUpperCase());
    return `<label class="plan-row ${have ? 'have' : ''}" style="--i:${Math.min(i, 12)}">
      <input type="checkbox" data-code="${esc(c.c)}" ${on ? 'checked' : ''} ${have ? 'disabled' : ''}>
      <span class="pr-main"><b>${esc(c.n)}</b><span class="small muted">${esc(c.c)} · ${c.s}. yarıyıl · ${c.t ?? 0}+${c.u ?? 0} · ${c.k != null ? `${fmt(c.k, c.k % 1 ? 1 : 0)} kredi · ` : ''}${c.a} AKTS${c.h ? ` · ${esc(c.h.join(', '))}` : ''}</span></span>
      ${have ? '<span class="chip">Ekli</span>' : c.e ? '<span class="chip">Seçmeli</span>' : ''}
    </label>`;
  };
  const group = (title, list, start) => (list.length ? `<h3 class="small">${title}</h3>${list.map((c, i) => row(c, start + i)).join('')}` : '');
  const draw = () => {
    const p = current();
    $('#planName', form).textContent = progLabel(p);
    const q = form.q.value.trim().toLocaleLowerCase('tr-TR');
    const match = (c) => !q || c.n.toLocaleLowerCase('tr-TR').includes(q) || c.c.toLocaleLowerCase('tr-TR').includes(q);
    let html = '';
    if (mode === 'donem') {
      const list = p.courses.filter((c) => c.s === ys && match(c));
      html = group('Zorunlu dersler', list.filter((c) => !c.e), 0) + group('Seçmeli dersler', list.filter((c) => c.e), 50);
    } else if (mode === 'secmeli') {
      const el = p.courses.filter((c) => c.e && match(c));
      const slots = p.electiveSlots?.[String(ys)];
      html = (slots ? `<p class="notice info">${ys}. yarıyılda planda <b>${slots}</b> seçmeli ders yeri var.</p>` : '')
        + group(`${ys}. yarıyılın seçmelileri`, el.filter((c) => c.s === ys), 0)
        + group('Diğer seçmeliler', el.filter((c) => c.s !== ys), 30);
      if (!el.length) html = '<p class="muted small">Bu planda seçmeli ders listesi yok. Seçmelini “Elle ders” ile ekleyebilirsin.</p>';
    } else {
      const sems = [...new Set(p.courses.map((c) => c.s))].sort((x, y) => x - y);
      let k = 0;
      html = sems.map((n) => { const l = p.courses.filter((c) => c.s === n && match(c)); const h = group(`${n}. yarıyıl${n === ys ? ' (bu dönem)' : n < ys ? ' · alttan' : ' · üstten'}`, l, k); k += l.length; return h; }).join('');
    }
    $('#planList', form).innerHTML = html || '<p class="muted small">Aramana uyan ders bulunamadı. Listede yoksa “Elle ders” ile ekleyebilirsin.</p>';
    updateCount();
  };
  const updateCount = () => {
    const sum = [...picked.values()].reduce((a, c) => a + (Number(c.a) || 0), 0);
    $('#planCount', form).textContent = picked.size ? `${picked.size} ders · ${sum} AKTS seçildi` : 'Eklemek istediklerini işaretle';
  };
  form.addEventListener('change', (e) => {
    if (e.target.dataset.code) {
      const c = current().courses.find((x) => x.c === e.target.dataset.code);
      if (e.target.checked) picked.set(c.c, c); else picked.delete(c.c);
      updateCount();
    } else if (e.target.name === 'program') { picked.clear(); draw(); }
  });
  form.addEventListener('input', (e) => { if (e.target.name === 'q') draw(); });
  form.addEventListener('click', (e) => { if (e.target.matches('[data-close]')) dialog.close(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = current();
    const added = [...picked.values()].filter((c) => !already.has(c.c.toUpperCase()));
    const extra = mode === 'alttan' ? 'alttan' : mode === 'secmeli' ? 'secmeli' : '';
    added.forEach((c) => sem.courses.push(fromCatalog(c, p, extra || (c.e ? 'secmeli' : (c.s !== ys ? 'alttan' : '')))));
    dialog.close();
    persist(added.length ? `${added.length} ders eklendi 🎉` : 'Ders seçilmedi');
    route();
  });
  draw();
}

/* ---------------- Bölüm → sınıf → dönem seçimi ---------------- */
// Adımlar: 0 Sen (isteğe bağlı) · 1 Fakülte · 2 Bölüm · 3 Sınıf · 4 Dönem
const wiz = { step: null, fac: null, key: null, programId: null, sinif: null };
const isFresh = () => !allCourses().length && !state.profile?.department;
const TERM_NAMES = { guz: 'Güz', bahar: 'Bahar' };
const termKey = (donem) => `${ACADEMIC_YEAR} ${TERM_NAMES[donem]}`;

/** Aynı akademik döneme birden fazla kayıt (ör. hem 2. hem 3. sınıf) düşmüşse onları bulur. */
function duplicateTerms() {
  const by = {};
  state.semesters.forEach((x) => { if (x.term) (by[x.term] ||= []).push(x); });
  return Object.entries(by).filter(([, l]) => l.length > 1);
}
function dupNotice() {
  const d = duplicateTerms();
  if (!d.length) return '';
  return d.map(([t, l]) => `<div class="notice warn reveal"><b>${esc(t)}</b> için ${l.length} ayrı kayıt var (${l.map((x) => esc(x.name)).join(', ')}). Bir dönemde tek sınıf olabilir.
    <div class="row" style="margin-top:8px">${l.map((x) => `<button class="ghost" data-action="keep-sem" data-id="${x.id}">“${esc(x.name)}” kalsın</button>`).join('')}</div></div>`).join('');
}

function fromCatalog(c, p, extra = '') {
  return {
    id: uid(), code: c.c, name: c.n, instructor: (c.h || []).join(', '), email: '', room: '',
    theory: c.t || 0, practice: c.u || 0, credit: c.k ?? null, ects: c.a || 0,
    kind: !c.t && c.u ? 'practice' : 'theory', elective: !!c.e, color: '', notes: '', slots: [],
    absences: [], midterm: null, midterm2: null, final: null, makeup: null, letter: '', source: p.id, extra,
  };
}

function renderSetup() {
  const fresh = isFresh();
  if (wiz.step == null) wiz.step = fresh ? 0 : 1;
  if (wiz.step === 1) { wiz.fac = null; wiz.key = null; wiz.programId = null; }
  const head = fresh && wiz.step <= 1
    ? `<header class="welcome reveal"><img src="icons/icon.svg" alt="" width="64" height="64"><div><div class="kicker">KTÜN öğrencileri için</div><h1>Hoş geldin! 👋</h1><p>Dört kısa adım: bölüm, sınıf ve dönemini seç; o dönemin dersleri KTÜN öğretim planından hazır gelsin. Her şeyi sonra değiştirebilirsin.</p></div></header>`
    : pageHead('Seçimlerin', 'Bölüm, sınıf ve dönem', 'İstediğin adıma dokunup geri dönebilirsin');
  if (!catalog) {
    loadCatalog().then(() => { if (location.hash.slice(1) === 'kurulum' || !location.hash || isFresh()) route(); })
      .catch((err) => { view.innerHTML = `${head}<div class="card"><p>Bölüm listesi yüklenemedi (${esc(err.message)}). İnternet bağlantını kontrol et.</p></div>`; });
    return `${head}<div class="card"><p class="muted">KTÜN bölümleri yükleniyor…</p></div>`;
  }
  const groups = departmentCards(catalog);
  const cards = groups.flatMap((g) => g.cards);
  const card = cards.find((c) => c.key === wiz.key);
  const group = groups.find((g) => g.faculty === wiz.fac);
  if ((wiz.step >= 2 && !group) || (wiz.step >= 3 && !card) || (wiz.step >= 4 && !wiz.sinif)) wiz.step = 1;
  const prog = catalog.programs.find((p) => p.id === wiz.programId) || null;
  const prof = state.profile || {};

  const names = ['Sen', 'Fakülte', 'Bölüm', 'Sınıf', 'Dönem'];
  const steps = `<ol class="steps reveal">${names.map((n, i) => {
    const cls = i < wiz.step ? 'done' : i === wiz.step ? 'on' : '';
    const go = i < wiz.step || i === 0 ? `data-action="wiz-go" data-step="${i}" role="button" tabindex="0"` : '';
    return `<li class="${cls}" ${go}>${n}${i === 0 ? ' <small>isteğe bağlı</small>' : ''}</li>`;
  }).join('')}</ol>`;
  // Seçilenler: her biri dokununca o adıma döner.
  const pick = (step, label) => `<button class="chip pickchip" data-action="wiz-go" data-step="${step}" title="Değiştir">${label} <span aria-hidden="true">✏️</span></button>`;
  const crumbs = [
    wiz.step > 1 && group && pick(1, `${group.icon} ${esc(group.short)}`),
    wiz.step > 2 && card && pick(2, `${card.icon} ${esc(card.name)}${prog?.variant ? ` · ${esc(prog.variant)}` : ''}`),
    wiz.step > 3 && wiz.sinif && pick(3, `${wiz.sinif}. sınıf`),
  ].filter(Boolean);
  const chosen = crumbs.length ? `<div class="crumbs reveal"><span class="small muted">Seçtiklerin:</span>${crumbs.join('')}</div>` : '';
  const back = wiz.step > 0 ? `<button class="ghost back" data-action="wiz-go" data-step="${wiz.step - 1}">← Bir önceki adım</button>` : '';
  const deptBtn = (c, i) => {
    const count = c.programs.reduce((a, p) => Math.max(a, p.courses.length), 0);
    const sub = c.missing ? 'KTÜN sitesinde ders listesi yok: dersleri sen eklersin' : c.programs.length > 1 ? `${c.programs.length} öğretim planı` : `${count} ders`;
    return `<button class="dept ${c.missing ? 'missing' : ''} ${c.key === wiz.key ? 'sel' : ''}" style="--i:${i};--pb:${c.pastel.bg};--pi:${c.pastel.ink}" data-action="wiz-dept" data-key="${esc(c.key)}" data-name="${esc(c.name.toLocaleLowerCase('tr-TR'))}">
      <span class="emo" aria-hidden="true">${c.icon}</span><b>${esc(c.name)}</b><small>${sub}</small></button>`;
  };
  let body;
  if (wiz.step === 0) {
    body = `<form id="meForm" class="card me-card reveal">
      <h2 class="q" style="margin-top:0">Seni nasıl çağıralım?</h2>
      <p class="notice info" style="margin-top:0">Bu bilgilerin <b>hiçbiri zorunlu değil</b>. İstersen boş bırakıp “Atla”ya bas. Yalnızca bu cihazda saklanır.</p>
      <div class="form-grid">
        <label class="field"><span>Ad soyad ${OPT}</span><input name="name" value="${esc(prof.name || '')}" autocomplete="name" placeholder="ör. Ayşe Yılmaz"></label>
        <label class="field"><span>Öğrenci numarası ${OPT}</span><input name="number" value="${esc(prof.number || '')}" inputmode="numeric" placeholder="ör. 231234567"></label>
      </div>
      <div class="row" style="margin-top:14px"><button type="submit">Devam →</button><button type="button" class="ghost" data-action="wiz-go" data-step="1">Atla</button></div>
    </form>`;
  } else if (wiz.step === 1) {
    body = `<h2 class="q">Hangi fakültedesin?</h2>
      <div class="big-choices" id="facGrid">${groups.map((g, i) => { const p = PASTELS[g.p]; return `<button class="choice" style="--i:${i};--pb:${p.bg};--pi:${p.ink}" data-action="wiz-fac" data-fac="${esc(g.faculty)}"><span class="emo">${g.icon}</span><b>${esc(g.short)}</b><small>${g.cards.length} bölüm / program</small></button>`; }).join('')}</div>
      <input class="setup-search" id="deptSearch" type="search" placeholder="🔎 ya da bölümünü yazarak ara" aria-label="Bölüm ara" style="margin-top:18px">
      <div class="dept-grid" id="searchResults" hidden>${cards.map((c, i) => deptBtn(c, i)).join('')}</div>`;
  } else if (wiz.step === 2) {
    body = `<h2 class="q">Bölümün hangisi?</h2><div class="dept-grid">${group.cards.map(deptBtn).join('')}</div>
      ${card && card.faculty === group.faculty && card.programs.length > 1 ? `<div class="variant-box reveal" style="margin-top:14px"><b>${card.icon} ${esc(card.name)}</b> · Hangi öğretim planına tabisin?
        <div class="row" style="margin-top:10px">${card.programs.map((p) => `<button data-action="wiz-prog" data-id="${p.id}">${esc(p.variant || p.program)}</button>`).join('')}</div></div>` : ''}`;
  } else if (wiz.step === 3) {
    const n = prog ? classCount(prog) : (/Meslek/i.test(card.faculty) ? 2 : 4);
    body = `<h2 class="q">Kaçıncı sınıftasın?</h2><div class="big-choices">${Array.from({ length: n }, (_, k) => {
      const p = PASTELS[k % PASTELS.length];
      return `<button class="choice short ${wiz.sinif === k + 1 ? 'sel' : ''}" style="--i:${k};--pb:${p.bg};--pi:${p.ink}" data-action="wiz-class" data-n="${k + 1}"><span class="n">${k + 1}.</span><b>sınıf</b></button>`;
    }).join('')}</div>`;
  } else {
    const term = (donem, i) => {
      const ys = yariyil(wiz.sinif, donem);
      const req = prog ? prog.courses.filter((c) => c.s === ys && !c.e) : [];
      const t = ACADEMIC_EVENTS.find((x) => x.kind === 'term' && x.term === TERM_NAMES[donem]);
      const look = donem === 'bahar' ? { e: '🌸', bg: 'var(--rose)', ink: 'var(--rose-ink)' } : { e: '🍂', bg: 'var(--peach)', ink: 'var(--peach-ink)' };
      const ex = state.semesters.find((x) => x.term === termKey(donem) && x.courses.length);
      const note = ex ? `<small class="swap">Şu an: ${esc(ex.name.split('·')[1]?.trim() || ex.name)} · seçersen onun yerine geçer</small>` : '';
      return `<button class="choice" style="--i:${i};--pb:${look.bg};--pi:${look.ink}" data-action="wiz-term" data-donem="${donem}">
        <span class="emo">${look.e}</span><b>${termKey(donem)}</b><small>${t ? rangeText(t) : ''}</small><small>${prog ? `${req.length} zorunlu ders hazır gelecek` : 'Dersleri sonra kendin ekleyeceksin'}</small>${note}</button>`;
    };
    body = `<h2 class="q">Hangi dönem?</h2><div class="big-choices">${term('guz', 0)}${term('bahar', 1)}</div>
      <p class="small muted">Her dönem için tek bir sınıf seçilebilir. Alttan ya da üstten aldığın dersleri sonraki ekranda “Ders ekle”den eklersin.</p>`;
  }
  return `<div class="setup">${head}${steps}${chosen}<div class="wiz-body" key="${wiz.step}">${body}</div><div class="row" style="margin-top:18px">${back}${fresh ? '<button class="ghost" data-action="sample" style="margin-left:auto">Sadece göz at (örnek verilerle)</button>' : ''}</div></div>`;
}

async function applySetup(donem) {
  const prog = catalog.programs.find((p) => p.id === wiz.programId) || null;
  const card = departmentCards(catalog).flatMap((g) => g.cards).find((c) => c.key === wiz.key);
  const sinif = Number(wiz.sinif);
  const ys = yariyil(sinif, donem);
  const term = termKey(donem);
  const name = `${term} · ${sinif}. sınıf`;
  const plan = prog ? prog.courses.filter((c) => c.s === ys && !c.e) : [];
  let sem = state.semesters.find((x) => x.term === term);
  if (sem && sem.courses.length && (sem.programId !== (prog?.id || '') || sem.yariyil !== ys)) {
    const codes = new Set(plan.map((c) => c.c.toUpperCase()));
    const drop = sem.courses.filter((c) => !c.extra && !codes.has((c.code || '').toUpperCase()));
    const ok = await ask(`${term} için şu an “${sem.name}” kayıtlı. Bir dönemde tek sınıf olabilir; bunun yerine ${card?.name || ''} ${sinif}. sınıf gelsin mi?${drop.length ? ` Eski plandaki ${drop.length} ders kaldırılacak.` : ''} Alttan/seçmeli/elle eklediğin dersler ve aynı kodlu derslerin notları korunur.`, undefined, 'Evet, değiştir');
    if (!ok) return;
    sem.courses = sem.courses.filter((c) => !drop.includes(c));
  }
  if (!sem) {
    const blank = state.semesters.length === 1 && !state.semesters[0].courses.length ? state.semesters[0] : null;
    sem = blank || { id: uid(), courses: [] };
    if (!blank) state.semesters.push(sem);
  }
  sem.name = name;
  sem.term = term;
  const t = ACADEMIC_EVENTS.find((x) => x.kind === 'term' && x.term === TERM_NAMES[donem]);
  sem.startDate = t?.start || sem.startDate || '';
  sem.programId = prog?.id || '';
  sem.yariyil = ys;
  let added = 0;
  const have = new Set(sem.courses.map((c) => (c.code || '').toUpperCase()));
  plan.filter((c) => !have.has(c.c.toUpperCase())).forEach((c) => { sem.courses.push(fromCatalog(c, prog)); added += 1; });
  state.activeSemester = sem.id;
  state.profile = { ...state.profile, programId: prog?.id || '', department: card?.name || '', faculty: card?.faculty || '', year: String(sinif) };
  persist(prog ? `${added} ders hazır · şimdi kontrol et ve notlarını gir ✍️` : 'Dönem hazır · derslerini ekle');
  wiz.step = null;
  location.hash = '#notlar';
}

/* ---------------- Notlarım ---------------- */
function rangesStrip() {
  const scale = getScale(state.settings.scale);
  return `<div class="ranges">${letterRanges(state.settings.scale).map((r, i) => {
    const cls = scale.failing.includes(r.letter) ? 'f' : scale.conditional.includes(r.letter) ? 'c' : 'p';
    return `<div class="rg ${cls}" style="--i:${i}" title="${r.letter}: ${r.min}–${r.max} puan, katsayı ${fmt(r.coef)}"><b>${r.letter}</b><small>${r.min}–${r.max}</small></div>`;
  }).join('')}</div>`;
}

function renderGrades() {
  const sum = summarize(state.semesters, state.settings);
  const sem = currentSemester();
  const p = sum.perSemester.find((x) => x.semester.id === sem.id);
  const { scale } = passLetters();
  if (sem.programId && !catalog) loadCatalog().then(() => { if (location.hash === '#notlar') route(); }).catch(() => {});
  const prog = sem.programId && catalog ? catalog.programs.find((x) => x.id === sem.programId) : null;
  const slots = prog?.electiveSlots?.[String(sem.yariyil)] || 0;
  const pickedEl = sem.courses.filter((c) => c.elective).length;
  const w = state.settings.midtermWeight;
  const cond = scale.conditionalYano ? `${scale.conditional.join(' ve ')} şartlı geçer: dönem ortalaman (YANO) ${fmt(scale.conditionalYano)} ve üzeriyse başarılı sayılır.` : `DC şartlı geçer (mezuniyette en çok ${scale.maxConditionalForGraduation} ders).`;
  const sub = [state.profile?.department, prog?.variant].filter(Boolean).map(esc).join(' · ');
  return `${pageHead(esc(sem.name), 'Derslerim ve notlarım', sub || 'Vize ve final notlarını gir', '<a class="btn ghost" href="#kurulum" style="text-decoration:none">✏️ Bölüm / sınıf / dönem</a><button class="accent" data-action="add-menu">+ Ders ekle</button>')}
    ${dupNotice()}
    <p class="notice info reveal">Dersler KTÜN öğretim planından geldi. Ders adı, hoca, kredi, AKTS ya da devam bilgisi farklıysa kartın üstündeki <b>✏️</b> ile düzeltebilirsin.</p>
    <details class="card reveal fold" style="margin-bottom:14px"><summary><b>Harf notu aralıkları ve hesap kuralı</b> <span class="small muted">${esc(scale.label)}</span></summary>
      ${rangesStrip()}
      <p class="small muted" style="margin:10px 0 0">Yarıyıl içi = vizelerin ortalaması. Başarı puanı = yarıyıl içi × %${w} + final × %${100 - w}. Finalden (ya da bütünlemeden) ${state.settings.finalMin} altı FF. ${cond}</p>
    </details>
    <div class="kpis">
      <div class="kpi" style="--i:0;--pb:var(--sky);--pi:var(--sky-ink)"><div class="lbl">Dönem ortalaması (YANO)</div><div class="num" id="kYano">${fmt(p.yano.avg)}</div></div>
      <div class="kpi" style="--i:1;--pb:var(--lav);--pi:var(--lav-ink)"><div class="lbl">Genel ortalama (GANO)</div><div class="num" id="kGano">${fmt(sum.gano.avg)}</div></div>
      <div class="kpi" style="--i:2;--pb:var(--mint);--pi:var(--mint-ink)"><div class="lbl">Notu tamamlanan</div><div class="num" id="kDone">${p.rows.filter((r) => r.result).length} / ${p.rows.length}</div></div>
    </div>
    ${prog?.hoursMissing ? '<p class="notice">Bu bölümün KTÜN ders listesinde kredi ve haftalık saat yok; dersler AKTS ve hocasıyla geldi. Devamsızlık takibi için haftalık saati <a href="#dersler">Ders bilgileri</a>nden girebilirsin.</p>' : ''}
    ${p.rows.length ? `<div class="gcards">${p.rows.map((r, i) => gradeCard(r.course, i)).join('')}</div>`
    : `<div class="card empty reveal"><span class="big">📝</span><p>Bu dönemde ders yok.</p><a class="btn" href="#kurulum" style="text-decoration:none">🏫 Bölüm ve dönem seç</a></div>`}
    ${addBox(slots, pickedEl)}`;
}

const EXTRA_TEXT = { alttan: 'Alttan', secmeli: 'Seçmeli', elle: 'Elle eklendi' };

/** Notlar sayfasının altındaki "Ders ekle" alanı. */
function addBox(slots = 0, pickedEl = 0) {
  const el = slots ? `<span class="small">Bu dönem planda <b>${slots}</b> seçmeli ders var · eklediğin: <b>${pickedEl}</b></span>` : '';
  const b = (mode, e, t, d, c, i) => `<button class="choice" data-action="add-${mode}" style="--i:${i};--pb:var(--${c});--pi:var(--${c}-ink)"><span class="emo">${e}</span><b>${t}</b><small>${d}</small></button>`;
  return `<section class="card addbox reveal" id="dersEkle" style="margin-top:16px">
    <div class="card-h"><h2>➕ Ders ekle</h2>${el}</div>
    <div class="big-choices">
      ${b('alttan', '🔁', 'Alttan / üstten ders', 'Planın başka döneminden ara, seç', 'sky', 0)}
      ${b('secmeli', '🎯', 'Seçmeli ders', 'Bölümünün seçmeli derslerinden seç', 'lav', 1)}
      ${b('elle', '✍️', 'Elle ders', 'Listede yoksa adını, kredisini kendin yaz', 'mint', 2)}
    </div></section>`;
}

function gradeCard(c, i = 0) {
  const letters = lettersOf(state.settings.scale);
  const inp = (f, label, opt) => `<label class="${opt ? 'opt' : ''}">${label}<input inputmode="decimal" data-field="${f}" value="${esc(c[f] ?? '')}" placeholder="—" aria-label="${esc(c.name)} ${label}"></label>`;
  const a = attendance(c, state.settings);
  const meta = [(c.theory || c.practice) ? `${c.theory || 0}+${c.practice || 0} saat` : '', c.credit != null ? `${fmt(c.credit, c.credit % 1 ? 1 : 0)} kredi` : '', `${esc(c.ects)} AKTS`, esc(c.instructor)].filter(Boolean).join(' · ');
  return `<article class="card gcard reveal" style="--i:${i};${pastelVars(c)}" data-id="${c.id}">
    <div class="gh"><div><span class="code">${esc(c.code || 'DERS')}</span>${c.extra && EXTRA_TEXT[c.extra] ? ` <span class="chip tiny">${EXTRA_TEXT[c.extra]}</span>` : c.elective ? ' <span class="chip tiny">Seçmeli</span>' : ''}<h3>${esc(c.name)}</h3><div class="meta">${meta}</div></div>
      <div class="gtools"><button class="icon" data-action="edit-course" data-id="${c.id}" title="Dersi düzenle" aria-label="${esc(c.name)} dersini düzenle">✏️</button><button class="icon" data-action="delete-course" data-id="${c.id}" title="Dersi kaldır" aria-label="${esc(c.name)} dersini kaldır">🗑️</button></div></div>
    <div class="ginputs">${inp('midterm', 'Vize 1')}${inp('midterm2', 'Vize 2')}${inp('final', 'Final')}${inp('makeup', 'Büt', true)}</div>
    <div class="ginfo">${gradeInfo(c)}</div>
    <div class="gfoot"><span>📅 ${a.total ? `${a.used} / ${a.limit} saat devamsızlık` : 'Devamsızlık: saat yok'}</span>
      <label>Harf (elle) <select data-field="letter"><option value="">Otomatik</option>${letters.map((l) => `<option ${c.letter === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  </article>`;
}

function gradeInfo(c) {
  const s = state.settings;
  const r = courseResult(c, s);
  const mid = midtermAverage(c);
  const { goal, cond, scale } = passLetters();
  if (r) {
    const st = courseStatus(c);
    let extra = '';
    if (st === 'failed' && !isNum(c.makeup) && mid != null && !c.letter && !c.attendanceFail) {
      const need = passNeed(mid);
      extra = `<p class="need-line" style="margin:10px 0 0">${need > 100 ? 'Bütünlemede 100 alsan da ' + goal + ' için yetmiyor.' : `Bütünlemede geçmek için (${goal}) en az <b>${need}</b> almalısın.`}</p>`;
    }
    return `<div class="res"><span class="letter st-${st}">${esc(r.letter)}</span><div><div class="score">${r.score != null ? fmt(r.score) : '—'}</div><div class="small muted">${esc(STATUS_TEXT[st])}${r.reason ? ` · ${esc(r.reason)}` : ''}${mid != null ? ` · yarıyıl içi ${fmt(mid)}` : ''}</div></div></div>${extra}`;
  }
  if (mid == null) return '<p class="small muted" style="margin:0">Vize notunu gir; finalden kaç alman gerektiğini ve hangi notla geçeceğini hemen gösterelim.</p>';
  const needs = requiredFinal(mid, s);
  const g = needs.find((x) => x.letter === goal);
  const cn = cond && needs.find((x) => x.letter === cond);
  const line = g.need > 100
    ? `Yarıyıl içi ortalaman <b>${fmt(mid)}</b>. Finalden 100 alsan da ${goal} için yetmiyor.`
    : `Yarıyıl içi ortalaman <b>${fmt(mid)}</b> · Geçmek için (${goal}) finalden en az <b>${g.need}</b> almalısın.`;
  const condLine = cn && cn.need <= 100 && cn.need < g.need ? `<p class="small" style="margin:-4px 0 8px">Şartlı geçme (${cond}${scale.conditionalYano ? `, YANO ≥ ${fmt(scale.conditionalYano)}` : ''}): finalden en az <b>${cn.need}</b>.</p>` : '';
  const chips = needs.map((x, i) => `<span class="nc ${x.need > 100 ? 'no' : ''} ${x.letter === goal ? 'goal' : ''} ${x.letter === cond ? 'cond' : ''}" style="--i:${i}" title="${x.letter} için finalden en az ${x.need}"><small>${x.letter}</small><b>${x.need > 100 ? '✕' : x.need}</b></span>`).join('');
  return `<p class="need-line">${line}</p>${condLine}<div class="need-chips">${chips}</div><div class="small muted" style="margin-top:6px">Kutucuklar: o harf notu için finalden almanız gereken en düşük puan.</div>`;
}

function refreshGradeCard(card, c) {
  $('.ginfo', card).innerHTML = gradeInfo(c);
  const sum = summarize(state.semesters, state.settings);
  const p = sum.perSemester.find((x) => x.semester.id === currentSemester().id);
  if ($('#kYano')) $('#kYano').textContent = fmt(p.yano.avg);
  if ($('#kGano')) $('#kGano').textContent = fmt(sum.gano.avg);
  if ($('#kDone')) $('#kDone').textContent = `${p.rows.filter((r) => r.result).length} / ${p.rows.length}`;
}

view.addEventListener('input', (e) => {
  const inp = e.target;
  const card = inp.closest('.gcard');
  if (!card || inp.tagName !== 'INPUT' || !inp.dataset.field) return;
  const c = allCourses().find((x) => x.id === card.dataset.id);
  const v = num(inp.value);
  if (v != null && (Number.isNaN(v) || v < 0 || v > 100)) { inp.classList.add('bad'); return; }
  inp.classList.remove('bad');
  c[inp.dataset.field] = v;
  save(state);
  refreshGradeCard(card, c);
});

view.addEventListener('change', (e) => {
  const field = e.target.dataset.field;
  const card = e.target.closest('.gcard');
  if (!field || !card) return;
  const c = allCourses().find((x) => x.id === card.dataset.id);
  if (field === 'letter') c.letter = e.target.value;
  else if (e.target.classList.contains('bad')) { toast('Puan 0 ile 100 arasında olmalı'); e.target.value = c[field] ?? ''; e.target.classList.remove('bad'); return; }
  persist(field === 'letter' ? 'Harf notu kaydedildi' : 'Not kaydedildi');
  refreshGradeCard(card, c);
});

view.addEventListener('input', (e) => {
  if (e.target.id !== 'deptSearch') return;
  const q = e.target.value.trim().toLocaleLowerCase('tr-TR');
  $('#facGrid').hidden = !!q;
  $('#searchResults').hidden = !q;
  view.querySelectorAll('#searchResults .dept').forEach((b) => { b.hidden = !b.dataset.name.includes(q); });
});

/* ---------------- Devamsızlık ---------------- */
function renderAttendance() {
  const sem = currentSemester();
  const nowWeek = weekOf(localIso(), sem.startDate);
  const cards = sem.courses.map((c, i) => {
    const a = attendance(c, state.settings);
    const pct = a.total ? Math.min(100, (a.used / a.total) * 100) : 0;
    const limitPos = a.total ? (a.limit / a.total) * 100 : 0;
    const weeksAbsent = new Map();
    (c.absences || []).forEach((x) => {
      const w = weekOf(x.date, sem.startDate);
      if (w) weeksAbsent.set(w, (weeksAbsent.get(w) || 0) + Number(x.hours));
    });
    let k = 0;
    const weeks = Array.from({ length: state.settings.weeks }, (_, j) => {
      const w = j + 1;
      const h = weeksAbsent.get(w);
      return `<div class="week ${h ? 'absent' : ''} ${w === nowWeek ? 'now' : ''}" style="--i:${h ? k++ : 0}" title="${w}. hafta${h ? `: ${h} saat devamsız` : ''}" data-action="quick-absence" data-id="${c.id}" data-week="${w}">${h || w}</div>`;
    }).join('');
    const list = [...(c.absences || [])].sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    return `<article class="card att-card ${a.level} reveal" style="--i:${i}">
      <div class="row spread">
        <div><span class="code small muted">${esc(c.code)}</span><br><b>${esc(c.name)}</b></div>
        <span class="pill lvl-${a.level}">${LEVEL_TEXT[a.level]}</span>
      </div>
      <div class="bar" role="meter" aria-valuemin="0" aria-valuemax="${a.total}" aria-valuenow="${a.used}" aria-label="Devamsızlık">
        <div class="fill" data-width="${pct}%"></div>
        ${a.total ? `<div class="limit" style="left:${limitPos}%"></div>` : ''}
      </div>
      <div class="row spread small">
        <span><b data-count="${a.used}" data-dec="0">0</b> / ${a.limit} saat kullanıldı (%${a.limitPct} sınır)</span>
        <span class="muted">Kalan: <b>${Math.max(0, a.left)}</b> saat</span>
      </div>
      <div class="weeks" aria-label="Haftalık devamsızlık çizelgesi">${weeks}</div>
      <div class="row spread" style="margin-top:10px">
        <span class="small muted">${list.length} kayıt</span>
        <button class="ghost" data-action="add-absence" data-id="${c.id}">+ Devamsızlık ekle</button>
      </div>
      ${list.length ? `<ul class="abs-list">${list.map((x) => `<li><span>${x.date ? new Date(x.date).toLocaleDateString('tr-TR') : '—'} · ${esc(x.hours)} saat ${x.note ? `· <span class="muted">${esc(x.note)}</span>` : ''}</span><button class="icon" data-action="delete-absence" data-id="${c.id}" data-abs="${x.id}">Sil</button></li>`).join('')}</ul>` : ''}
    </article>`;
  }).join('');
  return `${pageHead(esc(sem.name), 'Devamsızlık', 'Ders ders kullandığın ve kalan devamsızlık hakkın')}
      <div class="row small" style="margin-bottom:10px"><label class="row">Dönem başlangıcı <input type="date" id="semStart" value="${esc(sem.startDate || '')}"></label><button class="ghost" data-action="start-from-calendar" title="KTÜN akademik takviminden">KTÜN takviminden al</button></div>
    <p class="small muted">Teorik derslerde %${state.settings.theoryLimit}, uygulamalı derslerde %${state.settings.practiceLimit} devamsızlık sınırı (${state.settings.weeks} hafta). Çizelgede bir haftaya dokunarak o hafta için hızlı kayıt ekleyebilirsin.</p>
    ${sem.courses.length ? `<div class="grid cols-2">${cards}</div>` : `<div class="card empty"><span class="big">📅</span><p>Önce <a href="#dersler">ders ekle</a>.</p></div>`}`;
}

function openAbsenceDialog(course, presetDate) {
  const sem = currentSemester();
  const weekly = (course.theory || 0) + (course.practice || 0);
  dialog.innerHTML = `<form method="dialog" id="absForm">
    <h2>Devamsızlık ekle · ${esc(course.name)}</h2>
    <div class="form-grid">
      <label class="field">Tarih<input type="date" name="date" required value="${esc(presetDate || localIso())}"></label>
      <label class="field">Saat<input type="number" name="hours" min="1" max="${Math.max(weekly, 1) * 2}" required value="${weekly || 1}"></label>
      <label class="field wide">Açıklama<input name="note" placeholder="ör. rapor, hastalık"></label>
    </div>
    ${!sem.startDate ? '<p class="small muted">İpucu: Devamsızlık sayfasında dönem başlangıç tarihini girersen haftalık çizelge dolar.</p>' : ''}
    <div class="actions"><button type="button" class="ghost" data-close>Vazgeç</button><button type="submit">Ekle</button></div>
  </form>`;
  const form = $('#absForm', dialog);
  form.addEventListener('click', (e) => { if (e.target.matches('[data-close]')) dialog.close(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    course.absences = course.absences || [];
    course.absences.push({ id: uid(), date: fd.get('date'), hours: num(fd.get('hours')) || 0, note: fd.get('note').trim() });
    dialog.close();
    const a = attendance(course, state.settings);
    persist(a.level === 'over' ? '⚠️ Devamsızlık sınırını aştın!' : `Kaydedildi · ${Math.max(0, a.left)} saat hakkın kaldı`);
    route();
  });
  dialog.showModal();
}

/* ---------------- Haftalık ders programı bölmesi ---------------- */
const SLOT_H = 52;
function renderSchedule() {
  const sem = currentSemester();
  const lessons = [];
  sem.courses.forEach((c) => (c.slots || []).forEach((s, k) => lessons.push({ c, s, k })));
  const START = Math.min(8, ...lessons.map((l) => Math.floor(toMin(l.s.start) / 60)));
  const END = Math.max(18, ...lessons.map((l) => Math.ceil(toMin(l.s.end) / 60)));
  const ti = todayIndex();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const cols = DAYS.map((d, di) => {
    const items = lessons.filter((l) => Number(l.s.day) === di)
      .sort((a, b) => toMin(a.s.start) - toMin(b.s.start))
      .map((l, i) => {
        const top = ((toMin(l.s.start) - START * 60) / 60) * SLOT_H;
        const h = Math.max(26, ((toMin(l.s.end) - toMin(l.s.start)) / 60) * SLOT_H - 3);
        return `<div class="lesson" style="top:${top}px;height:${h}px;${pastelVars(l.c)};--i:${i + di * 2}" data-action="edit-slot" data-id="${l.c.id}" data-k="${l.k}" title="${esc(l.c.name)} · ${esc(l.s.start)}–${esc(l.s.end)}">
          <b>${esc(l.c.code || l.c.name)}</b><span class="lt">${esc(l.s.start)}–${esc(l.s.end)}</span>${h > 60 ? `<br>${esc(l.c.name)}` : ''}${l.s.room || l.c.room ? `<br>📍 ${esc(l.s.room || l.c.room)}` : ''}</div>`;
      }).join('');
    const lines = Array.from({ length: END - START }, () => '<div class="slot-line"></div>').join('');
    const nowLine = di === ti && nowMin >= START * 60 && nowMin <= END * 60 ? `<div class="now-line" style="top:${((nowMin - START * 60) / 60) * SLOT_H}px"></div>` : '';
    return `<div class="col ${di === ti ? 'today' : ''}" data-day="${di}" data-start="${START}" title="Boş bir saate dokunarak ders ekle">${lines}${items}${nowLine}</div>`;
  }).join('');
  const hours = Array.from({ length: END - START }, (_, i) => `<div class="hour">${String(START + i).padStart(2, '0')}:00</div>`).join('');
  const weekly = lessons.reduce((a, l) => a + (toMin(l.s.end) - toMin(l.s.start)), 0) / 60;
  const perDay = DAYS.map((_, di) => lessons.filter((l) => Number(l.s.day) === di).reduce((a, l) => a + (toMin(l.s.end) - toMin(l.s.start)), 0));
  const busiest = Math.max(...perDay) > 0 ? DAYS[perDay.indexOf(Math.max(...perDay))] : null;
  const free = DAYS.filter((_, di) => !perDay[di]);
  const unslotted = sem.courses.filter((c) => !(c.slots || []).length);
  return `${pageHead(esc(sem.name), 'Haftalık ders programı', 'Boş bir saate dokun ya da derse tıkla; saatleri kendin düzenle', '<button data-action="add-slot">+ Ders saati ekle</button>')}
    <div class="sched-stats reveal">
      <span class="chip">⏱️ Haftada yaklaşık ${Math.round(weekly)} saat ders</span>
      <span class="chip">📚 ${lessons.length} oturum</span>
      ${busiest ? `<span class="chip">🔥 En yoğun gün: ${busiest}</span>` : ''}
      ${lessons.length && free.length ? `<span class="chip">🌿 Boş gün: ${free.join(', ')}</span>` : ''}
    </div>
    <section class="card reveal sched-wrap" aria-label="Haftalık ders programı">
      <div class="schedule">
        <div></div>${DAYS.map((d, di) => `<div class="day-h ${di === ti ? 'today' : ''}">${d}</div>`).join('')}
        <div>${hours}</div>${cols}
      </div>
    </section>
    ${unslotted.length ? `<div class="card reveal" style="margin-top:14px"><div class="card-h"><h2>Saati girilmemiş dersler</h2><span class="small muted">Dokun, gün ve saatini seç</span></div>
      <div class="unslotted">${unslotted.map((c) => `<button style="${pastelVars(c)}" data-action="add-slot" data-id="${c.id}">+ ${esc(c.name)}</button>`).join('')}</div></div>` : ''}`;
}

const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function openSlotDialog({ courseId, day = 0, start, k } = {}) {
  const sem = currentSemester();
  if (!sem.courses.length) { toast('Önce ders ekle'); return; }
  const course = sem.courses.find((c) => c.id === courseId) || sem.courses[0];
  const editing = k != null ? course.slots[k] : null;
  const st = editing?.start || start || '08:30';
  const dur = Math.min(4, Math.max(1, (course.theory || 0) + (course.practice || 0) || 2));
  const en = editing?.end || hhmm(toMin(st) + dur * 60 - 10);
  dialog.innerHTML = `<form method="dialog" id="slotForm">
    <h2>${editing ? 'Ders saatini düzenle' : 'Ders saati ekle'}</h2>
    <div class="form-grid">
      <label class="field wide">Ders<select name="course" ${editing ? 'disabled' : ''}>${sem.courses.map((c) => `<option value="${c.id}" ${c.id === course.id ? 'selected' : ''}>${esc(c.code ? `${c.code} · ` : '')}${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field">Gün<select name="day">${DAYS.map((d, i) => `<option value="${i}" ${Number(editing?.day ?? day) === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
      <label class="field">Başlangıç<input type="time" name="start" value="${esc(st)}" step="300" required></label>
      <label class="field">Bitiş<input type="time" name="end" value="${esc(en)}" step="300" required></label>
      <label class="field">Derslik ${OPT}<input name="room" value="${esc(editing?.room || '')}" placeholder="ör. D-204"></label>
    </div>
    <div class="actions">${editing ? '<button type="button" class="danger" data-del style="margin-right:auto">Sil</button>' : ''}<button type="button" class="ghost" data-close>Vazgeç</button><button type="submit">Kaydet</button></div>
  </form>`;
  const form = $('#slotForm', dialog);
  form.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) dialog.close();
    if (e.target.matches('[data-del]')) { course.slots.splice(k, 1); dialog.close(); persist('Ders saati silindi'); route(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    if (toMin(fd.get('end')) <= toMin(fd.get('start'))) { toast('Bitiş saati başlangıçtan sonra olmalı'); return; }
    const slot = { day: Number(fd.get('day')), start: fd.get('start'), end: fd.get('end'), room: String(fd.get('room') || '').trim() };
    const target = editing ? course : sem.courses.find((c) => c.id === fd.get('course'));
    target.slots = target.slots || [];
    if (editing) target.slots[k] = slot; else target.slots.push(slot);
    dialog.close();
    persist(editing ? 'Ders saati güncellendi' : 'Programa eklendi 🗓️');
    route();
  });
  dialog.showModal();
}

view.addEventListener('click', (e) => {
  const col = e.target.classList?.contains('col') || e.target.classList?.contains('slot-line') ? e.target.closest('.schedule .col') : null;
  if (!col) return;
  const y = e.clientY - col.getBoundingClientRect().top;
  const h = Number(col.dataset.start) + Math.floor(y / SLOT_H);
  openSlotDialog({ day: Number(col.dataset.day), start: `${String(h).padStart(2, '0')}:30` });
});

/* ---------------- Hesaplayıcı ---------------- */
function renderCalc() {
  const scale = getScale(state.settings.scale);
  const w = state.settings.midtermWeight;
  return `${pageHead('Araçlar', 'Not hesaplayıcı', 'Vize ortalamana göre finalden kaç alman gerektiğini gör')}
    <div class="grid cols-2">
      <div class="card reveal">
        <h2>Finalden kaç almalıyım?</h2>
        <label class="field">Yarıyıl içi (vizelerin ortalaması) puanın<input id="calcMid" type="number" min="0" max="100" inputmode="decimal" placeholder="ör. 55"></label>
        <div id="calcOut" class="need-grid"></div>
        <p class="small muted">Yarıyıl içi %${w}, final %${100 - w}. Final en az ${state.settings.finalMin} olmalı. Hesap yuvarlama payı bırakmaz, yani güvenli taraftadır.</p>
      </div>
      <div class="card reveal" style="--i:1">
        <h2>Harf notu tablosu</h2>
        <p class="small muted">${esc(scale.label)}</p>
        <table class="scale-table"><thead><tr><th>Puan</th><th>Harf</th><th>Katsayı</th></tr></thead><tbody>
          ${scale.table.map((r, i) => `<tr><td>${r[0]}–${i === 0 ? 100 : scale.table[i - 1][0] - 1}</td><td><b>${r[1]}</b></td><td>${fmt(r[2])}</td></tr>`).join('')}
        </tbody></table>
        <p class="small muted">${scale.conditionalYano ? `${scale.conditional.join(', ')} şartlı geçer: YANO ${fmt(scale.conditionalYano)} ve üzeriyse başarılı sayılır.` : `DC şartlı geçer (mezuniyet için en çok ${scale.maxConditionalForGraduation} derste). DD, FD, FF başarısız.`}</p>
      </div>
    </div>`;
}

function updateCalc() {
  const inp = $('#calcMid');
  if (!inp) return;
  const v = num(inp.value);
  const out = $('#calcOut');
  if (v == null || Number.isNaN(v)) { out.innerHTML = ''; return; }
  out.innerHTML = requiredFinal(Math.min(100, Math.max(0, v)), state.settings).map((x, i) => `
    <div class="need ${x.need > 100 ? 'no' : x.need <= state.settings.finalMin ? 'easy' : ''}" style="--i:${i}">
      <span class="small muted">${x.letter}</span><b>${x.need > 100 ? '✕' : x.need}</b></div>`).join('');
}
view.addEventListener('input', (e) => { if (e.target.id === 'calcMid') updateCalc(); });

/* ---------------- Ayarlar ---------------- */
function renderSettings() {
  const s = state.settings;
  const pr = state.profile || {};
  const pf = (name, label, extra = '') => `<label class="field"><span>${label} ${OPT}</span><input name="${name}" value="${esc(pr[name] || '')}" ${extra}></label>`;
  return `${pageHead('Araçlar', 'Ayarlar', 'Profil, değerlendirme kuralları, dönemler ve yedekleme')}
  <form class="card reveal" id="profileForm" style="margin-bottom:14px">
    <h2>Profil ve danışman</h2>
    <p class="notice info" style="margin-top:0">Bu alanların hiçbiri zorunlu değil. İstemiyorsan boş bırak; site yine çalışır.</p>
    <div class="form-grid">
      ${pf('name', 'Ad soyad')}${pf('number', 'Öğrenci no', 'inputmode="numeric"')}${pf('department', 'Bölüm / program')}${pf('year', 'Sınıf', 'inputmode="numeric"')}
      ${pf('advisor', 'Danışman')}${pf('advisorEmail', 'Danışman e-posta', 'type="email"')}${pf('advisorPhone', 'Danışman telefon', 'type="tel"')}${pf('advisorRoom', 'Danışman odası')}
    </div>
    <div class="row" style="margin-top:12px"><button type="submit">Profili kaydet</button></div>
  </form>
  <div class="grid cols-2">
    <form class="card reveal" id="settingsForm">
      <h2>Değerlendirme kuralları</h2>
      <div class="form-grid">
        <label class="field wide">Harf notu tablosu
          <select name="scale">${Object.values(SCALES).map((x) => `<option value="${x.id}" ${s.scale === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        </label>
        <label class="field">Yarıyıl içi ağırlığı (%)<input type="number" name="midtermWeight" min="0" max="100" value="${s.midtermWeight}"></label>
        <label class="field">Final alt sınırı<input type="number" name="finalMin" min="0" max="100" value="${s.finalMin}"></label>
        <label class="field">Teorik devamsızlık sınırı (%)<input type="number" name="theoryLimit" min="0" max="100" value="${s.theoryLimit}"></label>
        <label class="field">Uygulama devamsızlık sınırı (%)<input type="number" name="practiceLimit" min="0" max="100" value="${s.practiceLimit}"></label>
        <label class="field">Dönem hafta sayısı<input type="number" name="weeks" min="1" max="20" value="${s.weeks}"></label>
      </div>
      <div class="row" style="margin-top:12px"><button type="submit">Kaydet</button><button type="button" class="ghost" data-action="reset-settings">Varsayılana dön</button></div>
      <p class="small muted">Varsayılanlar KTÜN Önlisans ve Lisans Eğitim-Öğretim ve Sınav Yönetmeliği'nden alınmıştır (RG 21.04.2019/30752, değişiklik RG 10.07.2026/33306). 2026-2027 öncesinde kayıt olanlar için hangi tablonun geçerli olduğunu bölüm sekreterliğinden teyit edin.</p>
    </form>
    <div class="card reveal" style="--i:1">
      <h2>Dönemler</h2>
      <ul class="abs-list">${state.semesters.map((x) => `<li><span>${esc(x.name)} · ${x.courses.length} ders</span><span class="row"><button class="icon" data-action="rename-semester" data-id="${x.id}">Adlandır</button><button class="icon" data-action="delete-semester" data-id="${x.id}">Sil</button></span></li>`).join('')}</ul>
      <div class="row" style="margin-top:10px"><input id="newSemName" placeholder="ör. 2026-2027 Bahar"><button data-action="add-semester">+ Dönem</button></div>
      <h2 style="margin-top:20px">Yedekleme</h2>
      <p class="small muted">Verilerin bu tarayıcıda saklanır. Başka cihaza taşımak için yedek al ve orada içe aktar.</p>
      <div class="row">
        <button class="ghost" data-action="export">⬇️ Yedeği indir</button>
        <label class="btn ghost" style="cursor:pointer">⬆️ Yedeği yükle<input type="file" id="importFile" accept="application/json" hidden></label>
        <button class="danger" data-action="wipe">Tüm verileri sil</button>
      </div>
    </div>
  </div>`;
}

view.addEventListener('submit', (e) => {
  if (e.target.id === 'meForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.profile = { ...state.profile, name: String(fd.get('name')).trim(), number: String(fd.get('number')).trim() };
    persist(state.profile.name ? `Merhaba ${state.profile.name.split(' ')[0]} 👋` : '');
    wiz.step = 1; route();
    return;
  }
  if (e.target.id === 'profileForm') {
    e.preventDefault();
    state.profile = { ...state.profile, ...Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()])) };
    persist('Profil kaydedildi');
    route();
    return;
  }
  if (e.target.id !== 'settingsForm') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  state.settings = {
    ...state.settings,
    scale: fd.get('scale'),
    midtermWeight: num(fd.get('midtermWeight')) ?? DEFAULTS.midtermWeight,
    finalMin: num(fd.get('finalMin')) ?? DEFAULTS.finalMin,
    theoryLimit: num(fd.get('theoryLimit')) ?? DEFAULTS.theoryLimit,
    practiceLimit: num(fd.get('practiceLimit')) ?? DEFAULTS.practiceLimit,
    weeks: num(fd.get('weeks')) || DEFAULTS.weeks,
  };
  persist('Ayarlar kaydedildi');
  route();
});

view.addEventListener('change', async (e) => {
  if (e.target.dataset.share) {
    toggleShare(e.target.dataset.share, e.target.checked);
    persist(e.target.checked ? 'Notun isimsiz olarak eklendi' : 'Notun ortak alandan kaldırıldı');
    route();
    return;
  }
  if (e.target.id === 'semStart') {
    currentSemester().startDate = e.target.value;
    persist('Dönem başlangıcı kaydedildi');
    route();
  }
  if (e.target.id === 'importFile' && e.target.files[0]) {
    try {
      state = importJson(await e.target.files[0].text());
      persist('Yedek yüklendi');
      route();
    } catch (err) {
      toast(`Yedek okunamadı: ${err.message}`);
    }
  }
});

/* ---------------- tıklama eylemleri ---------------- */
view.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  const sem = currentSemester();
  const course = id && allCourses().find((c) => c.id === id);
  switch (action) {
    case 'add-course': case 'add-elle': openCourseDialog(null, { extra: 'elle' }); break;
    case 'import-plan': openPlanDialog('donem'); break;
    case 'add-menu': openAddMenu(); break;
    case 'add-alttan': openPlanDialog('alttan'); break;
    case 'add-secmeli': openPlanDialog('secmeli'); break;
    case 'keep-sem': {
      const keep = state.semesters.find((x) => x.id === id);
      const others = state.semesters.filter((x) => x.id !== id && x.term === keep.term);
      if (await ask(`“${keep.name}” kalsın; ${others.map((x) => `“${x.name}”`).join(', ')} ve içindeki notlar silinsin mi?`)) {
        state.semesters = state.semesters.filter((x) => !others.includes(x));
        state.activeSemester = keep.id;
        persist('Dönem düzeltildi'); route();
      }
      break;
    }
    case 'wiz-go': e.preventDefault(); wiz.step = Number(el.dataset.step); route(); break;
    case 'wiz-fac': wiz.fac = el.dataset.fac; wiz.step = 2; route(); scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'wiz-dept': {
      const card = departmentCards(catalog).flatMap((g) => g.cards).find((c) => c.key === el.dataset.key);
      wiz.key = card.key; wiz.fac = card.faculty;
      if (card.programs.length > 1) { wiz.programId = null; wiz.step = 2; route(); $('.variant-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); break; }
      wiz.programId = card.programs[0]?.id || null; wiz.step = 3; route(); scrollTo({ top: 0, behavior: 'smooth' });
      break;
    }
    case 'wiz-prog': wiz.programId = el.dataset.id; wiz.step = 3; route(); scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'wiz-class': wiz.sinif = Number(el.dataset.n); wiz.step = 4; route(); break;
    case 'wiz-term': applySetup(el.dataset.donem); break;
    case 'add-slot': openSlotDialog({ courseId: id }); break;
    case 'edit-slot': openSlotDialog({ courseId: id, k: Number(el.dataset.k) }); break;
    case 'edit-course': openCourseDialog(course); break;
    case 'delete-course':
      if (await ask(`"${course.name}" silinsin mi? Notları ve devamsızlıkları da silinir.`)) {
        sem.courses = sem.courses.filter((c) => c.id !== id);
        persist('Ders silindi'); route();
      }
      break;
    case 'add-absence': openAbsenceDialog(course); break;
    case 'quick-absence': {
      let date;
      if (sem.startDate) {
        const d = new Date(`${sem.startDate}T00:00`);
        d.setDate(d.getDate() + (Number(el.dataset.week) - 1) * 7);
        date = localIso(d);
      }
      openAbsenceDialog(course, date);
      break;
    }
    case 'delete-absence':
      course.absences = course.absences.filter((x) => x.id !== el.dataset.abs);
      persist('Kayıt silindi'); route();
      break;
    case 'add-semester': {
      const name = $('#newSemName').value.trim();
      if (!name) { toast('Dönem adı yaz'); return; }
      const term = termOf(name);
      if (term && state.semesters.some((x) => x.term === term)) { toast(`${term} zaten var: bir dönemde tek sınıf olabilir`); return; }
      const s = { id: uid(), name, term, startDate: '', courses: [] };
      state.semesters.push(s);
      state.activeSemester = s.id;
      persist('Dönem eklendi'); route();
      break;
    }
    case 'rename-semester': {
      const s = state.semesters.find((x) => x.id === id);
      const name = await ask('Yeni dönem adı', s.name);
      if (name) {
        const term = termOf(name);
        if (term && state.semesters.some((x) => x.id !== s.id && x.term === term)) { toast(`${term} zaten var`); return; }
        s.name = name.trim(); s.term = term; persist(); route();
      }
      break;
    }
    case 'delete-semester':
      if (state.semesters.length === 1) { toast('En az bir dönem kalmalı'); return; }
      if (await ask('Bu dönem ve içindeki tüm dersler silinsin mi?')) {
        state.semesters = state.semesters.filter((x) => x.id !== id);
        state.activeSemester = state.semesters[state.semesters.length - 1].id;
        persist('Dönem silindi'); route();
      }
      break;
    case 'reset-settings': state.settings = { ...DEFAULTS }; persist('Varsayılan ayarlar'); route(); break;
    case 'export': exportJson(state); break;
    case 'wipe':
      if (await ask('Tüm dersler, notlar ve devamsızlıklar kalıcı olarak silinecek. Emin misin?')) {
        try { localStorage.clear(); } catch { /* depolama kapalı */ } state = load(); wiz.step = null; persist('Veriler silindi'); location.hash = '#ozet'; route();
      }
      break;
    case 'add-event': openEventDialog(null, el.dataset.date); break;
    case 'edit-event': openEventDialog(state.events.find((x) => x.id === id)); break;
    case 'toggle-event': {
      const ev = state.events.find((x) => x.id === id);
      ev.done = !ev.done;
      persist(ev.done ? 'Tamamlandı olarak işaretlendi 🎉' : 'Geri alındı');
      route();
      break;
    }
    case 'delete-event':
      if (await ask('Bu etkinlik silinsin mi?')) { state.events = state.events.filter((x) => x.id !== id); persist('Silindi'); route(); }
      break;
    case 'start-from-calendar': {
      const bahar = /bahar/i.test(sem.name);
      const term = ACADEMIC_EVENTS.find((x) => x.kind === 'term' && x.term === (bahar ? 'Bahar' : 'Güz'));
      sem.startDate = term.start;
      persist(`${term.title} başlangıcı: ${rangeText({ start: term.start, end: term.start })}`);
      route();
      break;
    }
    case 'cal-prev': calOffset -= 1; route(); break;
    case 'cal-next': calOffset += 1; route(); break;
    case 'print': try { window.print(); } catch { toast('Yazdırma bu ortamda kullanılamıyor'); } break;
    case 'sample': state = sampleData(); wiz.step = null; persist('Örnek veriler yüklendi'); route(); break;
    default: break;
  }
});

dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/* ---------------- PWA ---------------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

initShare({
  state: () => state,
  currentSemester,
  pastelVars,
  pageHead,
  rerender: () => { if (location.hash === '#sinif') route(); },
});
route();
