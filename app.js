'use strict';
/* Finanze: dati salvati nel dispositivo (localStorage), nessun server. */
const KEY = 'finanze-v1';
const OUT = ['Casa', 'Spesa', 'Trasporti', 'Ristoranti', 'Svago', 'Salute', 'Abbonamenti', 'Altro'];
const INC = ['Stipendio', 'Extra', 'Altro'];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const NF = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const NF0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur = n => NF.format(n), eur0 = n => NF0.format(n);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TODAY = iso(new Date());
const mkey = s => s.slice(0, 7);
const mname = (k, long) => { const [y, m] = k.split('-'); return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined }) };
const fmtDay = d => new Date(d + 'T00:00:00').toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });

/* ---------- stato ---------- */
const blank = () => ({ v: 2, tx: [], subs: [], goal: 0, nextId: 1, subId: 1 });
function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && Array.isArray(j.tx)) return { ...blank(), ...j, subs: j.subs || [] } } catch (e) { }
  return blank();
}
let S = load();
let cur = '', catFilter = '', query = '';
const last = {}; // chiavi dell'ultima grafica animata
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (e) { toast('Non riesco a salvare i dati su questo dispositivo') } }

const latestDate = () => S.tx.reduce((a, t) => t.date > a ? t.date : a, '') || TODAY;
function months(n) {
  const mk = latestDate(), b = new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1, 1), a = [];
  for (let i = n - 1; i >= 0; i--) a.push(iso(new Date(b.getFullYear(), b.getMonth() - i, 1)).slice(0, 7));
  return a;
}
const allMonths = () => [...new Set([...months(12), ...S.tx.map(t => mkey(t.date))])].sort().reverse();
function tot(k) { let i = 0, o = 0; S.tx.forEach(t => { if (!t.skip && mkey(t.date) === k) { t.type === 'in' ? i += t.amt : o += t.amt } }); return { i, o, s: i - o } }
const monthlyCost = s => s.cycle === 'm' ? s.cost : s.cost / 12;
function nextDue(s) {
  let d = new Date(s.next + 'T00:00:00'); const t = new Date(TODAY + 'T00:00:00'); let g = 0;
  while (d < t && g++ < 600) { s.cycle === 'm' ? d.setMonth(d.getMonth() + 1) : d.setFullYear(d.getFullYear() + 1) }
  return d;
}
const daysTo = d => Math.round((d - new Date(TODAY + 'T00:00:00')) / 864e5);

/* ---------- utilità UI ---------- */
function countTo(el, val, fmt) {
  const from = +el.dataset.v || 0; el.dataset.v = val;
  cancelAnimationFrame(el._r);
  if (reduce || from === val) { el.textContent = fmt(val); return }
  const t0 = performance.now(), d = 700;
  const step = t => { const p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(from + (val - from) * e); if (p < 1) el._r = requestAnimationFrame(step) };
  el._r = requestAnimationFrame(step);
}
function pulse(el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse') }
let toastTimer;
function toast(text, action, fn) {
  $('toastT').textContent = text; const b = $('toastB');
  b.hidden = !action; if (action) { b.textContent = action; b.onclick = () => { fn(); hideToast() } }
  $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, action ? 7000 : 3500);
}
function hideToast() { $('toast').classList.remove('on') }
function msg(t, ok) { document.querySelectorAll('[data-msg]').forEach(m => { m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'err') }) }

