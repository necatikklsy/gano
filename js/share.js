/*
 * Sınıf ortalaması: aynı dersi alanların isteğe bağlı, isimsiz paylaştığı notlar.
 *
 * Yalnızca claude.ai bağlantısında (Artifact "db" yeteneği) çalışır. Her kişi tek bir
 * belgeye yazar: sinif/<anonim kimlik>. Belgede isim, numara ya da bölüm yoktur;
 * yalnızca derse ait anahtar ve sayılar bulunur. Başka bir yerde (GitHub Pages,
 * kendi bilgisayarında) açıldığında bu bölüm yalnızca kendi notlarını gösterir.
 */
import { courseResult, midtermAverage } from './rules.js';

const MIN_PEOPLE = 3; // bundan az kişi varken ortalama gösterilmez (kim olduğu tahmin edilmesin)
let ctx = null;
const sh = { status: 'idle', db: null, myId: null, canWrite: null, docs: [], note: '', lastSent: null, timer: null, writing: false };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

/** Dersin dönem + kod anahtarı: aynı dönemde aynı kodlu dersi alanlar aynı yerde buluşur. */
export function courseKey(sem, c) {
  const id = String(c.code || c.name || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, '');
  const raw = `${sem.term || sem.name}|${id}`;
  let h = 2166136261;
  for (const ch of raw) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `k${h.toString(36)}`;
}

function myItems() {
  const st = ctx.state();
  const items = {};
  st.semesters.forEach((sem) => sem.courses.forEach((c) => {
    if (!st.share?.[c.id]) return;
    const it = { s: null, y: null, f: null };
    const y = midtermAverage(c);
    if (isNum(y)) it.y = Math.round(y * 10) / 10;
    if (isNum(c.final)) it.f = c.final;
    const r = courseResult(c, st.settings);
    if (r && isNum(r.score)) it.s = Math.round(r.score * 10) / 10;
    if (it.y != null || it.f != null || it.s != null) items[courseKey(sem, c)] = it;
  }));
  return items;
}

export async function initShare(context) {
  ctx = context;
  if (!window.claude?.use) { sh.status = 'off'; return; }
  sh.status = 'loading';
  const slow = setTimeout(() => { if (sh.status === 'loading') { sh.status = 'slow'; ctx.rerender(); } }, 10000);
  try {
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!db) { clearTimeout(slow); sh.status = 'off'; ctx.rerender(); return; }
    sh.db = db;
    sh.myId = user ? await user.id() : null;
    sh.canWrite = user && sh.myId ? await user.can('data.write') : false;
    db.collection('sinif').onSnapshot((snap) => {
      sh.docs = snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, items: (d.data() || {}).items || {} }));
      if (!snap.metadata.fromCache) { clearTimeout(slow); sh.status = 'on'; }
      else if (sh.status !== 'on') sh.status = 'cache';
      if (sh.lastSent == null && sh.myId) {
        const mine = sh.docs.find((d) => d.id === sh.myId);
        if (mine && !snap.metadata.fromCache) sh.lastSent = JSON.stringify(mine.items);
      }
      ctx.rerender();
    }, () => { clearTimeout(slow); sh.status = 'error'; ctx.rerender(); });
  } catch {
    clearTimeout(slow);
    sh.status = 'error';
    ctx.rerender();
  }
}

/** Notlar her kaydedildiğinde çağrılır: paylaşılan dersler değiştiyse tek bir yazma yapar. */
export function shareAfterSave() {
  if (!sh.db || !sh.myId || sh.canWrite === false || sh.status !== 'on') return;
  clearTimeout(sh.timer);
  sh.timer = setTimeout(flush, 1200);
}

