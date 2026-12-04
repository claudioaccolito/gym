import { db, replaceAll, deleteExercise } from './db.js';

/* ---------- utilità ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDay = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const fmtShort = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };
const round = (n) => Math.round(n * 100) / 100;
const fmtNum = (n) => round(n).toLocaleString('it-IT');
const fmtKg = (n) => (n == null || n === '' || Number.isNaN(n) ? '—' : `${fmtNum(n)} kg`);
const dayNum = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };

const KINDS = {
  machine: { label: 'Macchina', hint: 'kg della piastra' },
  dumbbell: { label: 'Manubri', hint: 'kg di UN manubrio' },
  barbell: { label: 'Bilanciere', hint: 'totale, barra compresa' },
  bodyweight: { label: 'Corpo libero', hint: 'solo ripetizioni' },
};

// Scheda di rodaggio di partenza: [nome, tipo, ripetizioni, incremento kg]
const DEFAULTS = [
  ['Chest press', 'machine', 10, 5],
  ['Lat machine – presa larga', 'machine', 10, 5],
  ['Leg extension', 'machine', 10, 5],
  ['Curl Scott', 'barbell', 10, 2.5],
  ['Panca piana manubri', 'dumbbell', 10, 2],
  ['Curl manubri in piedi', 'dumbbell', 10, 1],
  ['Crunch', 'bodyweight', 10, 0],
  ['Tocco talloni', 'bodyweight', 20, 0],
  ['Pectoral machine', 'machine', 10, 5],
];

const TITLES = { today: 'Oggi', history: 'Storico', plan: 'Scheda', data: 'Dati' };

const state = {
  tab: 'today',
  exercises: [],
  logs: [],
  settings: { startDate: isoDay(), restSec: 90, lastBackup: null },
  histEx: null,
};

const view = $('#view');

/* ---------- dati ---------- */
async function load() {
  state.exercises = (await db.all('exercises')).sort((a, b) => a.order - b.order);
  state.logs = await db.all('logs');
  const s = await db.get('meta', 'settings');
  if (s) Object.assign(state.settings, s.value);
}

const saveSettings = () => db.put('meta', { key: 'settings', value: { ...state.settings } });

async function seed() {
  for (const [i, [name, kind, reps, step]] of DEFAULTS.entries()) {
    await db.put('exercises', { id: uid(), name, kind, reps, sets: 3, step, setup: '', order: i });
  }
  await db.put('meta', { key: 'seeded', value: true });
  await saveSettings();
}

const exById = (id) => state.exercises.find((e) => e.id === id);
const logsOf = (id) => state.logs
  .filter((l) => l.exId === id)
  .sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
const todayLog = (id) => state.logs.find((l) => l.exId === id && l.date === isoDay());

// Esito di una seduta rispetto all'obiettivo dell'esercizio
function verdict(ex, log) {
  if (!log) return 'new';
  const hit = log.reps.length >= ex.sets && log.reps.every((r) => Number(r) >= ex.reps);
  if (ex.kind === 'bodyweight') return hit ? 'done' : 'cont';
  return hit ? 'up' : 'keep';
}
const VERDICTS = {
  new: ['Da iniziare', 'muted'],
  up: ['↑ Aumenta', 'up'],
  keep: ['= Mantieni', 'keep'],
  done: ['✓ Obiettivo', 'up'],
  cont: ['= Continua', 'keep'],
};

/* ---------- navigazione ---------- */
function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  render();
  window.scrollTo(0, 0);
}

function render() {
  $('#title').textContent = TITLES[state.tab];
  $('#subtitle').textContent = '';
  ({ today: renderToday, history: renderHistory, plan: renderPlan, data: renderData })[state.tab]();
}

/* ---------- Oggi ---------- */
function backupBanner() {
  if (state.logs.length < 5) return '';
  const last = state.settings.lastBackup ? new Date(state.settings.lastBackup) : null;
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  if (days !== null && days < 14) return '';
  const msg = last ? `Ultimo backup ${days} giorni fa.` : 'Non hai ancora fatto un backup.';
  return `<button type="button" class="banner" data-goto="data">💾 ${msg} Tocca per esportare.</button>`;
}