/* ---------- rendering ---------- */
function renderKpis() {
  const t = tot(cur), idx = allMonths().reverse(), pk = idx[idx.indexOf(cur) - 1], p = pk ? tot(pk) : null;
  const delta = (a, b, good) => {
    if (!p || !b) return '';
    const x = (a - b) / Math.abs(b) * 100, up = x >= 0, ok = good ? up : !up;
    return `<span class="${ok ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(x).toFixed(0)}%</span> sul mese prima`;
  };
  const rate = t.i > 0 ? t.s / t.i * 100 : 0;
  const k = (cls, l, id, d) => `<div class="card kpi ${cls}" style="--i:${['in', 'out', 'save', 'rate'].indexOf(cls)}"><div class="l">${l}</div><div class="v num" id="${id}">0</div><div class="d">${d}</div></div>`;
  $('kpis').innerHTML =
    k('in', 'Entrate', 'k1', delta(t.i, p && p.i, true)) + k('out', 'Uscite', 'k2', delta(t.o, p && p.o, false)) +
    k('save', 'Risparmio', 'k3', delta(t.s, p && p.s, true)) +
    k('rate', 'Tasso di risparmio', 'k4', rate >= 20 ? '<span class="up">In linea con il 20% consigliato</span>' : 'Obiettivo consigliato: 20%');
  countTo($('k1'), t.i, eur0); countTo($('k2'), t.o, eur0); countTo($('k3'), t.s, eur0);
  countTo($('k4'), rate, v => Math.round(v) + '%');
  $('k3').classList.toggle('down', t.s < 0);
}

function renderFlow() {
  const ms = months(6), data = ms.map(k => ({ k, ...tot(k) }));
  const key = JSON.stringify(data), anim = last.flow !== key; last.flow = key;
  const max = Math.max(1000, ...data.flatMap(d => [d.i, d.o])), top = Math.ceil(max / 500) * 500;
  const W = 560, H = 244, L = 44, B = 50, T = 14, pw = W - L - 8, ph = H - B - T, gw = pw / ms.length, bw = Math.min(26, gw / 3);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entrate e uscite per mese. Tocca un mese per aprirlo.">`;
  for (let v = 0; v <= top; v += top / 4) {
    const y = T + ph - ph * v / top;
    s += `<line x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${v >= 1000 ? (v / 1000) + 'k' : v}</text>`;
  }
  data.forEach((d, i) => {
    const cx = L + gw * i + gw / 2, hi = ph * d.i / top, ho = ph * d.o / top, on = d.k === cur;
    s += `<g data-m="${d.k}" role="button" tabindex="0" aria-label="${mname(d.k, true)}: entrate ${eur0(d.i)}, uscite ${eur0(d.o)}">`;
    s += `<rect class="hit" x="${cx - gw / 2 + 2}" y="${T}" width="${gw - 4}" height="${H - T - 4}"/>`;
    s += `<rect class="bar-g" style="--i:${i}" x="${cx - bw - 1}" y="${T + ph - hi}" width="${bw}" height="${hi}" rx="3" fill="var(--in)" opacity="${on ? 1 : .55}"/>`;
    s += `<rect class="bar-g" style="--i:${i}" x="${cx + 1}" y="${T + ph - ho}" width="${bw}" height="${ho}" rx="3" fill="var(--out)" opacity="${on ? 1 : .55}"/>`;
    s += `<text x="${cx}" y="${H - 30}" text-anchor="middle" ${on ? 'style="fill:var(--ink);font-weight:500"' : ''}>${mname(d.k)}</text>`;
    s += `<text x="${cx}" y="${H - 13}" text-anchor="middle" style="fill:${d.s < 0 ? 'var(--bad)' : 'var(--save)'}">${d.s >= 0 ? '+' : '−'}${Math.abs(Math.round(d.s))}</text></g>`;
  });
  s += '</svg><div class="sub" style="margin-top:4px">Sotto ogni mese: risparmio in euro. Tocca un mese per aprirlo.</div>';
  const el = $('flow'); el.classList.toggle('anim', anim); el.innerHTML = s;
}