async function flush() {
  if (sh.writing) { sh.timer = setTimeout(flush, 800); return; }
  const items = myItems();
  const json = JSON.stringify(items);
  const had = sh.docs.some((d) => d.id === sh.myId);
  if (json === sh.lastSent || (!had && json === '{}')) return;
  sh.writing = true;
  try {
    const ref = sh.db.doc(`sinif/${sh.myId}`);
    if (json === '{}') await ref.delete(); else await ref.set({ v: 1, items });
    sh.lastSent = json;
    sh.note = '';
  } catch (err) {
    if (err?.code === 'invalid_argument') sh.canWrite = false;
    sh.note = err?.code === 'quota_exceeded' ? 'Ortak alan doldu; notun eklenemedi.' : 'Notun gönderilemedi, birazdan yeniden denenecek.';
    if (err?.code === 'unavailable') sh.timer = setTimeout(flush, 3000 + Math.random() * 2000);
  } finally {
    sh.writing = false;
    ctx.rerender();
  }
}

function stats(vals) {
  const v = vals.filter(isNum);
  if (!v.length) return null;
  const avg = v.reduce((a, x) => a + x, 0) / v.length;
  const bins = Array(10).fill(0);
  v.forEach((x) => { bins[Math.min(9, Math.floor(x / 10))] += 1; });
  return { n: v.length, avg, bins };
}

function histogram(st, mine) {
  const max = Math.max(...st.bins, 1);
  const myBin = isNum(mine) ? Math.min(9, Math.floor(mine / 10)) : -1;
  return `<div class="hist" role="img" aria-label="Not dağılımı">${st.bins.map((b, i) => `<div class="hb ${i === myBin ? 'me' : ''}" style="--i:${i}" title="${i * 10}–${i === 9 ? 100 : i * 10 + 9}: ${b} kişi"><i data-height="${Math.round((b / max) * 100)}%"></i><small>${i * 10}</small></div>`).join('')}</div>`;
}

function courseBlock(sem, c, i) {
  const st = ctx.state();
  const on = !!st.share?.[c.id];
  const key = courseKey(sem, c);
  const entries = sh.docs.map((d) => d.items?.[key]).filter((x) => x && typeof x === 'object');
  const r = courseResult(c, st.settings);
  const mine = { s: r && isNum(r.score) ? r.score : null, y: midtermAverage(c), f: isNum(c.final) ? c.final : null };
  const S = { s: stats(entries.map((e) => e.s)), y: stats(entries.map((e) => e.y)), f: stats(entries.map((e) => e.f)) };
  const metric = (S.s?.n || 0) >= MIN_PEOPLE ? 's' : 'y';
  const people = entries.length;
  const LABEL = { s: 'Başarı puanı', y: 'Yarıyıl içi (vize ort.)', f: 'Final' };
  const box = (k, j) => {
    const x = S[k];
    if (!x || x.n < MIN_PEOPLE) return `<div class="sbox" style="--i:${j}"><span class="lbl">${LABEL[k]}</span><b>—</b><small>${x ? `${x.n} kişi girdi` : 'henüz yok'}</small></div>`;
    const me = mine[k];
    const diff = isNum(me) ? me - x.avg : null;
    const pos = diff == null ? '' : Math.abs(diff) < 0.5 ? '<small class="eq">● tam ortalamada</small>' : diff > 0 ? `<small class="up">▲ ${fmt(diff)} puan üstünde</small>` : `<small class="down">▼ ${fmt(-diff)} puan altında</small>`;
    return `<div class="sbox" style="--i:${j}"><span class="lbl">${LABEL[k]}</span><b data-count="${x.avg}" data-dec="1">0</b><small>${x.n} kişi${isNum(me) ? ` · sen ${fmt(me)}` : ''}</small>${pos}</div>`;
  };
  const main = S[metric];
  const chart = main && main.n >= MIN_PEOPLE ? histogram(main, mine[metric]) : '';
  const meter = main && main.n >= MIN_PEOPLE && isNum(mine[metric]) ? `<div class="ruler"><span class="avg" data-left="${main.avg}" title="Ortalama"></span><span class="mine" data-left="${mine[metric]}" title="Sen"></span></div><div class="ruler-l small muted"><span>0</span><span>◆ ortalama · ● sen</span><span>100</span></div>` : '';
  const lock = sh.canWrite === false ? 'disabled' : '';
  return `<article class="card scard reveal" style="--i:${i};${ctx.pastelVars(c)}">
    <div class="gh"><div><span class="code">${esc(c.code || 'DERS')}</span><h3>${esc(c.name)}</h3>
      <div class="meta"><b class="ppl" data-count="${people}" data-dec="0">0</b> kişi not girdi</div></div>
      <label class="switch" title="Notumu isimsiz ekle"><input type="checkbox" data-share="${c.id}" ${on ? 'checked' : ''} ${lock}><span></span><em>${on ? 'Notum ekli' : 'Notumu ekle'}</em></label></div>
    <div class="sboxes">${box('s', 0)}${box('y', 1)}${box('f', 2)}</div>
    ${meter}${chart}
    ${people && people < MIN_PEOPLE ? `<p class="small muted" style="margin:8px 0 0">Ortalama, en az ${MIN_PEOPLE} kişi girince görünür; böylece kimin notu olduğu anlaşılmaz.</p>` : ''}
  </article>`;
}