function renderToday() {
  const done = state.exercises.filter((e) => todayLog(e.id)).length;
  $('#subtitle').textContent = `${fmtDay(isoDay())} · ${done}/${state.exercises.length}`;
  if (!state.exercises.length) {
    view.innerHTML = '<p class="empty">Nessun esercizio. Aggiungili dalla scheda.</p>';
    return;
  }
  view.innerHTML = `
    ${backupBanner()}
    <ul class="list">
      ${state.exercises.map((ex) => {
        const logs = logsOf(ex.id);
        const last = logs[logs.length - 1];
        const t = todayLog(ex.id);
        const [label, cls] = t ? ['✓ Fatto', 'done'] : VERDICTS[verdict(ex, last)];
        const meta = ex.kind === 'bodyweight'
          ? `${ex.sets}×${ex.reps} · corpo libero`
          : `${ex.sets}×${ex.reps} · ultimo ${fmtKg(last?.kg)}`;
        return `<li><button type="button" class="card ${t ? 'is-done' : ''}" data-log="${ex.id}">
          <span class="card-main"><span class="name">${esc(ex.name)}</span><span class="meta">${meta}</span></span>
          <span class="badge ${cls}">${label}</span>
        </button></li>`;
      }).join('')}
    </ul>
    <button type="button" class="primary wide" data-rest>⏱ Avvia recupero (${state.settings.restSec}s)</button>`;
}

function stepper(name, value, inc, attrs = '') {
  return `<div class="stepper">
    <button type="button" data-step="${name}" data-d="-1" aria-label="Diminuisci">−</button>
    <input name="${name}" type="number" min="0" data-inc="${inc}" value="${value ?? ''}" ${attrs}>
    <button type="button" data-step="${name}" data-d="1" aria-label="Aumenta">+</button>
  </div>`;
}

function openLog(exId) {
  const ex = exById(exId);
  const existing = todayLog(exId);
  const prev = logsOf(exId).filter((l) => l !== existing).pop();
  const bw = ex.kind === 'bodyweight';
  const prevVerdict = verdict(ex, prev);

  let kg = '';
  if (existing) kg = existing.kg ?? '';
  else if (prev && prev.kg != null) kg = prevVerdict === 'up' ? round(prev.kg + Number(ex.step || 0)) : prev.kg;

  const reps = existing ? existing.reps : Array(ex.sets).fill(ex.reps);
  const rpe = existing?.rpe ?? 7;

  const prevLine = prev
    ? `<p class="prev">Ultima volta (${fmtShort(prev.date)}): ${bw ? '' : fmtKg(prev.kg) + ' · '}${prev.reps.join('·')} rip
        ${!existing && prevVerdict === 'up' ? `<br><strong>Hai completato tutto: proposto +${fmtNum(ex.step)} kg.</strong>` : ''}</p>`
    : '<p class="prev">Prima volta: scegli un peso con cui arrivi a fine serie con 2–3 ripetizioni di riserva.</p>';

  openDialog(`
    <h2>${esc(ex.name)}</h2>
    <p class="meta">${KINDS[ex.kind].label} · obiettivo ${ex.sets}×${ex.reps}${ex.setup ? ` · ${esc(ex.setup)}` : ''}</p>
    ${prevLine}
    ${bw ? '' : `<label class="field"><span>Peso <small>(${KINDS[ex.kind].hint})</small></span>
      ${stepper('kg', kg, ex.step > 0 ? ex.step : 1, 'step="0.25" inputmode="decimal"')}</label>`}
    <div class="sets">
      ${reps.map((r, i) => `<label class="field"><span>Serie ${i + 1}</span>${stepper('r' + i, r, 1, 'inputmode="numeric"')}</label>`).join('')}
    </div>
    <label class="field"><span>Fatica <output name="rpeOut">${rpe}</output>/10</span>
      <input type="range" name="rpe" min="1" max="10" value="${rpe}"></label>
    <label class="field"><span>Note</span><input name="note" type="text" value="${esc(existing?.note)}" placeholder="es. sedile 4, fastidio spalla…"></label>
    <div class="actions">
      <button type="button" class="ghost" data-act="rest">⏱ Recupero</button>
      ${existing ? '<button type="button" class="danger" data-act="del">Elimina</button>' : ''}
      <span class="spacer"></span>
      <button value="cancel" formnovalidate class="ghost">Annulla</button>
      <button value="save" class="primary">Salva</button>
    </div>`, {
    input: (e) => { if (e.target.name === 'rpe') $('#dlg-form').elements.rpeOut.value = e.target.value; },
    rest: () => startRest(),
    del: async () => {
      if (!confirm('Eliminare la registrazione di oggi?')) return;
      await db.del('logs', existing.id);
      await load(); closeDialog(); render(); toast('Eliminato');
    },
    save: async (fd) => {
      const log = existing ? { ...existing } : { id: uid(), exId, date: isoDay(), ts: Date.now() };
      log.reps = reps.map((_, i) => Math.max(0, Number(fd.get('r' + i)) || 0));
      log.kg = bw || fd.get('kg') === '' ? null : round(Number(fd.get('kg')));
      log.rpe = Number(fd.get('rpe'));
      log.note = String(fd.get('note') || '').trim();
      await db.put('logs', log);
      await load(); render(); toast('Salvato');
    },
  });
}

