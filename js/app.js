import {
  SCALES, DEFAULTS, getScale, lettersOf, courseResult, summarize, requiredFinal, attendance,
} from './rules.js';
import { load, save, uid, exportJson, importJson, sampleData } from './store.js';
import { ACADEMIC_EVENTS, ACADEMIC_KINDS, ACADEMIC_SOURCE, ACADEMIC_YEAR, academicOn, academicUpcoming } from './academic.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const dialog = $('#dialog');

let state = load();
let calOffset = 0; // takvimde gösterilen ay (bugüne göre)

const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'];
const COLORS = ['#2b6cb0', '#2f855a', '#b7791f', '#9f7aea', '#d53f8c', '#dd6b20', '#319795', '#4c51bf', '#c05621', '#38a169'];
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

function courseColor(course) {
  const idx = allCourses().findIndex((c) => c.id === course.id);
  return course.color || COLORS[(idx < 0 ? 0 : idx) % COLORS.length];
}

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
    root.querySelectorAll('.trend, .dist').forEach((el) => el.classList.add('go'));
    root.querySelectorAll('[data-count]').forEach((el) => countUp(el, num(el.dataset.count), Number(el.dataset.dec ?? 2)));
  }));
}


/** Tarayıcının confirm/prompt pencereleri yerine sayfa içi onay penceresi. */
function ask(message, defaultValue) {
  const withInput = defaultValue !== undefined;
  dialog.innerHTML = `<form method="dialog" id="askForm">
    <p style="margin:0;font-weight:600">${esc(message)}</p>
    ${withInput ? `<input name="v" value="${esc(defaultValue)}" required>` : ''}
    <div class="actions"><button type="button" class="ghost" data-close>Vazgeç</button><button type="submit" class="${withInput ? '' : 'danger'}">${withInput ? 'Kaydet' : 'Evet, sil'}</button></div>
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
const VIEWS = { ozet: renderSummary, dersler: renderCourses, notlar: renderGrades, devamsizlik: renderAttendance, program: renderSchedule, takvim: renderCalendar, transkript: renderTranscript, hesap: renderCalc, ayarlar: renderSettings };

function route() {
  const name = (location.hash || '#ozet').slice(1);
  const fn = VIEWS[name] || renderSummary;
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === (VIEWS[name] ? name : 'ozet')));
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

/* ---------------- Özet ---------------- */
function renderSummary() {
  const sum = summarize(state.semesters, state.settings);
  const sem = currentSemester();
  const semSum = sum.perSemester.find((p) => p.semester.id === sem?.id);
  const gano = sum.gano.avg;
  const C = 2 * Math.PI * 52;
  const offset = gano == null ? C : C * (1 - gano / 4);
  const risky = (sem?.courses || []).map((c) => ({ c, a: attendance(c, state.settings) })).filter((x) => ['danger', 'over'].includes(x.a.level));
  const failed = (semSum?.rows || []).filter((r) => r.status === 'failed');

  const prof = state.profile || {};
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const upcoming = upcomingEvents().slice(0, 4);

  const hero = `<section class="hero reveal">
    <div class="avatar" aria-hidden="true">${esc(initials(prof.name))}</div>
    <div>
      <div class="small">${hello}${prof.name ? ',' : ''}</div>
      <h1>${esc(prof.name || 'Öğrenci')}</h1>
      <div class="small">${[prof.number, prof.department, prof.year ? `${prof.year}. sınıf` : ''].filter(Boolean).map(esc).join(' · ') || '<a href="#ayarlar">Profil bilgilerini ekle</a>'}</div>
    </div>
    ${prof.advisor ? `<div class="advisor small"><span>Danışman</span><b>${esc(prof.advisor)}</b>${prof.advisorEmail ? `<a href="mailto:${esc(prof.advisorEmail)}">${esc(prof.advisorEmail)}</a>` : ''}${prof.advisorRoom ? `<span>Oda: ${esc(prof.advisorRoom)}</span>` : ''}</div>` : ''}
  </section>`;

  if (!allCourses().length) {
    return `${hero}
      <div class="card empty reveal">
        <span class="big">🎓</span>
        <p>Henüz ders eklemedin. Derslerini ekleyerek GANO'nu, harf notlarını ve devamsızlığını buradan takip edebilirsin.</p>
        <div class="row" style="justify-content:center">
          <a class="btn" href="#dersler" style="text-decoration:none">Ders ekle</a>
          <button class="ghost" data-action="sample">Örnek verilerle dene</button>
        </div>
      </div>`;
  }

  return `${hero}
  <div class="grid cols-3">
    <div class="card gauge reveal" style="--i:0">
      <svg class="ring" viewBox="0 0 130 130" role="img" aria-label="GANO ${fmt(gano)}">
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e0a526"/><stop offset="1" stop-color="#13558f"/></linearGradient></defs>
        <circle class="track" cx="65" cy="65" r="52"/>
        <circle class="value" cx="65" cy="65" r="52" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-offset="${offset}"/>
        <text x="65" y="68" text-anchor="middle" data-count="${gano ?? ''}">—</text>
        <text class="sub" x="65" y="88" text-anchor="middle">GANO / 4,00</text>
      </svg>
      <div>
        <div class="stat"><div class="num" data-count="${semSum?.yano.avg ?? ''}">—</div><div class="lbl">${esc(sem?.name)} YANO</div></div>
        <div class="stat" style="margin-top:6px"><div class="num small-num" data-count="${sum.ectsPassed}" data-dec="0">0</div><div class="lbl">Başarılı / şartlı AKTS</div></div>
      </div>
    </div>
    <div class="card reveal" style="--i:1">
      <div class="row spread"><h2>Yaklaşanlar</h2><a class="small" href="#takvim">Takvim →</a></div>
      ${(() => { const x = nextExamPeriod(); if (!x) return ''; const d = dayDiff(x.start); return `<div class="exam-banner"><span>🎯 <b>${esc(x.title)}</b><br><span class="small">${rangeText(x)}</span></span><span class="ev-count">${d <= 0 ? '<b>Şu an</b>' : `<b data-count="${d}" data-dec="0">0</b><small>gün</small>`}</span></div>`; })()}
      ${upcoming.length ? `<ul class="upcoming">${upcoming.map((e, i) => eventRow(e, i)).join('')}</ul>` : '<p class="muted small">Yaklaşan sınav ya da ödev yok. <a href="#takvim">Ekle</a></p>'}
    </div>
    <div class="card reveal" style="--i:2">
      <h2>Bu dönem dikkat</h2>
      ${!risky.length && !failed.length ? '<p class="muted">Her şey yolunda görünüyor. ✅</p>' : ''}
      ${risky.map(({ c, a }) => `<p class="small">📅 <b>${esc(c.name)}</b>: ${a.level === 'over' ? 'devamsızlık sınırı aşıldı' : `${a.left} saat hakkın kaldı`}</p>`).join('')}
      ${failed.map((r) => `<p class="small">📝 <b>${esc(r.course.name)}</b>: ${esc(r.result.letter)} ${r.result.reason ? `(${esc(r.result.reason)})` : ''}</p>`).join('')}
    </div>
  </div>
  <div class="grid cols-2" style="margin-top:14px">
    <div class="card reveal" style="--i:3">
      <h2>Ortalama gidişatı</h2>
      ${trendChart(sum)}
    </div>
    <div class="card reveal" style="--i:4">
      <h2>Harf notu dağılımı</h2>
      ${letterChart(sum)}
    </div>
  </div>`;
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
  return `<div class="row spread"><h1>Takvim</h1><button data-action="add-event">+ Sınav / ödev ekle</button></div>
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
  return `<div class="row spread no-print"><h1>Transkript</h1><button class="ghost" data-action="print">🖨️ Yazdır / PDF</button></div>
    <div class="card tr-head reveal">
      <div><b>${esc(prof.name || 'Öğrenci')}</b> ${prof.number ? `· ${esc(prof.number)}` : ''}<br><span class="small muted">${esc(prof.department || '')} · Konya Teknik Üniversitesi</span></div>
      <div class="tr-gano"><span class="small muted">GANO</span><b data-count="${sum.gano.avg ?? ''}">—</b><span class="small muted">${sum.gano.ects} AKTS</span></div>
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
  return `<div class="row spread"><h1>Derslerim · ${esc(sem.name)}</h1><button data-action="add-course">+ Ders ekle</button></div>
    ${sem.courses.length ? `<div class="grid cols-2">${cards}</div>` : `<div class="card empty reveal"><span class="big">📚</span><p>Bu döneme henüz ders eklenmedi.</p></div>`}`;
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
  return `<form method="dialog" id="courseForm">
    <h2>${c.id ? 'Dersi düzenle' : 'Yeni ders'}</h2>
    <div class="form-grid">
      <label class="field">Ders kodu<input name="code" value="${esc(c.code)}" placeholder="ör. BIL1001"></label>
      <label class="field wide">Ders adı<input name="name" required value="${esc(c.name)}" placeholder="ör. Algoritma ve Programlama"></label>
      <label class="field wide">Öğretim üyesi<input name="instructor" value="${esc(c.instructor)}" placeholder="ör. Dr. Öğr. Üyesi ..."></label>
      <label class="field">E-posta<input type="email" name="email" value="${esc(c.email)}"></label>
      <label class="field">Derslik<input name="room" value="${esc(c.room)}" placeholder="ör. D-204"></label>
      <label class="field">Teorik (saat/hafta)<input type="number" min="0" name="theory" value="${esc(c.theory ?? 3)}"></label>
      <label class="field">Uygulama (saat/hafta)<input type="number" min="0" name="practice" value="${esc(c.practice ?? 0)}"></label>
      <label class="field">Kredi<input type="number" min="0" step="0.5" name="credit" value="${esc(c.credit ?? '')}"></label>
      <label class="field">AKTS<input type="number" min="0" step="0.5" name="ects" required value="${esc(c.ects ?? 5)}"></label>
      <label class="field">Devam türü
        <select name="kind">
          <option value="theory" ${c.kind !== 'practice' ? 'selected' : ''}>Teorik (sınır %${state.settings.theoryLimit})</option>
          <option value="practice" ${c.kind === 'practice' ? 'selected' : ''}>Uygulamalı (sınır %${state.settings.practiceLimit})</option>
        </select>
      </label>
      <label class="field">Seçmeli mi?
        <select name="elective"><option value="">Zorunlu</option><option value="1" ${c.elective ? 'selected' : ''}>Seçmeli</option></select>
      </label>
      <label class="field">Renk<input type="color" name="color" value="${esc(c.color || courseColor(c.id ? c : { id: 'x' }))}"></label>
      <label class="field wide">Not<textarea name="notes" rows="2">${esc(c.notes)}</textarea></label>
    </div>
    <div>
      <div class="row spread"><b>Ders saatleri</b><button type="button" class="ghost" data-add-slot>+ Saat ekle</button></div>
      <div id="slots">${slots.map(slotRow).join('')}</div>
    </div>
    <div class="actions">
      <button type="button" class="ghost" data-close>Vazgeç</button>
      <button type="submit" value="ok">Kaydet</button>
    </div>
  </form>`;
}

function openCourseDialog(course) {
  dialog.innerHTML = courseForm(course || {});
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
      elective: !!fd.get('elective'),
      color: fd.get('color'),
      notes: fd.get('notes').trim(),
      slots: [...form.querySelectorAll('.slot')].map((s) => ({
        day: Number($('[name=day]', s).value), start: $('[name=start]', s).value, end: $('[name=end]', s).value,
      })),
    };
    const sem = currentSemester();
    if (course?.id) Object.assign(course, data);
    else sem.courses.push({ id: uid(), absences: [], midterm: null, final: null, makeup: null, letter: '', ...data });
    dialog.close();
    persist(course?.id ? 'Ders güncellendi' : 'Ders eklendi');
    route();
  });
  dialog.showModal();
}

/* ---------------- Notlar ---------------- */
function renderGrades() {
  const sum = summarize(state.semesters, state.settings);
  const sem = currentSemester();
  const p = sum.perSemester.find((x) => x.semester.id === sem.id);
  const letters = lettersOf(state.settings.scale);
  const w = state.settings.midtermWeight;
  const rows = p.rows.map(({ course: c, result: r, status: st }, i) => `
    <tr class="reveal" style="--i:${i}" data-id="${c.id}">
      <td><b>${esc(c.code)}</b><br><span class="small muted">${esc(c.name)}</span></td>
      <td>${esc(c.ects)}</td>
      <td><input inputmode="decimal" data-field="midterm" value="${esc(c.midterm ?? '')}" aria-label="Yarıyıl içi"></td>
      <td><input inputmode="decimal" data-field="final" value="${esc(c.final ?? '')}" aria-label="Final"></td>
      <td><input inputmode="decimal" data-field="makeup" value="${esc(c.makeup ?? '')}" aria-label="Bütünleme"></td>
      <td><select data-field="letter" aria-label="Harf notunu elle seç"><option value="">Otomatik</option>${letters.map((l) => `<option ${c.letter === l ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td>${r?.score != null ? fmt(r.score) : '—'}</td>
      <td><span class="letter st-${st}" title="${esc(r?.reason || '')}">${esc(r?.letter || '—')}</span></td>
      <td class="small">${esc(STATUS_TEXT[st])}${r?.reason ? `<br><span class="muted">${esc(r.reason)}</span>` : ''}</td>
    </tr>`).join('');
  return `<h1>Notlar · ${esc(sem.name)}</h1>
    <div class="card reveal">
      <p class="small muted">Başarı notu = yarıyıl içi × %${w} + final (ya da bütünleme) × %${100 - w}. Final/bütünlemeden ${state.settings.finalMin} altı FF sayılır. Tablo: ${esc(getScale(state.settings.scale).label)}.</p>
      ${p.rows.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Ders</th><th>AKTS</th><th>Y.içi</th><th>Final</th><th>Büt</th><th>Harf (elle)</th><th>Puan</th><th>Not</th><th>Durum</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>` : '<p class="empty">Önce <a href="#dersler">Derslerim</a> sayfasından ders ekle.</p>'}
      <div class="row" style="margin-top:14px;gap:24px">
        <div class="stat"><div class="num" data-count="${p.yano.avg ?? ''}">—</div><div class="lbl">YANO</div></div>
        <div class="stat"><div class="num" data-count="${sum.gano.avg ?? ''}">—</div><div class="lbl">GANO</div></div>
      </div>
    </div>`;
}

view.addEventListener('change', (e) => {
  const field = e.target.dataset.field;
  if (!field) return;
  const id = e.target.closest('[data-id]').dataset.id;
  const c = allCourses().find((x) => x.id === id);
  if (field === 'letter') c.letter = e.target.value;
  else {
    const v = num(e.target.value);
    if (v != null && (Number.isNaN(v) || v < 0 || v > 100)) { toast('Puan 0 ile 100 arasında olmalı'); e.target.value = c[field] ?? ''; return; }
    c[field] = v;
  }
  persist();
  route();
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
  return `<div class="row spread"><h1>Devamsızlık · ${esc(sem.name)}</h1>
      <span class="row small"><label class="row">Dönem başlangıcı <input type="date" id="semStart" value="${esc(sem.startDate || '')}"></label><button class="ghost" data-action="start-from-calendar" title="KTÜN akademik takviminden">KTÜN takviminden al</button></span></div>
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

/* ---------------- Haftalık program ---------------- */
function renderSchedule() {
  const sem = currentSemester();
  const START = 8;
  const END = 21;
  const H = 48;
  const toMin = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };
  const lessons = [];
  sem.courses.forEach((c) => (c.slots || []).forEach((s) => lessons.push({ c, s })));
  const cols = DAYS.map((d, di) => {
    const items = lessons.filter((l) => Number(l.s.day) === di).map((l, i) => {
      const top = ((toMin(l.s.start) - START * 60) / 60) * H;
      const h = Math.max(20, ((toMin(l.s.end) - toMin(l.s.start)) / 60) * H);
      return `<div class="lesson" style="top:${top}px;height:${h}px;--c:${courseColor(l.c)};--i:${i + di}">
        <b>${esc(l.c.code || l.c.name)}</b>${esc(l.s.start)}–${esc(l.s.end)}<br>${esc(l.c.room || '')}</div>`;
    }).join('');
    const lines = Array.from({ length: END - START }, () => '<div class="slot-line"></div>').join('');
    return `<div class="col">${lines}${items}</div>`;
  }).join('');
  const hours = Array.from({ length: END - START }, (_, i) => `<div class="hour">${String(START + i).padStart(2, '0')}:00</div>`).join('');
  return `<h1>Haftalık ders programı · ${esc(sem.name)}</h1>
    <div class="card reveal table-wrap">
      ${lessons.length ? `<div class="schedule">
        <div></div>${DAYS.map((d) => `<div class="day-h">${d}</div>`).join('')}
        <div>${hours}</div>${cols}
      </div>` : '<p class="empty">Derslerine gün ve saat eklediğinde program burada görünecek. <a href="#dersler">Derslerim</a></p>'}
    </div>`;
}

