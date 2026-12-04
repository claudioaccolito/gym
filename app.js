import { db, replaceAll, deleteExercise } from './db.js';
import { icon, ICON_KEYS } from './icons.js';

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
const buzz = (p = 12) => navigator.vibrate?.(p);
const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

const KINDS = {
  machine: { label: 'Macchina', hint: 'kg della piastra' },
  dumbbell: { label: 'Manubri', hint: 'kg di UN manubrio' },
  barbell: { label: 'Bilanciere', hint: 'totale, barra compresa' },
  bodyweight: { label: 'Corpo libero', hint: 'solo ripetizioni' },
};

const EFFORT = ['', 'Leggerissimo', 'Molto facile', 'Facile', 'Abbastanza facile', 'Medio', 'Impegnativo', 'Duro', 'Molto duro', 'Quasi al limite', 'Al limite'];

// Scheda di rodaggio di partenza
const DEFAULTS = [
  { name: 'Chest press', start: 20, kind: 'machine', reps: 10, step: 5, icon: 'chest-press', muscle: 'Petto · tricipiti',
    tips: ['Sedile regolato: maniglie all\'altezza del petto', 'Schiena e bacino contro lo schienale, spalle basse', 'Spingi in avanti senza bloccare i gomiti', 'Ritorna lentamente, sempre sotto controllo'] },
  { name: 'Lat machine – presa larga', start: 30, kind: 'machine', reps: 10, step: 5, icon: 'lat-machine', muscle: 'Dorso · bicipiti',
    tips: ['Presa larga e simmetrica, petto aperto', 'Tira la barra verso la parte alta del petto, gomiti verso il basso', 'Niente slanci col busto, mai dietro la nuca', 'Risali piano fino a braccia quasi tese'] },
  { name: 'Leg extension', start: 20, kind: 'machine', reps: 10, step: 5, icon: 'leg-extension', muscle: 'Quadricipiti',
    tips: ['Ginocchio allineato al perno, rullo sopra le caviglie', 'Schiena e bacino ben appoggiati', 'Estendi senza scatti e senza bloccare le ginocchia', 'Scendi lento mantenendo la tensione'] },
  { name: 'Curl Scott', start: 15, kind: 'barbell', reps: 10, step: 2.5, icon: 'curl-scott', muscle: 'Bicipiti',
    tips: ['Retro delle braccia ben appoggiato al cuscino', 'Spalle ferme, polsi in linea con gli avambracci', 'Fletti i gomiti senza staccare le braccia dal supporto', 'Scendi lento, controllando la parte finale'] },
  { name: 'Panca piana manubri', start: 10, kind: 'dumbbell', reps: 10, step: 2, icon: 'bench-press', muscle: 'Petto · spalle · tricipiti',
    tips: ['Piedi a terra, glutei e parte alta della schiena sulla panca', 'Scapole strette e basse, petto aperto', 'Scendi con i gomiti a 45–60° dal busto', 'Spingi su senza rimbalzare'] },
  { name: 'Curl manubri in piedi', start: 8, kind: 'dumbbell', reps: 10, step: 1, icon: 'curl-standing', muscle: 'Bicipiti',
    tips: ['Piedi stabili, addome leggermente attivo', 'Gomiti vicini ai fianchi, polsi neutri', 'Sali senza far oscillare schiena o spalle', 'Discesa lenta e completa'] },
  { name: 'Crunch', kind: 'bodyweight', reps: 10, step: 0, icon: 'crunch', muscle: 'Addome',
    tips: ['Ginocchia piegate, piedi a terra', 'Lascia lo spazio di un uovo tra mento e sterno', 'Sali espirando, senza tirare il collo con le mani', 'Scendi lentamente senza crollare'] },
  { name: 'Tocco talloni', kind: 'bodyweight', reps: 20, step: 0, icon: 'heel-touch', muscle: 'Addome · obliqui',
    tips: ['Sdraiato, ginocchia piegate e piedi a terra', 'Spalle leggermente sollevate da terra', 'Allunga una mano verso il tallone dello stesso lato, alternando', 'Collo rilassato, movimento dal fianco'] },
  { name: 'Pectoral machine', start: 20, kind: 'machine', reps: 10, step: 5, icon: 'pec-deck', muscle: 'Petto',
    tips: ['Sedile regolato: gomiti/maniglie all\'altezza del petto', 'Schiena aderente, spalle basse', 'Chiudi le braccia davanti al petto senza alzare le spalle', 'Riapri lento fino a un allungamento comodo'] },
];
const KIND_ICON = { machine: 'machine', dumbbell: 'dumbbell', barbell: 'barbell', bodyweight: 'bodyweight' };