/* ---------- Storico ---------- */
function chart(points, unit) {
  if (points.length < 2) return '<p class="hint">Il grafico compare dal secondo allenamento.</p>';
  const W = 320, H = 150, L = 34, R = 12, T = 12, B = 26;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v) => H - B - ((v - min) * (H - T - B)) / (max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Andamento ${unit}">
    <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="axis"/>
    <text x="${L - 6}" y="${y(max) + 4}" text-anchor="end">${fmtNum(max)}</text>
    <text x="${L - 6}" y="${y(min) + 4}" text-anchor="end">${fmtNum(min)}</text>
    <path d="${d}" class="line"/>
    ${points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.5" class="dot"/>`).join('')}
    <text x="${L}" y="${H - 8}">${fmtShort(points[0].date)}</text>
    <text x="${W - R}" y="${H - 8}" text-anchor="end">${fmtShort(points[points.length - 1].date)}</text>
  </svg>`;
}

function weekTable() {
  const start = dayNum(state.settings.startDate);
  const rows = state.exercises.filter((e) => e.kind !== 'bodyweight').map((ex) => {
    const cells = [1, 2, 3].map((w) => {
      const kgs = logsOf(ex.id)
        .filter((l) => l.kg != null && Math.floor((dayNum(l.date) - start) / 7) + 1 === w)
        .map((l) => l.kg);
      return kgs.length ? fmtNum(Math.max(...kgs)) : '';
    });
    return `<tr><th scope="row">${esc(ex.name)}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  }).join('');
  return `<h3>Per la scheda cartacea</h3>
    <p class="hint">Peso massimo per settimana, dal ${fmtDay(state.settings.startDate)}.</p>
    <table class="weeks"><thead><tr><th></th><th>Sett. 1</th><th>Sett. 2</th><th>Sett. 3</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderHistory() {
  if (!state.exercises.length) { view.innerHTML = '<p class="empty">Nessun esercizio.</p>'; return; }
  if (!exById(state.histEx)) {
    state.histEx = (state.exercises.find((e) => logsOf(e.id).length) || state.exercises[0]).id;
  }
  const ex = exById(state.histEx);
  const logs = logsOf(ex.id);
  const bw = ex.kind === 'bodyweight';
  const points = logs
    .filter((l) => bw || l.kg != null)
    .map((l) => ({ date: l.date, y: bw ? l.reps.reduce((a, b) => a + Number(b), 0) : l.kg }));

  view.innerHTML = `
    <div class="chips">${state.exercises.map((e) => `<button type="button" class="chip" data-hist="${e.id}" ${e.id === ex.id ? 'aria-pressed="true"' : ''}>${esc(e.name)}</button>`).join('')}</div>
    <section class="panel">
      <h3>${esc(ex.name)} <small>${bw ? 'ripetizioni totali' : 'kg'}</small></h3>
      ${chart(points, bw ? 'ripetizioni' : 'kg')}
    </section>
    ${logs.length ? `<ul class="log-list">${logs.slice().reverse().map((l) => `
      <li><span class="d">${fmtDay(l.date)}</span>
        <span class="v">${bw ? '' : `<strong>${fmtKg(l.kg)}</strong> · `}${l.reps.join('·')}${l.rpe ? ` · fatica ${l.rpe}` : ''}${l.note ? `<br><small>${esc(l.note)}</small>` : ''}</span>
        <button type="button" class="icon" data-dellog="${l.id}" aria-label="Elimina">🗑</button></li>`).join('')}</ul>`
      : '<p class="empty">Ancora nessuna registrazione per questo esercizio.</p>'}
    <section class="panel">${weekTable()}</section>`;
}

/* ---------- Scheda ---------- */
function renderPlan() {
  view.innerHTML = `
    <section class="panel">
      <label class="field row"><span>Data inizio scheda</span><input type="date" id="set-start" value="${state.settings.startDate}"></label>
      <label class="field row"><span>Recupero (secondi)</span><input type="number" id="set-rest" min="15" step="15" inputmode="numeric" value="${state.settings.restSec}"></label>
    </section>
    <ul class="list">
      ${state.exercises.map((ex, i) => `<li class="plan-row">
        <button type="button" class="card" data-edit="${ex.id}">
          <span class="card-main"><span class="name">${esc(ex.name)}</span>
          <span class="meta">${ex.sets}×${ex.reps} · ${KINDS[ex.kind].label}${ex.step ? ` · +${fmtNum(ex.step)} kg` : ''}${ex.setup ? ` · ${esc(ex.setup)}` : ''}</span></span>
        </button>
        <span class="move">
          <button type="button" class="icon" data-move="${ex.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Sposta su">▲</button>
          <button type="button" class="icon" data-move="${ex.id}" data-d="1" ${i === state.exercises.length - 1 ? 'disabled' : ''} aria-label="Sposta giù">▼</button>
        </span>
      </li>`).join('')}
    </ul>
    <button type="button" class="primary wide" data-edit="">＋ Aggiungi esercizio</button>`;
}

function openExercise(id) {
  const ex = exById(id) || { id: null, name: '', kind: 'machine', reps: 10, sets: 3, step: 5, setup: '' };
  const n = id ? logsOf(id).length : 0;
  openDialog(`
    <h2>${id ? 'Modifica esercizio' : 'Nuovo esercizio'}</h2>
    <label class="field"><span>Nome</span><input name="name" required value="${esc(ex.name)}"></label>
    <label class="field"><span>Tipo di carico</span><select name="kind">
      ${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === ex.kind ? 'selected' : ''}>${v.label} – ${v.hint}</option>`).join('')}
    </select></label>
    <div class="sets two">
      <label class="field"><span>Serie</span><input name="sets" type="number" min="1" max="10" required inputmode="numeric" value="${ex.sets}"></label>
      <label class="field"><span>Ripetizioni</span><input name="reps" type="number" min="1" max="100" required inputmode="numeric" value="${ex.reps}"></label>
    </div>
    <label class="field"><span>Incremento quando aumenti (kg)</span><input name="step" type="number" min="0" step="0.25" inputmode="decimal" value="${ex.step}"></label>
    <label class="field"><span>Regolazioni macchina</span><input name="setup" value="${esc(ex.setup)}" placeholder="es. sedile 4, schienale 2"></label>
    <div class="actions">
      ${id ? '<button type="button" class="danger" data-act="del">Elimina</button>' : ''}
      <span class="spacer"></span>
      <button value="cancel" formnovalidate class="ghost">Annulla</button>
      <button value="save" class="primary">Salva</button>
    </div>`, {
    del: async () => {
      const msg = n ? `Eliminare "${ex.name}" e le sue ${n} registrazioni?` : `Eliminare "${ex.name}"?`;
      if (!confirm(msg)) return;
      await deleteExercise(id, logsOf(id).map((l) => l.id));
      await load(); closeDialog(); render(); toast('Esercizio eliminato');
    },
    save: async (fd) => {
      const kind = fd.get('kind');
      const item = {
        ...ex,
        id: ex.id || uid(),
        name: String(fd.get('name')).trim(),
        kind,
        sets: Math.max(1, Number(fd.get('sets')) || 3),
        reps: Math.max(1, Number(fd.get('reps')) || 10),
        step: kind === 'bodyweight' ? 0 : Math.max(0, Number(fd.get('step')) || 0),
        setup: String(fd.get('setup') || '').trim(),
        order: ex.id ? ex.order : Math.max(-1, ...state.exercises.map((e) => e.order)) + 1,
      };
      if (!item.name) return false;
      await db.put('exercises', item);
      await load(); render(); toast('Salvato');
    },
  });
}