export function renderShare() {
  const sem = ctx.currentSemester();
  const status = {
    off: '<p class="notice warn">Sınıf ortalaması yalnızca paylaşılan claude.ai bağlantısında çalışır. Burada yalnızca kendi notlarını görürsün.</p>',
    loading: '<p class="notice info">Sınıfın notları yükleniyor…</p>',
    cache: '<p class="notice info">Son kaydedilen veriler gösteriliyor, güncelleniyor…</p>',
    slow: '<p class="notice warn">Ortak notlara şu an ulaşılamıyor; görünenler eski olabilir.</p>',
    error: '<p class="notice warn">Ortak notlar şu an yüklenemedi. Sayfayı daha sonra yeniden aç.</p>',
  }[sh.status] || '';
  const perm = sh.canWrite === false && sh.status === 'on'
    ? '<p class="notice warn">Ortalamaları görebilirsin ama not ekleyemezsin: bağlantının sahibinin seni “katkıda bulunan” olarak eklemesi gerekir.</p>' : '';
  const info = `<details class="card fold reveal" style="margin-bottom:14px"><summary><b>🔒 Nasıl çalışır, kim ne görür?</b></summary>
    <ul class="small" style="margin:10px 0 0;padding-left:18px;line-height:1.6">
      <li>Notunu eklemek <b>tamamen isteğe bağlı</b>; her ders için ayrı açıp kapatabilirsin. Kapatınca notun ortak alandan silinir.</li>
      <li>Gönderilen yalnızca o dersin dönemi ve kodu ile puanlardır (yarıyıl içi, final, başarı puanı). Adın, numaran, bölümün gönderilmez.</li>
      <li>Kayıt, anlamsız bir kimlik numarasıyla saklanır. Kimse kimin ne aldığını listede görmez; ortalama ${MIN_PEOPLE} kişiden önce gösterilmez.</li>
      <li>Dürüst olalım: çok az kişinin kullandığı bir sayfada, notun ne zaman eklendiği bilgisinden kim olduğu tahmin edilebilir. Bağlantının sahibi kayıt zamanlarını teknik olarak görebilir.</li>
    </ul></details>`;
  const courses = sem.courses;
  const body = courses.length
    ? `<div class="gcards">${courses.map((c, i) => courseBlock(sem, c, i)).join('')}</div>`
    : '<div class="card empty reveal"><span class="big">👥</span><p>Bu dönemde ders yok.</p><a class="btn" href="#kurulum" style="text-decoration:none">🏫 Bölüm ve dönem seç</a></div>';
  return `${ctx.pageHead(esc(sem.name), 'Sınıf ortalaması', 'Aynı dersi alanların isimsiz not ortalaması ve senin yerin')}
    ${status}${perm}${sh.note ? `<p class="notice warn">${esc(sh.note)}</p>` : ''}${info}${body}`;
}

/** Anahtar açıp kapatma. */
export function toggleShare(courseId, on) {
  const st = ctx.state();
  st.share = st.share || {};
  if (on) st.share[courseId] = true; else delete st.share[courseId];
}

export const shareStatus = () => sh.status;