const TITLES = { today: 'Oggi', history: 'Progressi', plan: 'Scheda', data: 'Dati' };

const state = {
  tab: 'today',
  exercises: [],
  logs: [],
  settings: { startDate: isoDay(), restSec: 90, autoRest: true, lastBackup: null },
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
  for (const [i, d] of DEFAULTS.entries()) {
    await db.put('exercises', { id: uid(), sets: 3, setup: '', order: i, ...d });
  }
  await db.put('meta', { key: 'seeded', value: true });
  await db.put('meta', { key: 'schema', value: 3 });
  await saveSettings();
}

// Aggiunge icona, muscoli e consigli agli esercizi creati dalla versione 1
async function migrate() {
  let changed = false;
  for (const ex of state.exercises) {
    if (ex.icon) continue;
    const d = DEFAULTS.find((x) => x.name === ex.name);
    Object.assign(ex, { icon: d?.icon || KIND_ICON[ex.kind], muscle: d?.muscle || '', tips: d?.tips || [] });
    await db.put('exercises', ex);
    changed = true;
  }
  // v3: peso di partenza indicativo per gli esercizi della scheda iniziale
  const v = (await db.get('meta', 'schema'))?.value || 1;
  if (v < 3) {
    for (const ex of state.exercises) {
      const d = DEFAULTS.find((x) => x.name === ex.name);
      if (d?.start && ex.start == null) { ex.start = d.start; await db.put('exercises', ex); changed = true; }
    }
    await db.put('meta', { key: 'schema', value: 3 });
  }
  if (changed) await load();
}

const exById = (id) => state.exercises.find((e) => e.id === id);
const logsOf = (id) => state.logs
  .filter((l) => l.exId === id)
  .sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
const todayLog = (id) => state.logs.find((l) => l.exId === id && l.date === isoDay());
const exIcon = (ex, cls) => icon(ex.icon || KIND_ICON[ex.kind], cls);

function verdict(ex, log) {
  if (!log) return 'new';
  const hit = log.reps.length >= ex.sets && log.reps.every((r) => Number(r) >= ex.reps);
  if (ex.kind === 'bodyweight') return hit ? 'done' : 'cont';
  return hit ? 'up' : 'keep';
}
const VERDICTS = {
  new: ['Nuovo', 'muted'],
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
  const msg = last ? `Ultimo backup ${days} giorni fa` : 'Nessun backup ancora';
  return `<button type="button" class="banner" data-goto="data"><span>💾</span><span><strong>${msg}</strong><br><small>Tocca per salvare una copia dei tuoi dati</small></span></button>`;
}

function hero() {
  const total = state.exercises.length;
  const done = state.exercises.filter((e) => todayLog(e.id)).length;
  const next = state.exercises.find((e) => !todayLog(e.id));
  const pct = total ? Math.round((done / total) * 100) : 0;
  const d = new Date();
  const when = `${WEEKDAYS[d.getDay()]} ${d.getDate()}/${pad(d.getMonth() + 1)}`;
  if (done === 0) {
    return `<section class="hero">
      <p class="hero-k">${esc(when)}</p>
      <h2>Pronto ad allenarti?</h2>
      <p class="hint">Prima 10–15 minuti di ellittica o tapis roulant per scaldarti.</p>
      ${next ? `<button type="button" class="primary wide big" data-log="${next.id}">Inizia: ${esc(next.name)}</button>` : ''}
    </section>`;
  }
  return `<section class="hero">
    <div class="hero-row">
      <div class="ring" style="--p:${pct}"><span>${done}/${total}</span></div>
      <div>
        <p class="hero-k">${esc(when)}</p>
        <h2>${next ? 'Avanti così!' : 'Allenamento completato 💪'}</h2>
        <p class="hint">${next ? `${total - done} esercizi rimasti` : 'Ottimo lavoro. Ricordati un po\' di stretching.'}</p>
      </div>
    </div>
    ${next ? `<button type="button" class="primary wide big" data-log="${next.id}">Prossimo: ${esc(next.name)}</button>` : ''}
  </section>`;
}