async function moveExercise(id, d) {
  const i = state.exercises.findIndex((e) => e.id === id);
  const j = i + d;
  if (j < 0 || j >= state.exercises.length) return;
  const a = state.exercises[i], b = state.exercises[j];
  [a.order, b.order] = [b.order, a.order];
  await db.put('exercises', a);
  await db.put('exercises', b);
  await load(); render();
}

/* ---------- Dati ---------- */
async function renderData() {
  const persisted = await navigator.storage?.persisted?.();
  const est = await navigator.storage?.estimate?.();
  const last = state.settings.lastBackup ? new Date(state.settings.lastBackup).toLocaleString('it-IT') : 'mai';
  view.innerHTML = `
    <section class="panel">
      <h3>🔒 Dove sono i tuoi dati</h3>
      <p>Solo in questo browser, su questo dispositivo. Nessun server, nessun account: GitHub ospita solo il codice dell'app.</p>
      <p class="hint">Archiviazione protetta: <strong>${persisted ? 'sì ✓' : 'no'}</strong>${est?.usage != null ? ` · ${(est.usage / 1024).toFixed(0)} KB usati` : ''}</p>
      ${persisted ? '' : '<p class="hint">Senza protezione il browser potrebbe cancellare i dati se lo spazio scarseggia. Installare l\'app sulla schermata Home di solito la attiva.</p><button type="button" class="ghost" data-persist>Richiedi protezione</button>'}
    </section>
    <section class="panel">
      <h3>💾 Backup</h3>
      <p>${state.logs.length} registrazioni · ${state.exercises.length} esercizi<br><span class="hint">Ultimo backup: ${last}</span></p>
      <p class="hint">Se cancelli i dati del browser o disinstalli l'app, i dati si perdono. Esporta un backup ogni tanto.</p>
      <div class="actions">
        <button type="button" class="primary" data-export>Esporta backup</button>
        <label class="ghost button">Importa…<input type="file" accept="application/json,.json" id="import" hidden></label>
      </div>
    </section>
    <section class="panel">
      <h3>Zona pericolosa</h3>
      <button type="button" class="danger" data-reset>Cancella tutto e ripristina la scheda iniziale</button>
    </section>
    <p class="hint center">Gym · v1</p>`;
}