function renderCats() {
  const m = {}; let tt = 0;
  S.tx.forEach(t => { if (!t.skip && t.type === 'out' && mkey(t.date) === cur) { m[t.cat] = (m[t.cat] || 0) + t.amt; tt += t.amt } });
  const rows = Object.entries(m).sort((a, b) => b[1] - a[1]);
  const key = cur + JSON.stringify(rows), anim = last.cats !== key; last.cats = key;
  $('catTot').textContent = eur(tt) + ' in totale';
  const el = $('cats'); el.classList.toggle('anim', anim);
  el.innerHTML = rows.length ? rows.map(([c, v], i) =>
    `<button class="cat ${catFilter === c ? 'on' : ''}" data-cat="${esc(c)}" style="--i:${i}" aria-pressed="${catFilter === c}"><span>${esc(c)}</span><div class="bar"><b style="--w:${v / rows[0][1] * 100}%"></b></div><span class="num amt">${eur(v)}</span><span class="pct num">${(v / tt * 100).toFixed(0)}%</span></button>`).join('')
    : '<div class="empty">Nessuna uscita in questo mese.</div>';
}

function renderSubs() {
  const act = S.subs.filter(s => s.active), mon = act.reduce((a, s) => a + monthlyCost(s), 0);
  const ms = months(6), avgOut = ms.reduce((a, k) => a + tot(k).o, 0) / ms.length;
  $('subCount').textContent = act.length + ' attivi su ' + S.subs.length;
  $('subSum').innerHTML = `<div><span>Al mese</span><b class="num">${eur(mon)}</b></div><div><span>All'anno</span><b class="num">${eur0(mon * 12)}</b></div><div><span>Sulle uscite medie</span><b class="num">${avgOut > 0 ? (mon / avgOut * 100).toFixed(0) + '%' : '—'}</b></div>`;
  const list = [...S.subs].sort((a, b) => (b.active - a.active) || (nextDue(a) - nextDue(b)));
  $('subs').innerHTML = list.length ? list.map(s => {
    const d = nextDue(s), n = daysTo(d), when = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    return `<div class="sub-row ${s.active ? '' : 'off'}">
      <input type="checkbox" data-sub="${s.id}" ${s.active ? 'checked' : ''} aria-label="Attivo: ${esc(s.name)}">
      <div><div class="n">${esc(s.name)}${s.active && n <= 7 ? `<span class="pill soon">${n === 0 ? 'oggi' : 'tra ' + n + ' gg'}</span>` : ''}</div>
      <div class="m">${s.active ? 'Rinnovo ' + when : 'Disattivato'} · ${s.cycle === 'm' ? 'mensile' : 'annuale'}</div></div>
      <div style="text-align:right;white-space:nowrap"><span class="num">${eur(s.cost)}</span><button class="x" data-delsub="${s.id}" aria-label="Elimina ${esc(s.name)}">×</button></div></div>`;
  }).join('') : '<div class="empty">Nessun abbonamento.</div>';
}

function renderGoal() {
  const t = tot(cur), g = +S.goal || 0, p = g > 0 ? Math.max(0, Math.min(100, t.s / g * 100)) : 0;
  if (document.activeElement !== $('goal')) $('goal').value = g || '';
  const left = g - t.s, gv = $('goalView');
  if (!g) { gv.innerHTML = '<div class="empty">Imposta un obiettivo mensile.</div>'; return }
  if (!gv.querySelector('.goal-bar')) gv.innerHTML = `<div class="num" id="gNow" style="font-size:22px"></div><div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><b style="--w:0%"></b></div><div class="sub" id="gTxt"></div>`;
  $('gNow').innerHTML = `${eur0(Math.max(t.s, 0))} <span class="sub">di ${eur0(g)}</span>`;
  const bar = gv.querySelector('.goal-bar'); bar.setAttribute('aria-valuenow', p.toFixed(0));
  requestAnimationFrame(() => requestAnimationFrame(() => bar.firstChild.style.setProperty('--w', p + '%')));
  $('gTxt').innerHTML = left > 0 ? `Mancano ${eur0(left)} per raggiungere l'obiettivo del mese.` : `<span class="up">Obiettivo raggiunto, ${eur0(-left)} oltre.</span>`;
}