function renderToday() {
  if (!state.exercises.length) {
    view.innerHTML = '<p class="empty">Nessun esercizio. Aggiungili dalla scheda.</p>';
    return;
  }
  view.innerHTML = `
    ${backupBanner()}
    ${hero()}
    <ul class="list">
      ${state.exercises.map((ex) => {
        const logs = logsOf(ex.id);
        const last = logs[logs.length - 1];
        const t = todayLog(ex.id);
        const [label, cls] = VERDICTS[verdict(ex, last)];
        const info = ex.kind === 'bodyweight'
          ? `${ex.sets}×${ex.reps} · corpo libero`
          : `${ex.sets}×${ex.reps} · ${last?.kg != null ? fmtKg(last.kg) : ex.start ? `parti da ${fmtKg(ex.start)}` : 'peso da scegliere'}`;
        return `<li><button type="button" class="card ex ${t ? 'is-done' : ''}" data-log="${ex.id}">
          <span class="tile">${exIcon(ex)}${t ? '<span class="tick">✓</span>' : ''}</span>
          <span class="card-main">
            <span class="name">${esc(ex.name)}</span>
            ${ex.muscle ? `<span class="muscle">${esc(ex.muscle)}</span>` : ''}
            <span class="meta">${info}</span>
          </span>
          ${t ? '<span class="badge done">Fatto</span>' : `<span class="badge ${cls}">${label}</span>`}
        </button></li>`;
      }).join('')}
    </ul>
    <button type="button" class="ghost wide" data-rest>⏱ Timer di recupero (${state.settings.restSec}s)</button>`;
}

/* ---------- registrazione di un esercizio ---------- */
function stepper(name, value, inc, attrs = '') {
  return `<div class="stepper">
    <button type="button" data-step="${name}" data-d="-1" aria-label="Diminuisci">−</button>
    <input name="${name}" type="number" min="0" data-inc="${inc}" value="${value ?? ''}" ${attrs}>
    <button type="button" data-step="${name}" data-d="1" aria-label="Aumenta">+</button>
  </div>`;
}