/* ---------------- Hesaplayıcı ---------------- */
function renderCalc() {
  const scale = getScale(state.settings.scale);
  const w = state.settings.midtermWeight;
  return `<h1>Not hesaplayıcı</h1>
    <div class="grid cols-2">
      <div class="card reveal">
        <h2>Finalden kaç almalıyım?</h2>
        <label class="field">Yarıyıl içi (vize) puanın<input id="calcMid" type="number" min="0" max="100" inputmode="decimal" placeholder="ör. 55"></label>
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
  const pf = (name, label, extra = '') => `<label class="field">${label}<input name="${name}" value="${esc(pr[name] || '')}" ${extra}></label>`;
  return `<h1>Ayarlar</h1>
  <form class="card reveal" id="profileForm" style="margin-bottom:14px">
    <h2>Profil ve danışman</h2>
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
  if (e.target.id === 'profileForm') {
    e.preventDefault();
    state.profile = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()]));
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
    case 'add-course': openCourseDialog(null); break;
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
      const s = { id: uid(), name, startDate: '', courses: [] };
      state.semesters.push(s);
      state.activeSemester = s.id;
      persist('Dönem eklendi'); route();
      break;
    }
    case 'rename-semester': {
      const s = state.semesters.find((x) => x.id === id);
      const name = await ask('Yeni dönem adı', s.name);
      if (name) { s.name = name.trim(); persist(); route(); }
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
        try { localStorage.clear(); } catch { /* depolama kapalı */ } state = load(); persist('Veriler silindi'); location.hash = '#ozet'; route();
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
    case 'sample': state = sampleData(); persist('Örnek veriler yüklendi'); route(); break;
    default: break;
  }
});

dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/* ---------------- PWA ---------------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

route();