function renderTx() {
  const q = query.trim().toLowerCase();
  const rows = S.tx.filter(t => mkey(t.date) === cur && (!catFilter || t.cat === catFilter) && (!q || (t.desc + ' ' + t.cat).toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  $('txCount').textContent = rows.length + (rows.length === 1 ? ' movimento' : ' movimenti');
  const chip = $('chip'); chip.hidden = !catFilter; chip.textContent = catFilter + ' ×';
  const el = $('tx'), key = cur + catFilter + q + rows.length, anim = last.tx !== key; last.tx = key;
  el.className = anim ? 'in-list' : '';
  el.innerHTML = rows.length ? rows.map((t, i) =>
    `<button class="tx-row ${t.skip ? 'skip' : ''}" data-id="${t.id}" style="--i:${i}"><span class="d num">${fmtDay(t.date)}</span>
      <span class="t">${esc(t.desc)}<span class="c" style="display:block">${esc(t.cat)}${t.skip ? '<span class="tag-skip">escluso</span>' : ''}</span></span>
      <span class="a num ${t.type === 'in' ? 'up' : ''}">${t.type === 'in' ? '+' : '−'}${eur(t.amt)}</span></button>`).join('')
    : `<div class="empty">${S.tx.some(t => mkey(t.date) === cur) ? 'Nessun movimento corrisponde alla ricerca.' : 'Nessun movimento in questo mese.'}</div>`;
}

function render() {
  const empty = !S.tx.length && !S.subs.length;
  $('welcome').hidden = !empty; $('dash').hidden = empty;
  if (empty) return;
  renderKpis(); renderFlow(); renderCats(); renderSubs(); renderGoal(); renderTx();
  $('catlist').innerHTML = [...new Set([...OUT, ...INC, ...S.tx.map(t => t.cat)])].map(c => `<option value="${esc(c)}">`).join('');
}

function buildMonths() {
  const ks = allMonths(); if (!ks.includes(cur)) cur = mkey(latestDate());
  $('month').innerHTML = ks.map(k => `<option value="${k}">${mname(k, true)}</option>`).join(''); $('month').value = cur;
  const i = ks.indexOf(cur); $('next').disabled = i <= 0; $('prev').disabled = i >= ks.length - 1;
  $('next').style.opacity = $('next').disabled ? .35 : 1; $('prev').style.opacity = $('prev').disabled ? .35 : 1;
}
function setMonth(k) {
  if (k === cur) return; cur = k; buildMonths(); render();
  ['kpis', 'tx'].forEach(id => pulse($(id)));
}

/* ---------- movimenti: aggiunta / modifica ---------- */
let editing = null;
function openTx(id) {
  editing = id ? S.tx.find(t => t.id === id) : null;
  const t = editing || { type: 'out', date: (mkey(TODAY) === cur || !cur) ? TODAY : cur + '-01', desc: '', cat: '', amt: '', skip: false };
  $('dlgTxT').textContent = editing ? 'Modifica movimento' : 'Nuovo movimento';
  $('tType').value = t.type; $('tDate').value = t.date; $('tDesc').value = t.desc; $('tCat').value = t.cat; $('tAmt').value = t.amt; $('tSkip').checked = !!t.skip;
  $('tDel').hidden = !editing; $('dlgTx').showModal();
}
$('txForm').onsubmit = e => {
  e.preventDefault();
  const o = { type: $('tType').value, date: $('tDate').value, desc: $('tDesc').value.trim(), cat: $('tCat').value.trim(), amt: Math.round(+$('tAmt').value * 100) / 100, skip: $('tSkip').checked };
  if (!o.desc || !o.cat || !(o.amt > 0) || !o.date) return;
  if (editing) Object.assign(editing, o); else S.tx.push({ id: S.nextId++, ...o });
  cur = mkey(o.date); save(); $('dlgTx').close(); buildMonths(); render(); toast(editing ? 'Movimento aggiornato' : 'Movimento aggiunto');
};
$('tDel').onclick = () => {
  const t = editing; if (!t) return; S.tx = S.tx.filter(x => x !== t); save(); $('dlgTx').close(); buildMonths(); render();
  toast('Movimento eliminato', 'Annulla', () => { S.tx.push(t); save(); buildMonths(); render() });
};
$('tCancel').onclick = () => $('dlgTx').close();
$('fab').onclick = () => openTx();

/* ---------- importazione estratto conto ---------- */
const RULES = [
  ['Casa', /affitto|locazione|condomin|enel|plenitude|\ba2a\b|\bhera\b|\biren\b|bolletta|\bluce\b|\bgas\b|\bacqua\b|mutuo|\btim\b|vodafone|windtre|fastweb|iliad/],
  ['Spesa', /conad|\bcoop\b|esselunga|carrefour|lidl|eurospin|despar|\bmd\b|penny|\baldi\b|supermerc|\bpam\b|famila|sigma|iper\b/],
  ['Trasporti', /trenitalia|italo|benzina|carburant|\bq8\b|\bip\b|tamoil|autostrad|telepass|\batm\b|uber|taxi|atac|parcheggio|eni station/],
  ['Ristoranti', /ristorant|pizzeria|trattoria|osteria|mcdonald|burger|sushi|deliveroo|glovo|just ?eat|caff[eè]|\bbar\b/],
  ['Svago', /cinema|teatro|steam|playstation|nintendo|concert|ticketone|booking|airbnb|ryanair|easyjet|museo/],
  ['Salute', /farmacia|medic|clinica|ospedale|dentist|analisi|ottic|\bdott/]
];
const SUBRE = /netflix|spotify|disney|dazn|icloud|apple\.com\/bill|google one|youtube|palestra|adobe|openai|chatgpt|anthropic|audible|prime ?video|amzn digital|now ?tv/i;
const catOut = d => { d = d.toLowerCase(); for (const [c, r] of RULES) if (r.test(d)) return c; return 'Altro' };
const catIn = d => /stipendio|emolument|retribuz|salary/i.test(d) ? 'Stipendio' : 'Extra';
function cleanDesc(s) {
  s = String(s).replace(/\s+/g, ' ').trim();
  s = s.replace(/^Bonifico.*disposto da.*/i, 'Bonifico ricevuto').replace(/^Stipendio O Pensione.*/i, 'Stipendio');
  s = s.replace(/^Addebito diretto disposto a favore di\s*/i, 'Addebito ').replace(/\s*MANDATO.*$/i, '');
  return s.slice(0, 60);
}
function catFor(r) {
  if (r.type === 'out' && SUBRE.test(r.desc)) return 'Abbonamenti';
  if (r.bank) return r.bank;
  return r.type === 'in' ? catIn(r.desc) : catOut(r.desc);
}
function pDate(v) {
  if (v instanceof Date && !isNaN(v)) return iso(new Date(v.getTime() + 432e5));
  if (typeof v === 'number' && v > 20000 && v < 80000) { const o = XLSX.SSF.parse_date_code(v); return o.y + '-' + pad(o.m) + '-' + pad(o.d) }
  if (typeof v === 'string') {
    let m = v.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = v.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + pad(+m[2]) + '-' + pad(+m[1]) }
  }
  return null;
}
function pAmt(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[€\s\u00a0]|eur/gi, ''); if (!s || !/\d/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /-$/.test(s); s = s.replace(/[()]/g, '').replace(/-$/, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.'); else if (s.includes(',')) s = s.replace(',', '.');
  const n = parseFloat(s); return isNaN(n) ? null : (neg ? -Math.abs(n) : n);
}
function parseSheet(rows) {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const h = rows[i].map(c => String(c).trim().toLowerCase());
    const dc = h.findIndex(c => /^data/.test(c)), ac = h.findIndex(c => /^importo/.test(c));
    const dare = h.findIndex(c => /^(dare|uscite|addebit)/.test(c)), avere = h.findIndex(c => /^(avere|entrate|accredit)/.test(c));
    if (dc < 0 || (ac < 0 && dare < 0 && avere < 0)) continue;
    let dcs = h.map((c, j) => /^operazione/.test(c) ? j : -1).filter(j => j >= 0);
    if (!dcs.length) dcs = h.map((c, j) => /descrizione|dettagli|causale/.test(c) ? j : -1).filter(j => j >= 0);
    const cc = h.findIndex(c => /^categoria/.test(c)), out = [];
    for (const r of rows.slice(i + 1)) {
      const date = pDate(r[dc]); if (!date) continue;
      let amt = null;
      if (ac >= 0) amt = pAmt(r[ac]); else { const a = dare >= 0 ? pAmt(r[dare]) : null, b = avere >= 0 ? pAmt(r[avere]) : null; if (a) amt = -Math.abs(a); else if (b) amt = Math.abs(b) }
      if (!amt) continue;
      out.push({ date, desc: cleanDesc(dcs.map(j => String(r[j]).trim()).filter(Boolean).join(' ')) || 'Movimento', bank: cc >= 0 ? String(r[cc]).trim() : '', amt: Math.abs(Math.round(amt * 100) / 100), type: amt < 0 ? 'out' : 'in' });
    }
    return out;
  }
  return null;
}
const normKey = d => d.toLowerCase().replace(/[^a-zà-ù ]/g, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 3).join(' ');
function detectSubs() {
  const g = {};
  S.tx.forEach(t => { if (t.type === 'out' && !t.skip) { const n = normKey(t.desc); if (n) (g[n + '|' + t.amt.toFixed(2)] = g[n + '|' + t.amt.toFixed(2)] || []).push(t) } });
  const per = {}; Object.keys(g).forEach(k => { const n = k.split('|')[0]; per[n] = (per[n] || 0) + 1 });
  let added = 0;
  for (const k in g) {
    const L = g[k], [n, amt] = k.split('|'), ms = new Set(L.map(t => mkey(t.date)));
    const kw = L.every(t => t.cat === 'Abbonamenti');
    const stable = ms.size >= 3 && +amt < 100 && L.every(t => ['Altro', 'Altre uscite', 'Addebiti vari'].includes(t.cat));
    if (!kw && !stable) continue;
    L.forEach(t => t.cat = 'Abbonamenti');
    if (S.subs.some(s => normKey(s.name) === n && Math.abs(s.cost - (+amt)) < .01)) continue;
    const lt = L.reduce((a, b) => a.date > b.date ? a : b), d = new Date(lt.date + 'T00:00:00'); d.setMonth(d.getMonth() + 1);
    S.subs.push({ id: S.subId++, name: lt.desc.slice(0, 28) + (per[n] > 1 ? ' (' + (+amt).toFixed(2).replace('.', ',') + ' €)' : ''), cost: +amt, cycle: 'm', next: iso(d), active: true }); added++;
  }
  return added;
}
async function importFile(f) {
  if (!window.XLSX) { msg('Il lettore di Excel non è ancora pronto. Riprova tra un attimo.'); return }
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
    let rows = null;
    for (const n of wb.SheetNames) { rows = parseSheet(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })); if (rows) break }
    if (!rows) { msg("Non trovo le colonne Data e Importo. Controlla che sia l'elenco movimenti della banca."); return }
    if (!rows.length) { msg('Il file non contiene movimenti leggibili.'); return }
    const before = JSON.stringify(S);
    if (S.sample) { S.tx = []; S.subs = []; delete S.sample }
    const have = {}; S.tx.forEach(t => { const k = [t.date, t.type, t.amt, t.desc.toLowerCase()].join('|'); have[k] = (have[k] || 0) + 1 });
    let n = 0, dup = 0;
    rows.forEach(r => {
      const k = [r.date, r.type, r.amt, r.desc.toLowerCase()].join('|');
      if (have[k] > 0) { have[k]--; dup++; return }
      S.tx.push({ id: S.nextId++, date: r.date, desc: r.desc, cat: catFor(r), amt: r.amt, type: r.type }); n++;
    });
    const subs = detectSubs();
    cur = mkey(rows.reduce((a, b) => a.date > b.date ? a : b).date);
    save(); buildMonths(); render(); $('dlgMenu').open && $('dlgMenu').close();
    const text = `Importati ${n} movimenti${dup ? `, ${dup} già presenti saltati` : ''}${subs ? `, ${subs} abbonamenti riconosciuti` : ''}`;
    msg(text + '.', true); toast(text, 'Annulla', () => { S = JSON.parse(before); save(); buildMonths(); render() });
  } catch (e) { msg('Non riesco a leggere questo file. Prova a salvarlo di nuovo come .xlsx o .csv.') }
}
document.addEventListener('click', e => { if (e.target.closest('[data-import]')) $('file').click() });
$('file').onchange = e => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = '' };
const dz = $('drop');
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over') }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over') }));
document.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) importFile(f) });