function howTo(ex, open) {
  if (!ex.tips?.length) return '';
  return `<details class="howto" ${open ? 'open' : ''}>
    <summary>Come si esegue</summary>
    <ol>${ex.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
  </details>`;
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
  else if (!prev && !bw && ex.start) kg = ex.start;

  const reps = existing ? existing.reps : Array(ex.sets).fill(ex.reps);
  const rpe = existing?.rpe ?? 7;

  let prevBox;
  if (prev) {
    const tip = existing ? '' : prevVerdict === 'up'
      ? `<p class="tip up">Hai completato tutte le serie: prova con <strong>+${fmtNum(ex.step)} kg</strong>.</p>`
      : prevVerdict === 'keep' ? '<p class="tip keep">Resta su questo peso finché non completi tutte le serie.</p>' : '';
    prevBox = `<div class="prev"><span class="hint">Ultima volta · ${fmtShort(prev.date)}</span>
      <strong>${bw ? '' : fmtKg(prev.kg) + ' · '}${prev.reps.join(' · ')} rip</strong>${tip}</div>`;
  } else {
    prevBox = `<div class="prev"><span class="hint">Prima volta</span>
      <p class="tip">${bw ? 'Concentrati sulla tecnica, senza fretta.'
        : ex.start ? `Ti ho messo <strong>${fmtKg(ex.start)}</strong> come partenza prudente. Se la prima serie è troppo facile sali di ${fmtNum(ex.step || 1)} kg; se non arrivi a ${ex.reps} con buona tecnica, scendi.`
        : 'Scegli un peso con cui arrivi a fine serie avendone ancora 2–3 in riserva.'}</p></div>`;
  }

  openDialog(`
    <div class="sheet-head">
      <span class="tile big">${exIcon(ex)}</span>
      <div>
        <h2>${esc(ex.name)}</h2>
        <p class="meta">${ex.muscle ? esc(ex.muscle) + ' · ' : ''}${ex.sets}×${ex.reps}</p>
        ${ex.setup ? `<p class="setup">⚙︎ ${esc(ex.setup)}</p>` : ''}
      </div>
    </div>
    ${howTo(ex, !prev)}
    ${prevBox}
    ${bw ? '' : `<label class="field"><span>Peso <small>· ${KINDS[ex.kind].hint}</small></span>
      ${stepper('kg', kg, ex.step > 0 ? ex.step : 1, 'step="0.25" inputmode="decimal" placeholder="kg"')}</label>`}
    <div class="field"><span>Serie <small>· tocca ✓ quando finisci una serie</small></span>
      <ol class="setlist">
        ${reps.map((r, i) => `<li class="setrow ${existing ? 'ok' : ''}" data-set="${i}">
          <span class="setn">${i + 1}</span>
          ${stepper('r' + i, r, 1, 'inputmode="numeric" aria-label="Ripetizioni serie ' + (i + 1) + '"')}
          <button type="button" class="check" data-act="set" data-i="${i}" aria-label="Serie ${i + 1} fatta">✓</button>
        </li>`).join('')}
      </ol>
    </div>
    <label class="field"><span>Fatica: <output name="rpeOut">${rpe} · ${EFFORT[rpe]}</output></span>
      <input type="range" name="rpe" min="1" max="10" value="${rpe}"></label>
    <label class="field"><span>Note</span><input name="note" type="text" value="${esc(existing?.note)}" placeholder="es. sedile 4, fastidio alla spalla…"></label>
    <div class="sheet-foot">
      ${existing ? '<button type="button" class="icon danger-t" data-act="del" aria-label="Elimina">🗑</button>' : ''}
      <button value="cancel" formnovalidate class="ghost">Chiudi</button>
      <button value="save" class="primary grow">${existing ? 'Aggiorna' : 'Salva esercizio'}</button>
    </div>`, {
    input: (e) => {
      if (e.target.name === 'rpe') $('#dlg-form').elements.rpeOut.value = `${e.target.value} · ${EFFORT[e.target.value]}`;
    },
    set: (b) => {
      const row = b.closest('.setrow');
      const nowOk = !row.classList.contains('ok');
      row.classList.toggle('ok', nowOk);
      buzz(nowOk ? 20 : 8);
      if (!nowOk) return;
      const rows = [...form.querySelectorAll('.setrow')];
      const allDone = rows.every((r) => r.classList.contains('ok'));
      if (allDone) {
        stopRest(false);
        form.querySelector('button[value="save"]').classList.add('pulse');
      } else if (state.settings.autoRest) startRest();
    },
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
      await load(); render();
      buzz([15, 60, 15]);
      const v = verdict(ex, log);
      toast(v === 'up' ? 'Salvato · la prossima volta aumenta! 💪' : 'Salvato ✓');
    },
  });
}