async function exportData() {
  const data = {
    app: 'gym', version: 1, exportedAt: new Date().toISOString(),
    exercises: state.exercises, logs: state.logs, settings: { ...state.settings, lastBackup: null },
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gym-backup-${isoDay()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  state.settings.lastBackup = new Date().toISOString();
  await saveSettings();
  render();
  toast('Backup esportato');
}

async function importData(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('File non valido'); return; }
  if (data?.app !== 'gym' || !Array.isArray(data.exercises) || !Array.isArray(data.logs)) {
    toast('Questo non è un backup di Gym'); return;
  }
  if (!confirm(`Sostituire i dati attuali con il backup (${data.logs.length} registrazioni, ${data.exercises.length} esercizi)?`)) return;
  const settings = { ...state.settings, ...(data.settings || {}), lastBackup: new Date().toISOString() };
  await replaceAll({
    exercises: data.exercises,
    logs: data.logs,
    meta: [{ key: 'seeded', value: true }, { key: 'settings', value: settings }],
  });
  await load(); render(); toast('Backup importato');
}

async function resetAll() {
  if (!confirm('Cancellare tutte le registrazioni e ripristinare la scheda iniziale? Non si può annullare.')) return;
  await replaceAll({});
  state.settings = { startDate: isoDay(), restSec: 90, lastBackup: null };
  await seed(); await load(); render(); toast('Dati cancellati');
}

/* ---------- timer di recupero ---------- */
const timer = { end: 0, int: null, lock: null, audio: null };

function startRest(sec = state.settings.restSec) {
  try { timer.audio ??= new (window.AudioContext || window.webkitAudioContext)(); } catch { /* niente audio */ }
  timer.end = Date.now() + sec * 1000;
  $('#timer').hidden = false;
  clearInterval(timer.int);
  timer.int = setInterval(tick, 250);
  tick();
  navigator.wakeLock?.request('screen').then((l) => { timer.lock = l; }).catch(() => {});
}

function tick() {
  const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
  $('#timer-t').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
  if (left <= 0) stopRest(true);
}

function stopRest(finished) {
  clearInterval(timer.int);
  timer.int = null;
  timer.lock?.release().catch(() => {});
  timer.lock = null;
  if (!finished) { $('#timer').hidden = true; return; }
  navigator.vibrate?.([300, 150, 300]);
  beep();
  $('#timer-t').textContent = 'Vai!';
  setTimeout(() => { if (!timer.int) $('#timer').hidden = true; }, 3000);
}

function beep() {
  const ctx = timer.audio;
  if (!ctx) return;
  [0, 0.25].forEach((t) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ctx.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + t);
    o.stop(ctx.currentTime + t + 0.2);
  });
}