/* ---------- backup, esempio, cancella ---------- */
function replaceState(ns, text) {
  const prev = S; S = ns; save(); cur = ''; buildMonths(); render(); toast(text, 'Annulla', () => { S = prev; save(); cur = ''; buildMonths(); render() });
}
async function exportBackup() {
  const blob = new Blob([JSON.stringify(S)], { type: 'application/json' }), name = 'finanze-backup-' + TODAY + '.json';
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Backup finanze' }); return }
  } catch (e) { if (e && e.name === 'AbortError') return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Backup scaricato');
}
$('bkExport').onclick = exportBackup;
$('bkImport').onclick = () => $('restoreFile').click();
$('restoreFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); if (!j || !Array.isArray(j.tx)) throw 0;
    $('dlgMenu').close(); replaceState({ ...blank(), ...j, subs: j.subs || [] }, 'Backup ripristinato');
  } catch (err) { toast('Questo file non è un backup valido') }
};
function sample() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, tx = []; let id = 1;
  const add = (date, desc, cat, amt, type) => { if (date <= TODAY) tx.push({ id: id++, date, desc, cat, amt: Math.round(amt * 100) / 100, type }) };
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const k = iso(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7);
    add(k + '-10', 'Stipendio', 'Stipendio', 2150, 'in'); if (rnd() > .55) add(k + '-20', 'Lavoro extra', 'Extra', 150 + Math.round(rnd() * 250), 'in');
    add(k + '-03', 'Affitto', 'Casa', 680, 'out'); add(k + '-12', 'Luce e gas', 'Casa', 70 + rnd() * 60, 'out');
    for (let w = 0; w < 4; w++) add(k + '-' + pad(4 + w * 7), 'Spesa supermercato', 'Spesa', 55 + rnd() * 45, 'out');
    add(k + '-08', 'Abbonamento treno', 'Trasporti', 45, 'out'); add(k + '-15', 'Benzina', 'Trasporti', 40 + rnd() * 30, 'out');
    add(k + '-14', 'Cena fuori', 'Ristoranti', 35 + rnd() * 40, 'out'); add(k + '-17', 'Cinema e uscite', 'Svago', 20 + rnd() * 60, 'out');
    add(k + '-13', 'Netflix', 'Abbonamenti', 13.99, 'out'); add(k + '-02', 'Spotify', 'Abbonamenti', 10.99, 'out');
  }
  const nx = day => { let d = new Date(now.getFullYear(), now.getMonth(), day); if (iso(d) < TODAY) d = new Date(now.getFullYear(), now.getMonth() + 1, day); return iso(d) };
  return { v: 2, sample: true, tx, nextId: id, goal: 400, subId: 3, subs: [{ id: 1, name: 'Netflix', cost: 13.99, cycle: 'm', next: nx(13), active: true }, { id: 2, name: 'Spotify', cost: 10.99, cycle: 'm', next: nx(2), active: true }] };
}
const loadDemo = () => { $('dlgMenu').open && $('dlgMenu').close(); replaceState(sample(), 'Dati di esempio caricati') };
$('demo').onclick = loadDemo; $('demo2').onclick = loadDemo;
let wipeT;
$('wipe').onclick = () => {
  const b = $('wipe');
  if (b.dataset.armed) { clearTimeout(wipeT); delete b.dataset.armed; b.textContent = 'Cancella tutti i dati'; $('dlgMenu').close(); replaceState(blank(), 'Dati cancellati'); return }
  b.dataset.armed = 1; b.textContent = 'Tocca di nuovo per confermare'; wipeT = setTimeout(() => { delete b.dataset.armed; b.textContent = 'Cancella tutti i dati' }, 4000);
};
$('menuBtn').onclick = () => {
  $('stats').textContent = `${S.tx.length} movimenti e ${S.subs.length} abbonamenti salvati su questo dispositivo. Esporta un backup ogni tanto: se cancelli i dati del browser, li perdi.`;
  $('dlgMenu').showModal();
};
$('menuClose').onclick = () => $('dlgMenu').close();
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close() }));