/* ---------- Progressi ---------- */
function chart(points, unit) {
  if (points.length < 2) return '<p class="hint chart-empty">Il grafico compare dal secondo allenamento.</p>';
  const W = 320, H = 150, L = 34, R = 12, T = 12, B = 26;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v) => H - B - ((v - min) * (H - T - B)) / (max - min);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${H - B} L${L},${H - B} Z`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Andamento ${unit}">
    <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="axis"/>
    <path d="${area}" class="area"/>
    <text x="${L - 6}" y="${y(max) + 4}" text-anchor="end">${fmtNum(max)}</text>
    <text x="${L - 6}" y="${y(min) + 4}" text-anchor="end">${fmtNum(min)}</text>
    <path d="${line}" class="line"/>
    ${points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.5" class="dot"/>`).join('')}
    <text x="${L}" y="${H - 8}">${fmtShort(points[0].date)}</text>
    <text x="${W - R}" y="${H - 8}" text-anchor="end">${fmtShort(points[points.length - 1].date)}</text>
  </svg>`;
}

function stats() {
  const days = [...new Set(state.logs.map((l) => l.date))];
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const thisWeek = days.filter((d) => d >= isoDay(monday)).length;
  const sets = state.logs.reduce((a, l) => a + l.reps.length, 0);
  return `<div class="stats">
    <div><strong>${days.length}</strong><span>allenamenti</span></div>
    <div><strong>${thisWeek}</strong><span>questa settimana</span></div>
    <div><strong>${sets}</strong><span>serie totali</span></div>
  </div>`;
}

function weekTable() {
  const start = dayNum(state.settings.startDate);
  const rows = state.exercises.filter((e) => e.kind !== 'bodyweight').map((ex) => {
    const cells = [1, 2, 3].map((w) => {
      const kgs = logsOf(ex.id)
        .filter((l) => l.kg != null && Math.floor((dayNum(l.date) - start) / 7) + 1 === w)
        .map((l) => l.kg);
      return kgs.length ? fmtNum(Math.max(...kgs)) : '·';
    });
    return `<tr><th scope="row">${esc(ex.name)}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  }).join('');
  return `<details class="panel weeks-wrap">
    <summary><strong>Per la scheda cartacea</strong><small>kg massimi per settimana</small></summary>
    <p class="hint">Settimane contate dal ${fmtDay(state.settings.startDate)} (si cambia in Scheda).</p>
    <table class="weeks"><thead><tr><th></th><th>S1</th><th>S2</th><th>S3</th></tr></thead><tbody>${rows}</tbody></table>
  </details>`;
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
  const best = bw ? null : Math.max(...logs.filter((l) => l.kg != null).map((l) => l.kg), -Infinity);
  const first = logs.find((l) => l.kg != null)?.kg;

  view.innerHTML = `
    ${stats()}
    <div class="chips">${state.exercises.map((e) => `<button type="button" class="chip" data-hist="${e.id}" ${e.id === ex.id ? 'aria-pressed="true"' : ''}>${exIcon(e, 'chip-icon')}${esc(e.name)}</button>`).join('')}</div>
    <section class="panel">
      <div class="panel-head">
        <span class="tile">${exIcon(ex)}</span>
        <div><h3>${esc(ex.name)}</h3><p class="meta">${bw ? 'Ripetizioni totali per seduta' : 'Peso usato (kg)'}</p></div>
      </div>
      ${!bw && Number.isFinite(best) ? `<p class="kpi">Record <strong>${fmtKg(best)}</strong>${first != null && best > first ? ` <span class="up-t">+${fmtNum(best - first)} kg dall'inizio</span>` : ''}</p>` : ''}
      ${chart(points, bw ? 'ripetizioni' : 'kg')}
    </section>
    ${logs.length ? `<ul class="log-list">${logs.slice().reverse().map((l) => `
      <li><span class="d">${fmtShort(l.date)}</span>
        <span class="v">${bw ? '' : `<strong>${fmtKg(l.kg)}</strong> · `}${l.reps.join(' · ')}${l.rpe ? ` <small>· fatica ${l.rpe}</small>` : ''}${l.note ? `<br><small>${esc(l.note)}</small>` : ''}</span>
        <button type="button" class="icon" data-dellog="${l.id}" aria-label="Elimina">🗑</button></li>`).join('')}</ul>`
      : '<p class="empty">Ancora nessuna registrazione per questo esercizio.</p>'}
    ${weekTable()}`;
  view.querySelector('.chip[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

/* ---------- Scheda ---------- */
function renderPlan() {
  view.innerHTML = `
    <section class="panel">
      <label class="field row"><span>Data inizio scheda</span><input type="date" id="set-start" value="${state.settings.startDate}"></label>
      <label class="field row"><span>Recupero tra le serie</span>
        <select id="set-rest">${[45, 60, 75, 90, 120, 150, 180].map((s) => `<option value="${s}" ${s === state.settings.restSec ? 'selected' : ''}>${s} s</option>`).join('')}</select></label>
      <label class="field row switch"><span>Avvia il timer quando segni una serie</span>
        <input type="checkbox" id="set-auto" ${state.settings.autoRest ? 'checked' : ''}></label>
    </section>
    <ul class="list">
      ${state.exercises.map((ex, i) => `<li class="plan-row">
        <button type="button" class="card ex" data-edit="${ex.id}">
          <span class="tile">${exIcon(ex)}</span>
          <span class="card-main"><span class="name">${esc(ex.name)}</span>
          <span class="meta">${ex.sets}×${ex.reps} · ${KINDS[ex.kind].label}${ex.step ? ` · +${fmtNum(ex.step)} kg` : ''}</span>
          ${ex.setup ? `<span class="meta">⚙︎ ${esc(ex.setup)}</span>` : ''}</span>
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
  const ex = exById(id) || { id: null, name: '', kind: 'machine', reps: 10, sets: 3, step: 5, setup: '', icon: 'machine', muscle: '', tips: [] };
  const n = id ? logsOf(id).length : 0;
  const cur = ex.icon || KIND_ICON[ex.kind];
  openDialog(`
    <h2>${id ? 'Modifica esercizio' : 'Nuovo esercizio'}</h2>
    <label class="field"><span>Nome</span><input name="name" required value="${esc(ex.name)}" placeholder="es. Rematore al cavo"></label>
    <div class="field"><span>Icona</span>
      <div class="icon-grid">${ICON_KEYS.map((k) => `<label class="icon-opt"><input type="radio" name="icon" value="${k}" ${k === cur ? 'checked' : ''}>${icon(k)}</label>`).join('')}</div>
    </div>
    <label class="field"><span>Muscoli</span><input name="muscle" value="${esc(ex.muscle)}" placeholder="es. Dorso · bicipiti"></label>
    <label class="field"><span>Tipo di carico</span><select name="kind">
      ${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === ex.kind ? 'selected' : ''}>${v.label} – ${v.hint}</option>`).join('')}
    </select></label>
    <div class="two">
      <label class="field"><span>Serie</span><input name="sets" type="number" min="1" max="10" required inputmode="numeric" value="${ex.sets}"></label>
      <label class="field"><span>Ripetizioni</span><input name="reps" type="number" min="1" max="100" required inputmode="numeric" value="${ex.reps}"></label>
    </div>
    <div class="two">
      <label class="field"><span>Peso di partenza (kg)</span><input name="start" type="number" min="0" step="0.25" inputmode="decimal" value="${ex.start ?? ''}" placeholder="—"></label>
      <label class="field"><span>Aumento (kg)</span><input name="step" type="number" min="0" step="0.25" inputmode="decimal" value="${ex.step}"></label>
    </div>
    <label class="field"><span>Regolazioni macchina</span><input name="setup" value="${esc(ex.setup)}" placeholder="es. sedile 4, schienale 2"></label>
    <label class="field"><span>Come si esegue <small>· un consiglio per riga</small></span><textarea name="tips" rows="4">${esc((ex.tips || []).join('\n'))}</textarea></label>
    <div class="sheet-foot">
      ${id ? '<button type="button" class="icon danger-t" data-act="del" aria-label="Elimina">🗑</button>' : ''}
      <button value="cancel" formnovalidate class="ghost">Annulla</button>
      <button value="save" class="primary grow">Salva</button>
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
        icon: fd.get('icon') || KIND_ICON[kind],
        muscle: String(fd.get('muscle') || '').trim(),
        tips: String(fd.get('tips') || '').split('\n').map((t) => t.trim()).filter(Boolean),
        sets: Math.max(1, Number(fd.get('sets')) || 3),
        reps: Math.max(1, Number(fd.get('reps')) || 10),
        step: kind === 'bodyweight' ? 0 : Math.max(0, Number(fd.get('step')) || 0),
        start: kind === 'bodyweight' || fd.get('start') === '' ? null : Math.max(0, round(Number(fd.get('start')))),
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
  buzz(8);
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
      <p>Solo in questo browser, su questo telefono. Nessun server, nessun account: GitHub ospita solo il codice dell'app.</p>
      <p class="hint">Archiviazione protetta: <strong>${persisted ? 'sì ✓' : 'no'}</strong>${est?.usage != null ? ` · ${(est.usage / 1024).toFixed(0)} KB usati` : ''}</p>
      ${persisted ? '' : '<p class="hint">Senza protezione il browser potrebbe cancellare i dati se manca spazio. Installare l\'app sulla schermata Home di solito la attiva.</p><button type="button" class="ghost" data-persist>Richiedi protezione</button>'}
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
    <p class="hint center">Gym · v3</p>`;
}

async function exportData() {
  const data = {
    app: 'gym', version: 2, exportedAt: new Date().toISOString(),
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
  await load(); await migrate(); render(); toast('Backup importato');
}

async function resetAll() {
  if (!confirm('Cancellare tutte le registrazioni e ripristinare la scheda iniziale? Non si può annullare.')) return;
  await replaceAll({});
  state.settings = { startDate: isoDay(), restSec: 90, autoRest: true, lastBackup: null };
  await seed(); await load(); render(); toast('Dati cancellati');
}

/* ---------- timer di recupero ---------- */
const timerEl = $('#timer');
const timer = { end: 0, total: 0, int: null, lock: null, audio: null };

function startRest(sec = state.settings.restSec) {
  try { timer.audio ??= new (window.AudioContext || window.webkitAudioContext)(); } catch { /* niente audio */ }
  timer.total = sec * 1000;
  timer.end = Date.now() + timer.total;
  timerEl.hidden = false;
  timerEl.classList.remove('finished');
  clearInterval(timer.int);
  timer.int = setInterval(tick, 200);
  tick();
  navigator.wakeLock?.request('screen').then((l) => { timer.lock = l; }).catch(() => {});
}

function tick() {
  const ms = Math.max(0, timer.end - Date.now());
  const left = Math.ceil(ms / 1000);
  $('#timer-t').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
  timerEl.style.setProperty('--p', timer.total ? (1 - ms / timer.total) * 100 : 0);
  if (ms <= 0) stopRest(true);
}

function stopRest(finished) {
  clearInterval(timer.int);
  timer.int = null;
  timer.lock?.release().catch(() => {});
  timer.lock = null;
  if (!finished) { timerEl.hidden = true; return; }
  buzz([300, 150, 300]);
  beep();
  timerEl.classList.add('finished');
  $('#timer-t').textContent = 'Vai! 💪';
  setTimeout(() => { if (!timer.int) timerEl.hidden = true; }, 4000);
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

timerEl.addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.timer;
  if (!v) return;
  buzz(8);
  if (v === 'stop') return stopRest(false);
  if (!timer.int) return startRest(Math.max(15, Number(v)));
  timer.end = Math.max(Date.now(), timer.end + Number(v) * 1000);
  timer.total = Math.max(timer.total, timer.end - Date.now());
  tick();
});

/* ---------- dialog e toast ---------- */
const dlg = $('#dlg');
const form = $('#dlg-form');
let handlers = {};

function openDialog(html, h = {}) {
  form.innerHTML = html;
  handlers = h;
  dlg.append(timerEl, $('#toast')); // timer e avvisi restano visibili sopra il foglio
  dlg.showModal();
  form.scrollTop = 0;
}
function closeDialog() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => document.body.append(timerEl, $('#toast')));

form.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.step) {
    const inp = form.elements[b.dataset.step];
    const next = (Number(inp.value) || 0) + Number(b.dataset.d) * Number(inp.dataset.inc || 1);
    inp.value = Math.max(0, round(next));
    buzz(6);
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
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, 2200);
}

/* ---------- eventi della pagina ---------- */
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (b) { buzz(6); setTab(b.dataset.tab); }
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
    toast(ok ? 'Protezione attiva' : 'Non concessa: installa l\'app e riprova');
    render();
  }
});

view.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'set-start' && t.value) { state.settings.startDate = t.value; await saveSettings(); toast('Salvato'); }
  if (t.id === 'set-rest') { state.settings.restSec = Number(t.value); await saveSettings(); toast('Salvato'); }
  if (t.id === 'set-auto') { state.settings.autoRest = t.checked; await saveSettings(); toast('Salvato'); }
  if (t.id === 'import' && t.files[0]) { await importData(t.files[0]); t.value = ''; }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden && state.tab === 'today') render(); });

/* ---------- avvio ---------- */
async function init() {
  await load();
  if (!state.exercises.length && !(await db.get('meta', 'seeded'))) { await seed(); await load(); }
  await migrate();
  render();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

init().catch((err) => {
  view.innerHTML = `<p class="empty">Impossibile aprire il database: ${esc(err?.message || err)}</p>`;
});