$('#timer').addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.timer;
  if (!v) return;
  if (v === 'stop') return stopRest(false);
  if (!timer.int) return startRest(Math.max(0, Number(v)));
  timer.end = Math.max(Date.now(), timer.end + Number(v) * 1000);
  tick();
});

/* ---------- dialog e toast ---------- */
const dlg = $('#dlg');
const form = $('#dlg-form');
let handlers = {};

function openDialog(html, h = {}) {
  form.innerHTML = html;
  handlers = h;
  dlg.showModal();
}
function closeDialog() { if (dlg.open) dlg.close(); }

form.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.step) {
    const inp = form.elements[b.dataset.step];
    const next = (Number(inp.value) || 0) + Number(b.dataset.d) * Number(inp.dataset.inc || 1);
    inp.value = Math.max(0, round(next));
    return;
  }
  if (b.dataset.act) handlers[b.dataset.act]?.(b);
});
form.addEventListener('input', (e) => handlers.input?.(e));
form.addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'save' || !handlers.save) return;
  e.preventDefault();
  const ok = await handlers.save(new FormData(form));
  if (ok !== false) closeDialog();
});
// tocco fuori dal riquadro = chiudi
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, 1800);
}

/* ---------- eventi della pagina ---------- */
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (b) setTab(b.dataset.tab);
});

view.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.log) openLog(d.log);
  else if ('rest' in d) startRest();
  else if (d.goto) setTab(d.goto);
  else if (d.hist) { state.histEx = d.hist; render(); }
  else if (d.dellog) {
    if (!confirm('Eliminare questa registrazione?')) return;
    await db.del('logs', d.dellog); await load(); render(); toast('Eliminato');
  }
  else if ('edit' in d) openExercise(d.edit || null);
  else if (d.move) moveExercise(d.move, Number(d.d));
  else if ('export' in d) exportData();
  else if ('reset' in d) resetAll();
  else if ('persist' in d) {
    const ok = await navigator.storage?.persist?.();
    toast(ok ? 'Protezione attiva' : 'Il browser non l\'ha concessa: installa l\'app e riprova');
    render();
  }
});

view.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'set-start' && t.value) { state.settings.startDate = t.value; await saveSettings(); toast('Salvato'); }
  if (t.id === 'set-rest') {
    state.settings.restSec = Math.min(600, Math.max(15, Number(t.value) || 90));
    t.value = state.settings.restSec;
    await saveSettings(); toast('Salvato');
  }
  if (t.id === 'import' && t.files[0]) { await importData(t.files[0]); t.value = ''; }
});

// Se l'app resta aperta oltre la mezzanotte, aggiorna "Oggi"
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.tab === 'today') render(); });

/* ---------- avvio ---------- */
async function init() {
  await load();
  if (!state.exercises.length && !(await db.get('meta', 'seeded'))) { await seed(); await load(); }
  render();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

init().catch((err) => {
  view.innerHTML = `<p class="empty">Impossibile aprire il database: ${esc(err?.message || err)}</p>`;
});