/* ---------- interazioni ---------- */
$('month').onchange = e => setMonth(e.target.value);
$('prev').onclick = () => { const ks = allMonths(), i = ks.indexOf(cur); if (i < ks.length - 1) setMonth(ks[i + 1]) };
$('next').onclick = () => { const ks = allMonths(), i = ks.indexOf(cur); if (i > 0) setMonth(ks[i - 1]) };
$('q').oninput = e => { query = e.target.value; renderTx() };
$('chip').onclick = () => { catFilter = ''; renderCats(); renderTx() };
$('subForm').onsubmit = e => {
  e.preventDefault();
  S.subs.push({ id: S.subId++, name: $('sName').value.trim(), cost: +$('sCost').value, cycle: $('sCycle').value, next: $('sDate').value, active: true });
  $('sName').value = ''; $('sCost').value = ''; save(); render(); toast('Abbonamento aggiunto');
};
$('goal').onchange = e => { S.goal = +e.target.value || 0; save(); renderGoal() };
document.addEventListener('click', e => {
  const row = e.target.closest('.tx-row'), c = e.target.closest('.cat'), ds = e.target.closest('[data-delsub]'), g = e.target.closest('#flow g[data-m]');
  if (row) openTx(+row.dataset.id);
  if (c) { catFilter = catFilter === c.dataset.cat ? '' : c.dataset.cat; renderCats(); renderTx(); if (catFilter) $('tx').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }) }
  if (g) setMonth(g.dataset.m);
  if (ds) { const s = S.subs.find(x => x.id == ds.dataset.delsub); S.subs = S.subs.filter(x => x !== s); save(); render(); toast('Abbonamento eliminato', 'Annulla', () => { S.subs.push(s); save(); render() }) }
});
document.addEventListener('keydown', e => { const g = e.target.closest && e.target.closest('#flow g[data-m]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setMonth(g.dataset.m) } });
document.addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.sub; if (id) { S.subs.find(x => x.id == id).active = e.target.checked; save(); renderSubs() } });

/* ---------- avvio ---------- */
$('today').textContent = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
$('sDate').value = TODAY;
const isiOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
let iosDismissed = false; try { iosDismissed = !!localStorage.getItem('finanze-ios-hint') } catch (e) { }
$('ios').hidden = !(isiOS && !standalone && !iosDismissed);
$('iosX').onclick = () => { $('ios').hidden = true; try { localStorage.setItem('finanze-ios-hint', '1') } catch (e) { } };
cur = mkey(latestDate());
buildMonths(); render();
document.querySelectorAll('.card').forEach((c, i) => c.style.setProperty('--i', Math.min(i, 8)));
if (!reduce) { document.body.classList.add('boot'); setTimeout(() => document.body.classList.remove('boot'), 1400) }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
