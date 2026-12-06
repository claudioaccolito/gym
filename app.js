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
const clone = (o) => JSON.parse(JSON.stringify(o));
const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const WD_SHORT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

const KINDS = {
  machine: { label: 'Macchina', hint: 'kg della piastra' },
  dumbbell: { label: 'Manubri', hint: 'kg di UN manubrio' },
  barbell: { label: 'Bilanciere', hint: 'totale, barra compresa' },
  bodyweight: { label: 'Corpo libero', hint: 'solo ripetizioni' },
  timed: { label: 'A tempo', hint: 'secondi per serie' },
};
const noWeight = (ex) => ex.kind === 'bodyweight' || ex.kind === 'timed';
const repUnit = (ex) => (ex.kind === 'timed' ? ' s' : '');

const EFFORT = ['', 'Leggerissimo', 'Molto facile', 'Facile', 'Abbastanza facile', 'Medio', 'Impegnativo', 'Duro', 'Molto duro', 'Quasi al limite', 'Al limite'];

/* ---------- esercizi e schede predefinite ---------- */
// Scheda di rodaggio della palestra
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

// Esercizi in più per le schede complete
const EXTRA = [
  { name: 'Leg press', start: 50, kind: 'machine', reps: 10, step: 10, icon: 'leg-press', muscle: 'Quadricipiti · glutei',
    tips: ['Schiena e bacino ben appoggiati allo schienale', 'Piedi sulla pedana alla larghezza delle spalle', 'Scendi fino a ginocchia a circa 90°, senza staccare il bacino', 'Spingi con tutto il piede, senza bloccare le ginocchia'] },
  { name: 'Pulley basso (rematore seduto)', start: 30, kind: 'machine', reps: 10, step: 5, icon: 'seated-row', muscle: 'Dorso · bicipiti',
    tips: ['Busto dritto, ginocchia leggermente piegate', 'Tira la maniglia verso l\'ombelico, gomiti vicini ai fianchi', 'A fine movimento stringi le scapole', 'Ritorna lento senza curvare la schiena'] },
  { name: 'Shoulder press macchina', start: 15, kind: 'machine', reps: 10, step: 5, icon: 'shoulder-press', muscle: 'Spalle · tricipiti',
    tips: ['Maniglie all\'altezza delle spalle', 'Schiena appoggiata, addome attivo', 'Spingi in alto senza bloccare i gomiti e senza inarcare la schiena', 'Scendi controllato fino all\'altezza del mento'] },
  { name: 'Leg curl', start: 20, kind: 'machine', reps: 10, step: 5, icon: 'leg-curl', muscle: 'Femorali',
    tips: ['Ginocchio allineato al perno, rullo sopra i talloni', 'Bacino fermo e appoggiato', 'Fletti fino a circa 90° senza scatti', 'Ritorna lentamente'] },
  { name: 'Calf raise', kind: 'bodyweight', reps: 15, step: 0, icon: 'calf-raise', muscle: 'Polpacci',
    tips: ['Avampiedi sul bordo di un gradino, talloni fuori', 'Tieniti a un appoggio per l\'equilibrio', 'Sali sulle punte più in alto che puoi, pausa di 1 secondo', 'Scendi lento fino a sentire l\'allungamento'] },
  { name: 'Face pull', start: 10, kind: 'machine', reps: 15, step: 2.5, icon: 'face-pull', muscle: 'Spalle posteriori · postura',
    tips: ['Cavo all\'altezza degli occhi, con la corda', 'Tira verso il viso aprendo la corda ai lati', 'Gomiti alti, scapole strette a fine movimento', 'Ritorna lento senza farti tirare in avanti'] },
  { name: 'Plank', kind: 'timed', reps: 30, step: 0, icon: 'plank', muscle: 'Addome · core',
    tips: ['Avambracci a terra, gomiti sotto le spalle', 'Corpo in linea da testa a talloni', 'Non alzare né far cadere il bacino', 'Respira normalmente; quando completi tutto aggiungi 5–10 secondi'] },
];

// Alternative quando l'attrezzo è occupato (per nome)
const DEFAULT_ALTS = {
  'Chest press': ['Panca piana manubri', 'Pectoral machine'],
  'Panca piana manubri': ['Chest press'],
  'Pectoral machine': ['Chest press', 'Panca piana manubri'],
  'Lat machine – presa larga': ['Pulley basso (rematore seduto)'],
  'Pulley basso (rematore seduto)': ['Lat machine – presa larga'],
  'Leg press': ['Leg extension'],
  'Leg extension': ['Leg press'],
  'Curl Scott': ['Curl manubri in piedi'],
  'Curl manubri in piedi': ['Curl Scott'],
  'Crunch': ['Tocco talloni', 'Plank'],
  'Tocco talloni': ['Crunch', 'Plank'],
  'Plank': ['Crunch'],
  'Face pull': ['Pulley basso (rematore seduto)'],
};

const PLAN_DEFS = [
  { id: 'full-a', name: 'Completo A', desc: 'Corpo intero: gambe, petto, dorso, spalle e core. Alternala con la B.',
    names: ['Leg press', 'Chest press', 'Pulley basso (rematore seduto)', 'Shoulder press macchina', 'Leg curl', 'Plank'] },
  { id: 'full-b', name: 'Completo B', desc: 'Corpo intero: petto, dorso, postura, polpacci e addome. Alternala con la A.',
    names: ['Panca piana manubri', 'Lat machine – presa larga', 'Pectoral machine', 'Face pull', 'Calf raise', 'Tocco talloni'] },
];
const RODAGGIO = { id: 'rodaggio', name: 'Rodaggio', desc: 'La scheda della palestra per le prime 2–3 settimane.' };

// Attività del programma settimanale (oltre alle schede)
const RUNS = {
  'run-easy': { label: 'Corsa facile', badge: '🏃' },
  'run-int': { label: 'Ripetute / qualità', badge: '⚡' },
  'run-long': { label: 'Lungo', badge: '🛣️' },
  rest: { label: 'Riposo', badge: '💤' },
};
const LEG_MUSCLES = /quadricipiti|femorali|glutei|polpacci/i;

const KIND_ICON = { machine: 'machine', dumbbell: 'dumbbell', barbell: 'barbell', bodyweight: 'bodyweight', timed: 'plank' };
const TITLES = { today: 'Oggi', history: 'Progressi', plan: 'Schede', data: 'Dati' };
const SCHEMA = 5;

const state = {
  tab: 'today',
  exercises: [],
  logs: [],
  plans: [],
  sessions: [],
  settings: { startDate: isoDay(), restSec: 90, autoRest: true, lastBackup: null, activePlan: 'rodaggio', week: {}, weekAppliedOn: null },
  histEx: null,
  planView: null,
};

const view = $('#view');

/* ---------- dati ---------- */
async function load() {
  state.exercises = (await db.all('exercises')).sort((a, b) => a.order - b.order);
  state.logs = await db.all('logs');
  const s = await db.get('meta', 'settings');
  if (s) Object.assign(state.settings, s.value);
  state.settings.week ||= {};
  state.plans = (await db.get('meta', 'plans'))?.value || [];
  state.sessions = (await db.get('meta', 'sessions'))?.value || [];
}

const saveSettings = () => db.put('meta', { key: 'settings', value: { ...state.settings } });
const savePlans = () => db.put('meta', { key: 'plans', value: state.plans });
const saveSessions = () => db.put('meta', { key: 'sessions', value: state.sessions });

async function seed() {
  for (const [i, d] of DEFAULTS.entries()) {
    await db.put('exercises', { id: uid(), sets: 3, setup: '', order: i, ...d });
  }
  await db.put('meta', { key: 'seeded', value: true });
  await db.put('meta', { key: 'schema', value: 3 });
  await saveSettings();
}

// Aggiornamenti dei dati delle versioni precedenti
async function migrate() {
  // v2: icona, muscoli e consigli
  for (const ex of state.exercises) {
    if (ex.icon) continue;
    const d = DEFAULTS.find((x) => x.name === ex.name);
    Object.assign(ex, { icon: d?.icon || KIND_ICON[ex.kind], muscle: d?.muscle || '', tips: d?.tips || [] });
    await db.put('exercises', ex);
  }
  // v3: peso di partenza
  let v = (await db.get('meta', 'schema'))?.value || 1;
  if (v < 3) {
    for (const ex of state.exercises) {
      const d = DEFAULTS.find((x) => x.name === ex.name);
      if (d?.start && ex.start == null) { ex.start = d.start; await db.put('exercises', ex); }
    }
  }
  await load();
  // v4: schede multiple
  await ensurePlans();
  // v5: alternative
  v = (await db.get('meta', 'schema'))?.value || 1;
  if (v < 5) {
    const byName = (n) => state.exercises.find((e) => e.name === n);
    for (const ex of state.exercises) {
      if (Array.isArray(ex.alts)) continue;
      ex.alts = (DEFAULT_ALTS[ex.name] || []).map(byName).filter(Boolean).map((e) => e.id);
      await db.put('exercises', ex);
    }
    await db.put('meta', { key: 'schema', value: SCHEMA });
    await load();
  }
}

// v4: più schede. Gli esercizi esistenti formano la scheda "Rodaggio".
async function ensurePlans() {
  if (state.plans.length) return;
  const extraNames = EXTRA.map((e) => e.name);
  const rodaggioIds = state.exercises.filter((e) => !extraNames.includes(e.name)).map((e) => e.id);
  let order = Math.max(-1, ...state.exercises.map((e) => e.order)) + 1;
  for (const d of EXTRA) {
    if (state.exercises.some((e) => e.name === d.name)) continue;
    await db.put('exercises', { id: uid(), sets: 3, setup: '', order: order++, ...d });
  }
  await load();
  const byName = (n) => state.exercises.find((e) => e.name === n);
  state.plans = [
    { ...RODAGGIO, items: rodaggioIds },
    ...PLAN_DEFS.map((p) => ({ id: p.id, name: p.name, desc: p.desc, items: p.names.map(byName).filter(Boolean).map((e) => e.id) })),
  ];
  await savePlans();
  await db.put('meta', { key: 'schema', value: 4 });
}

const exById = (id) => state.exercises.find((e) => e.id === id);
const planById = (id) => state.plans.find((p) => p.id === id);
const activePlan = () => planById(state.settings.activePlan) || state.plans[0];
const planExercises = (plan) => (plan?.items || []).map(exById).filter(Boolean);
const logsOf = (id) => state.logs
  .filter((l) => l.exId === id)
  .sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
// registrazione di oggi fatta proprio con questo esercizio
const directLog = (id) => state.logs.find((l) => l.exId === id && l.date === isoDay() && !l.replaces);
// esercizio della scheda fatto oggi, direttamente o con un'alternativa
const doneLog = (id) => directLog(id) || state.logs.find((l) => l.replaces === id && l.date === isoDay());
const exIcon = (ex, cls) => icon(ex.icon || KIND_ICON[ex.kind], cls);
const logKgs = (l) => (Array.isArray(l.kgs) && l.kgs.length ? l.kgs : l.reps.map(() => l.kg));
// Una registrazione può essere "in corso": si salva a ogni ✓ e solo le serie spuntate contano
const isComplete = (l) => !!l && l.complete !== false;
const doneMask = (l) => (Array.isArray(l.done) ? l.done : l.reps.map(() => true));
const effReps = (l) => l.reps.filter((_, i) => doneMask(l)[i]);
const effKgs = (l) => logKgs(l).filter((_, i) => doneMask(l)[i]);
const setsDone = (l) => doneMask(l).filter(Boolean).length;
const fmtLogKg = (l) => {
  const k = effKgs(l);
  if (!k.length) return '—';
  return k.every((x) => x === k[0]) ? fmtKg(l.kg) : `${k.map(fmtNum).join('/')} kg`;
};

// Durata stimata: riscaldamento + lavoro + recuperi + cambio attrezzo
function planMinutes(plan, warmup = true) {
  const rest = state.settings.restSec;
  let sec = warmup ? 10 * 60 : 0;
  for (const ex of planExercises(plan)) {
    const work = ex.kind === 'timed' ? ex.reps : Math.max(30, ex.reps * 4);
    sec += ex.sets * work + (ex.sets - 1) * rest + 60;
  }
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}

function lastSession() {
  const withPlan = state.logs.filter((l) => l.planId && l.date < isoDay());
  if (!withPlan.length) return null;
  const last = withPlan.reduce((a, b) => (a.date > b.date || (a.date === b.date && a.ts > b.ts) ? a : b));
  return { date: last.date, plan: planById(last.planId) };
}

/* ---------- progressione ---------- */
const hitAll = (ex, log) => { const r = effReps(log); return r.length >= ex.sets && r.every((x) => Number(x) >= ex.reps); };
const sameKg = (log) => { const k = effKgs(log); return k.every((x) => x === k[0]); };
const deloadKg = (ex, kg) => {
  const step = Number(ex.step) || 0;
  const target = kg * 0.9;
  const out = step > 0 ? Math.floor(target / step) * step : round(target);
  return Math.max(step || 0, round(out));
};

// Esito considerando lo storico: nuovo, aumenta, mantieni, stallo (scarico), obiettivo/continua
function status(ex, history) {
  const last = history[history.length - 1];
  if (!last) return 'new';
  if (noWeight(ex)) return hitAll(ex, last) ? 'done' : 'cont';
  if (hitAll(ex, last) && sameKg(last)) return 'up';
  const last3 = history.slice(-3);
  if (last3.length === 3 && last3.every((l) => l.kg != null && l.kg === last.kg && !(hitAll(ex, l) && sameKg(l)))) return 'stall';
  return 'keep';
}
const VERDICTS = {
  new: ['Nuovo', 'muted'],
  up: ['↑ Aumenta', 'up'],
  keep: ['= Mantieni', 'keep'],
  stall: ['↓ Scarica', 'down'],
  done: ['✓ Obiettivo', 'up'],
  cont: ['= Continua', 'keep'],
};

/* ---------- sessioni (durata reale) ---------- */
const sessionToday = (planId) => state.sessions.find((s) => s.date === isoDay() && s.planId === planId);
async function touchSession(end = false) {
  const planId = activePlan()?.id;
  if (!planId) return;
  let s = sessionToday(planId);
  if (!s) { s = { date: isoDay(), planId, start: Date.now(), end: null }; state.sessions.push(s); }
  if (end) s.end = Date.now();
  await saveSessions();
}
const sessionMin = (s) => (s?.start && s?.end ? Math.max(1, Math.round((s.end - s.start) / 60000)) : null);

/* ---------- settimana ---------- */
function weekDates() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return [...Array(7)].map((_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}
const actOf = (wd) => state.settings.week?.[wd] || '';
function actInfo(act) {
  if (!act) return { label: 'Libero', badge: '·' };
  if (act.startsWith('plan:')) {
    const p = planById(act.slice(5));
    if (!p) return { label: 'Libero', badge: '·' };
    const short = p.id === 'rodaggio' ? 'R' : p.id === 'full-a' ? 'A' : p.id === 'full-b' ? 'B' : p.name.slice(0, 1).toUpperCase();
    return { label: p.name, badge: short, plan: p };
  }
  return RUNS[act] || { label: 'Libero', badge: '·' };
}
const legsHeavy = (plan) => planExercises(plan).filter((e) => LEG_MUSCLES.test(e.muscle || '') && !noWeight(e)).length >= 2;

function weekWarnings() {
  const out = [];
  for (let wd = 0; wd < 7; wd++) {
    const a = actInfo(actOf(wd));
    const nextAct = actOf((wd + 1) % 7);
    if (a.plan && legsHeavy(a.plan) && (nextAct === 'run-int' || nextAct === 'run-long')) {
      out.push(`${WD_SHORT[wd]}: ${a.plan.name} lavora le gambe il giorno prima di ${RUNS[nextAct].label.toLowerCase()}`);
    }
  }
  return out;
}

// Se il programma prevede una scheda oggi, la rende attiva (una volta al giorno)
async function applyWeekPlan() {
  const today = isoDay();
  if (state.settings.weekAppliedOn === today) return;
  const a = actInfo(actOf(new Date().getDay()));
  state.settings.weekAppliedOn = today;
  if (a.plan && !state.logs.some((l) => l.date === today)) state.settings.activePlan = a.plan.id;
  await saveSettings();
}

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

function planChips(activeId, attr, withAdd = false) {
  return `<div class="chips plans">${state.plans.map((p) => `<button type="button" class="chip" ${attr}="${p.id}" ${p.id === activeId ? 'aria-pressed="true"' : ''}>${esc(p.name)}</button>`).join('')}
    ${withAdd ? '<button type="button" class="chip add" data-newplan>＋ Nuova</button>' : ''}</div>`;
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

function weekStrip() {
  const dates = weekDates();
  const today = isoDay();
  const warns = weekWarnings();
  const empty = !Object.values(state.settings.week || {}).some(Boolean);
  return `<section class="week">
    <div class="week-head"><strong>La tua settimana</strong><small>${empty ? 'tocca un giorno per programmarlo' : 'tocca per cambiare'}</small></div>
    <div class="week-days">${dates.map((d) => {
      const iso = isoDay(d);
      const wd = d.getDay();
      const a = actInfo(actOf(wd));
      const trained = state.logs.some((l) => l.date === iso);
      return `<button type="button" class="wday ${iso === today ? 'is-today' : ''} ${trained ? 'trained' : ''} ${a.plan ? 'gym' : actOf(wd) ? 'run' : ''}" data-wday="${wd}" aria-label="${WEEKDAYS[wd]}: ${esc(a.label)}">
        <small>${WD_SHORT[wd]}</small><span>${esc(a.badge)}</span>${trained ? '<i>✓</i>' : ''}</button>`;
    }).join('')}</div>
    ${warns.map((w) => `<p class="warn">⚠️ ${esc(w)}</p>`).join('')}
  </section>`;
}

function openWeekday(wd) {
  const cur = actOf(wd);
  const opts = [
    ['', 'Nessun programma'],
    ...state.plans.map((p) => [`plan:${p.id}`, `🏋️ ${p.name}`]),
    ...Object.entries(RUNS).map(([k, v]) => [k, `${v.badge} ${v.label}`]),
  ];
  openDialog(`
    <h2>${WEEKDAYS[wd][0].toUpperCase() + WEEKDAYS[wd].slice(1)}</h2>
    <p class="hint">Vale per tutte le settimane. Nei giorni di palestra la scheda giusta si attiva da sola.</p>
    <div class="radio-list">${opts.map(([v, l]) => `<label class="radio-opt"><input type="radio" name="act" value="${v}" ${v === cur ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
    <div class="sheet-foot">
      <button value="cancel" formnovalidate class="ghost">Annulla</button>
      <button value="save" class="primary grow">Salva</button>
    </div>`, {
    save: async (fd) => {
      const v = String(fd.get('act') || '');
      if (v) state.settings.week[wd] = v; else delete state.settings.week[wd];
      if (wd === new Date().getDay() && v.startsWith('plan:') && !state.logs.some((l) => l.date === isoDay())) {
        state.settings.activePlan = v.slice(5);
      }
      await saveSettings(); render(); toast('Programma aggiornato');
    },
  });
}

// apre la registrazione giusta, anche se l'esercizio è in corso con un'alternativa
function logTarget(ex) {
  const l = doneLog(ex.id);
  return l?.replaces ? `data-log="${l.exId}" data-replaces="${ex.id}"` : `data-log="${ex.id}"`;
}

function hero(plan, list) {
  const total = list.length;
  const done = list.filter((e) => isComplete(doneLog(e.id))).length;
  const next = list.find((e) => !isComplete(doneLog(e.id)));
  const pct = total ? Math.round((done / total) * 100) : 0;
  const d = new Date();
  const when = `${WEEKDAYS[d.getDay()]} ${d.getDate()}/${pad(d.getMonth() + 1)}`;
  const info = `${esc(plan.name)} · ${total} esercizi · ≈ ${planMinutes(plan)} min`;
  const nextLive = next && doneLog(next.id) && !isComplete(doneLog(next.id));
  const started = done > 0 || list.some((e) => doneLog(e.id));
  const nextLabel = nextLive ? 'Riprendi' : 'Prossimo';
  if (!started) {
    return `<section class="hero">
      <p class="hero-k">${esc(when)}</p>
      <h2>Pronto ad allenarti?</h2>
      <p class="hint">${info}<br>Prima 10 minuti di ellittica o tapis roulant per scaldarti.</p>
      ${next ? `<button type="button" class="primary wide big" data-log="${next.id}">Inizia: ${esc(next.name)}</button>` : ''}
    </section>`;
  }
  const mins = sessionMin(sessionToday(plan.id));
  const durLine = !next && mins ? `<br>Esercizi completati in <strong>${mins} min</strong> (stima ${planMinutes(plan, false)} min, riscaldamento escluso).` : '';
  return `<section class="hero">
    <div class="hero-row">
      <div class="ring" style="--p:${pct}"><span>${done}/${total}</span></div>
      <div>
        <p class="hero-k">${esc(when)} · ${esc(plan.name)}</p>
        <h2>${!next ? 'Allenamento completato 💪' : done === 0 ? 'Allenamento in corso' : 'Avanti così!'}</h2>
        <p class="hint">${next ? `${total - done} esercizi rimasti` : 'Ottimo lavoro. Ricordati un po\' di stretching.'}${durLine}</p>
      </div>
    </div>
    ${next ? `<button type="button" class="primary wide big" ${logTarget(next)}>${nextLabel}: ${esc(next.name)}</button>` : ''}
  </section>`;
}

function renderToday() {
  const plan = activePlan();
  if (!plan) { view.innerHTML = '<p class="empty">Nessuna scheda. Creane una in Schede.</p>'; return; }
  const list = planExercises(plan);
  const last = lastSession();
  const lastLine = last?.plan ? `<p class="hint last">Ultimo allenamento: <strong>${esc(last.plan.name)}</strong> il ${fmtShort(last.date)}${
    last.plan.id === 'full-a' && planById('full-b') ? ' · oggi tocca alla B' : last.plan.id === 'full-b' && planById('full-a') ? ' · oggi tocca alla A' : ''}</p>` : '';
  view.innerHTML = `
    ${backupBanner()}
    ${planChips(plan.id, 'data-useplan')}
    ${lastLine}
    ${list.length ? hero(plan, list) : ''}
    ${list.length ? `<ul class="list">
      ${list.map((ex) => {
        const hist = logsOf(ex.id);
        const lastLog = hist[hist.length - 1];
        const t = doneLog(ex.id);
        const live = t && !isComplete(t);
        const sub = t?.replaces ? exById(t.exId) : null;
        const [label, cls] = VERDICTS[status(ex, hist.filter((l) => l !== t))];
        const info = sub ? `${live ? 'in corso con' : 'fatto con'} ${esc(sub.name)}`
          : live ? `${setsDone(t)} di ${t.reps.length} serie fatte${t.kg != null ? ` · ${fmtKg(t.kg)}` : ''}`
          : noWeight(ex)
            ? `${ex.sets}×${ex.reps}${repUnit(ex)} · ${KINDS[ex.kind].label.toLowerCase()}`
            : `${ex.sets}×${ex.reps} · ${lastLog?.kg != null ? fmtKg(lastLog.kg) : ex.start ? `parti da ${fmtKg(ex.start)}` : 'peso da scegliere'}`;
        return `<li><button type="button" class="card ex ${t && !live ? 'is-done' : ''} ${live ? 'is-live' : ''}" data-log="${sub ? sub.id : ex.id}" ${sub ? `data-replaces="${ex.id}"` : ''}>
          <span class="tile">${exIcon(sub || ex)}${t && !live ? '<span class="tick">✓</span>' : ''}</span>
          <span class="card-main">
            <span class="name">${esc(ex.name)}</span>
            ${ex.muscle ? `<span class="muscle">${esc(ex.muscle)}</span>` : ''}
            <span class="meta">${info}</span>
          </span>
          ${live ? `<span class="badge live">In corso ${setsDone(t)}/${t.reps.length}</span>` : t ? '<span class="badge done">Fatto</span>' : `<span class="badge ${cls}">${label}</span>`}
        </button></li>`;
      }).join('')}
    </ul>
    <button type="button" class="ghost wide" data-rest>⏱ Timer di recupero (${state.settings.restSec}s)</button>`
      : '<p class="empty">Questa scheda è vuota. Aggiungi esercizi da Schede.</p>'}
    ${weekStrip()}`;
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

function openLog(exId, opts = {}) {
  const ex = exById(exId);
  const replaces = opts.replaces || null;
  const orig = replaces ? exById(replaces) : null;
  const existing = replaces
    ? state.logs.find((l) => l.exId === exId && l.replaces === replaces && l.date === isoDay())
    : directLog(exId);
  const hist = logsOf(exId).filter((l) => l.id !== existing?.id);
  const prev = hist[hist.length - 1];
  const nw = noWeight(ex);
  const timed = ex.kind === 'timed';
  const unit = repUnit(ex);
  const st = status(ex, hist);

  let kg = '';
  if (existing) kg = existing.kg ?? '';
  else if (prev && prev.kg != null) kg = st === 'up' ? round(prev.kg + Number(ex.step || 0)) : st === 'stall' ? deloadKg(ex, prev.kg) : prev.kg;
  else if (!prev && !nw && ex.start) kg = ex.start;

  const reps = existing ? existing.reps : Array(ex.sets).fill(ex.reps);
  const kgs = existing && !nw ? logKgs(existing) : reps.map(() => kg);
  const rpe = existing?.rpe ?? 7;

  let prevBox;
  if (prev) {
    const tip = existing ? '' : st === 'up'
      ? `<p class="tip up">Hai completato tutte le serie: prova con <strong>+${fmtNum(ex.step)} kg</strong>.</p>`
      : st === 'stall' ? `<p class="tip down">3 volte di fila senza completare le serie: scendi a <strong>${fmtKg(kg)}</strong>, fai tutte le ripetizioni pulite e poi risali.</p>`
      : st === 'done' && timed ? '<p class="tip up">Obiettivo raggiunto: puoi aggiungere 5–10 secondi.</p>'
      : st === 'keep' ? '<p class="tip keep">Resta su questo peso finché non completi tutte le serie.</p>' : '';
    prevBox = `<div class="prev"><span class="hint">Ultima volta · ${fmtShort(prev.date)}</span>
      <strong>${nw ? '' : fmtLogKg(prev) + ' · '}${effReps(prev).join(' · ') || '—'}${timed ? ' secondi' : ' rip'}${isComplete(prev) ? '' : ` <small>(${setsDone(prev)} di ${prev.reps.length} serie)</small>`}</strong>${tip}</div>`;
  } else {
    prevBox = `<div class="prev"><span class="hint">Prima volta</span>
      <p class="tip">${nw ? 'Concentrati sulla tecnica, senza fretta.'
        : ex.start ? `Ti ho messo <strong>${fmtKg(ex.start)}</strong> come partenza prudente. Se la prima serie è troppo facile sali di ${fmtNum(ex.step || 1)} kg; se non arrivi a ${ex.reps} con buona tecnica, scendi.`
        : 'Scegli un peso con cui arrivi a fine serie avendone ancora 2–3 in riserva.'}</p></div>`;
  }

  const alts = !replaces && !existing ? (ex.alts || []).map(exById).filter(Boolean) : [];
  const altBox = alts.length ? `<div class="alts"><span class="hint">Attrezzo occupato? Fai invece:</span>
    <div class="alt-row">${alts.map((a) => `<button type="button" class="chip" data-act="swap" data-id="${a.id}">${exIcon(a, 'chip-icon')}${esc(a.name)}</button>`).join('')}</div></div>` : '';

  openDialog(`
    <div class="sheet-head">
      <span class="tile big">${exIcon(ex)}</span>
      <div>
        <h2>${esc(ex.name)}</h2>
        <p class="meta">${ex.muscle ? esc(ex.muscle) + ' · ' : ''}${ex.sets}×${ex.reps}${unit}</p>
        ${orig ? `<p class="setup">↔︎ al posto di ${esc(orig.name)}</p>` : ''}
        ${ex.setup ? `<p class="setup">⚙︎ ${esc(ex.setup)}</p>` : ''}
      </div>
    </div>
    ${altBox}
    ${howTo(ex, !prev)}
    ${prevBox}
    ${nw ? '' : `<label class="field"><span>Peso <small>· ${KINDS[ex.kind].hint}</small></span>
      ${stepper('kg', kg, ex.step > 0 ? ex.step : 1, 'step="0.25" inputmode="decimal" placeholder="kg"')}</label>`}
    <div class="field"><span>Serie <small>· ${timed ? 'secondi per serie, ' : nw ? '' : 'kg e ripetizioni per serie, '}tocca ✓ quando finisci</small></span>
      <ol class="setlist ${nw ? 'nw' : ''}">
        ${reps.map((r, i) => `<li class="setrow ${existing && doneMask(existing)[i] ? 'ok' : ''}" data-set="${i}">
          <span class="setn">${i + 1}</span>
          ${nw ? '' : `<label class="setkg"><input name="k${i}" type="number" min="0" step="0.25" inputmode="decimal" value="${kgs[i] ?? ''}" aria-label="Kg serie ${i + 1}"><small>kg</small></label>`}
          ${stepper('r' + i, r, timed ? 5 : 1, 'inputmode="numeric" aria-label="Serie ' + (i + 1) + '"')}
          <button type="button" class="check" data-act="set" data-i="${i}" aria-label="Serie ${i + 1} fatta">✓</button>
        </li>`).join('')}
      </ol>
    </div>
    <label class="field"><span>Fatica: <output name="rpeOut">${rpe} · ${EFFORT[rpe]}</output></span>
      <input type="range" name="rpe" min="1" max="10" value="${rpe}"></label>
    <label class="field"><span>Note</span><input name="note" type="text" value="${esc(existing?.note)}" placeholder="es. sedile 4, fastidio alla spalla…"></label>
    <p class="autosave hint" ${existing ? '' : 'hidden'}>💾 Salvato automaticamente: puoi chiudere e riprendere quando vuoi.</p>
    <div class="sheet-foot">
      <button type="button" class="icon danger-t" data-act="del" aria-label="Elimina" ${existing ? '' : 'hidden'}>🗑</button>
      <button value="cancel" formnovalidate class="ghost">Chiudi</button>
      <button value="save" class="primary grow">${existing && isComplete(existing) ? 'Aggiorna' : 'Salva esercizio'}</button>
    </div>`, {
    input: (e) => {
      const t = e.target;
      if (t.name === 'rpe') form.elements.rpeOut.value = `${t.value} · ${EFFORT[t.value]}`;
      // il peso principale si copia sulle serie che non hai cambiato a mano
      if (t.name === 'kg') form.querySelectorAll('.setkg input:not([data-own])').forEach((k) => { k.value = t.value; });
      if (/^k\d+$/.test(t.name)) t.dataset.own = '1';
      if (current) schedulePersist();
    },
    swap: (b) => openLog(b.dataset.id, { replaces: exId }),
    set: async (b) => {
      const row = b.closest('.setrow');
      const nowOk = !row.classList.contains('ok');
      row.classList.toggle('ok', nowOk);
      buzz(nowOk ? 20 : 8);
      if (nowOk) touchSession();
      const rows = [...form.querySelectorAll('.setrow')];
      const all = rows.every((r) => r.classList.contains('ok'));
      await persist();
      if (!nowOk) return;
      if (all) {
        stopRest(false);
        const btn = form.querySelector('button[value="save"]');
        btn.textContent = 'Fatto ✓ Chiudi';
        btn.classList.add('pulse');
        toast('Esercizio completato e salvato 💪');
      } else if (state.settings.autoRest) startRest();
    },
    del: async () => {
      if (!current) return;
      if (!await ask({ title: 'Eliminare la registrazione di oggi?', ok: 'Elimina', danger: true })) return;
      const snap = clone(current);
      await db.del('logs', current.id);
      current = null;
      await load(); closeDialog(); render();
      toast('Registrazione eliminata', async () => { await db.put('logs', snap); await load(); render(); });
    },
    save: async () => {
      // "Salva" senza spunte = tutte le serie fatte (come nelle versioni precedenti)
      form.querySelectorAll('.setrow').forEach((r) => r.classList.add('ok'));
      await persist({ complete: true });
      await touchSession(true);
      buzz([15, 60, 15]);
      const after = status(ex, logsOf(exId));
      toast(after === 'up' ? 'Salvato · la prossima volta aumenta! 💪' : 'Salvato ✓');
    },
    close: () => flushPersist(),
  });

  /* salvataggio automatico */
  let current = existing ? { ...existing } : null;
  let chain = Promise.resolve();
  let timerId = null;
  function snapshot(complete) {
    const fd = new FormData(form);
    const done = [...form.querySelectorAll('.setrow')].map((r) => r.classList.contains('ok'));
    const log = current ? { ...current } : { id: uid(), exId, date: isoDay(), ts: Date.now(), planId: activePlan()?.id };
    if (replaces) log.replaces = replaces;
    log.reps = reps.map((_, i) => Math.max(0, Number(fd.get('r' + i)) || 0));
    if (nw) {
      log.kg = null; delete log.kgs;
    } else {
      const main = fd.get('kg') === '' ? null : round(Number(fd.get('kg')));
      const perSet = reps.map((_, i) => (fd.get('k' + i) === '' ? main : round(Number(fd.get('k' + i)))));
      const vals = perSet.filter((x, i) => x != null && done[i]);
      const any = perSet.filter((x) => x != null);
      log.kg = vals.length ? Math.max(...vals) : any.length ? Math.max(...any) : null;
      log.kgs = any.length ? perSet.map((x) => x ?? log.kg) : undefined;
    }
    log.done = done;
    log.complete = complete || done.every(Boolean);
    log.rpe = Number(fd.get('rpe'));
    log.note = String(fd.get('note') || '').trim();
    return log;
  }
  async function write(complete) {
    const log = snapshot(complete);
    if (!log.complete && !log.done.some(Boolean)) {
      // nessuna serie spuntata: niente bozza da conservare
      if (current) { await db.del('logs', current.id); current = null; }
    } else {
      await db.put('logs', log);
      current = log;
    }
    form.querySelector('.autosave').hidden = !current;
    form.querySelector('[data-act="del"]').hidden = !current;
    await load();
    render();
  }
  function persist({ complete = false } = {}) {
    clearTimeout(timerId); timerId = null;
    chain = chain.then(() => write(complete)).catch(() => toast('Errore nel salvataggio'));
    return chain;
  }
  function schedulePersist() {
    clearTimeout(timerId);
    timerId = setTimeout(() => persist(), 500);
  }
  function flushPersist() {
    if (timerId) persist();
  }
  pendingFlush = flushPersist;
}
// salva subito le modifiche in sospeso se l'app va in background
let pendingFlush = null;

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
  const monday = weekDates()[0];
  const thisWeek = days.filter((d) => d >= isoDay(monday)).length;
  const sets = state.logs.reduce((a, l) => a + setsDone(l), 0);
  const durs = state.sessions.map(sessionMin).filter(Boolean);
  const avg = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null;
  return `<div class="stats">
    <div><strong>${days.length}</strong><span>allenamenti</span></div>
    <div><strong>${thisWeek}</strong><span>questa settimana</span></div>
    <div><strong>${sets}</strong><span>serie totali</span></div>
    <div><strong>${avg ? `${avg}′` : '—'}</strong><span>durata media</span></div>
  </div>`;
}

function weekTable() {
  const start = dayNum(state.settings.startDate);
  const base = planById('rodaggio') ? planExercises(planById('rodaggio')) : state.exercises;
  const rows = base.filter((e) => !noWeight(e)).map((ex) => {
    const cells = [1, 2, 3].map((w) => {
      const kgs = logsOf(ex.id)
        .filter((l) => l.kg != null && Math.floor((dayNum(l.date) - start) / 7) + 1 === w)
        .map((l) => l.kg);
      return kgs.length ? fmtNum(Math.max(...kgs)) : '·';
    });
    return `<tr><th scope="row">${esc(ex.name)}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  }).join('');
  return `<details class="panel weeks-wrap">
    <summary><strong>Per la scheda cartacea</strong><small>kg massimi per settimana (Rodaggio)</small></summary>
    <p class="hint">Settimane contate dal ${fmtDay(state.settings.startDate)} (si cambia in Dati).</p>
    <table class="weeks"><thead><tr><th></th><th>S1</th><th>S2</th><th>S3</th></tr></thead><tbody>${rows}</tbody></table>
  </details>`;
}

function renderHistory() {
  if (!state.exercises.length) { view.innerHTML = '<p class="empty">Nessun esercizio.</p>'; return; }
  const sorted = [...state.exercises].sort((a, b) => (logsOf(b.id).length > 0) - (logsOf(a.id).length > 0));
  if (!exById(state.histEx)) state.histEx = sorted[0].id;
  const ex = exById(state.histEx);
  const logs = logsOf(ex.id);
  const nw = noWeight(ex);
  const timed = ex.kind === 'timed';
  const points = logs
    .filter((l) => nw || l.kg != null)
    .map((l) => ({ date: l.date, y: nw ? l.reps.reduce((a, b) => a + Number(b), 0) : l.kg }));
  const best = nw ? null : Math.max(...logs.filter((l) => l.kg != null).map((l) => l.kg), -Infinity);
  const first = logs.find((l) => l.kg != null)?.kg;

  view.innerHTML = `
    ${stats()}
    <div class="chips">${sorted.map((e) => `<button type="button" class="chip" data-hist="${e.id}" ${e.id === ex.id ? 'aria-pressed="true"' : ''}>${exIcon(e, 'chip-icon')}${esc(e.name)}</button>`).join('')}</div>
    <section class="panel">
      <div class="panel-head">
        <span class="tile">${exIcon(ex)}</span>
        <div><h3>${esc(ex.name)}</h3><p class="meta">${timed ? 'Secondi totali per seduta' : nw ? 'Ripetizioni totali per seduta' : 'Peso usato (kg)'}</p></div>
      </div>
      ${!nw && Number.isFinite(best) ? `<p class="kpi">Record <strong>${fmtKg(best)}</strong>${first != null && best > first ? ` <span class="up-t">+${fmtNum(best - first)} kg dall'inizio</span>` : ''}</p>` : ''}
      ${chart(points, timed ? 'secondi' : nw ? 'ripetizioni' : 'kg')}
    </section>
    ${logs.length ? `<ul class="log-list">${logs.slice().reverse().map((l) => `
      <li><span class="d">${fmtShort(l.date)}</span>
        <span class="v">${nw ? '' : `<strong>${fmtLogKg(l)}</strong> · `}${effReps(l).join(' · ') || '—'}${timed ? ' s' : ''}${isComplete(l) ? '' : ` <small class="live-t">· ${setsDone(l)}/${l.reps.length} serie</small>`}${l.rpe ? ` <small>· fatica ${l.rpe}</small>` : ''}${l.replaces && exById(l.replaces) ? `<br><small>↔︎ al posto di ${esc(exById(l.replaces).name)}</small>` : ''}${l.note ? `<br><small>${esc(l.note)}</small>` : ''}</span>
        <button type="button" class="icon" data-dellog="${l.id}" aria-label="Elimina">🗑</button></li>`).join('')}</ul>`
      : '<p class="empty">Ancora nessuna registrazione per questo esercizio.</p>'}
    ${weekTable()}`;
  view.querySelector('.chip[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

/* ---------- Schede ---------- */
function renderPlan() {
  if (!planById(state.planView)) state.planView = activePlan()?.id;
  const plan = planById(state.planView);
  if (!plan) {
    view.innerHTML = `${planChips(null, 'data-viewplan', true)}<p class="empty">Nessuna scheda.</p>`;
    return;
  }
  const list = planExercises(plan);
  view.innerHTML = `
    ${planChips(plan.id, 'data-viewplan', true)}
    <section class="panel plan-head">
      <div class="plan-title">
        <div><h3>${esc(plan.name)}</h3><p class="meta">${list.length} esercizi · ≈ ${planMinutes(plan)} min con riscaldamento</p></div>
        <span class="plan-tools">
          <button type="button" class="icon" data-renplan aria-label="Rinomina">✏️</button>
          <button type="button" class="icon" data-delplan aria-label="Elimina scheda">🗑</button>
        </span>
      </div>
      ${plan.desc ? `<p class="hint">${esc(plan.desc)}</p>` : ''}
      ${plan.id === state.settings.activePlan
        ? '<p class="hint active-t">✓ È la scheda attiva in Oggi</p>'
        : `<button type="button" class="ghost wide" data-useplan="${plan.id}">Usa questa scheda oggi</button>`}
    </section>
    <ul class="list">
      ${list.map((ex, i) => `<li class="plan-row">
        <button type="button" class="card ex" data-edit="${ex.id}">
          <span class="tile">${exIcon(ex)}</span>
          <span class="card-main"><span class="name">${esc(ex.name)}</span>
          <span class="meta">${ex.sets}×${ex.reps}${repUnit(ex)} · ${KINDS[ex.kind].label}${ex.start && !noWeight(ex) ? ` · da ${fmtNum(ex.start)} kg` : ''}</span>
          ${ex.alts?.length ? `<span class="meta">↔︎ ${ex.alts.map(exById).filter(Boolean).map((a) => esc(a.name)).join(', ')}</span>` : ''}
          ${ex.setup ? `<span class="meta">⚙︎ ${esc(ex.setup)}</span>` : ''}</span>
        </button>
        <span class="move">
          <button type="button" class="icon" data-move="${ex.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Sposta su">▲</button>
          <button type="button" class="icon" data-unplan="${ex.id}" aria-label="Togli dalla scheda">✕</button>
          <button type="button" class="icon" data-move="${ex.id}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Sposta giù">▼</button>
        </span>
      </li>`).join('')}
    </ul>
    <button type="button" class="primary wide" data-addto>＋ Aggiungi esercizio</button>`;
}

function openAddToPlan() {
  const plan = planById(state.planView);
  const avail = state.exercises.filter((e) => !plan.items.includes(e.id));
  openDialog(`
    <h2>Aggiungi a ${esc(plan.name)}</h2>
    ${avail.length ? `<ul class="list pick">${avail.map((ex) => `<li><button type="button" class="card ex" data-act="pick" data-id="${ex.id}">
      <span class="tile">${exIcon(ex)}</span>
      <span class="card-main"><span class="name">${esc(ex.name)}</span>${ex.muscle ? `<span class="muscle">${esc(ex.muscle)}</span>` : ''}</span>
      <span class="badge">＋</span></button></li>`).join('')}</ul>` : '<p class="hint">Tutti gli esercizi sono già in questa scheda.</p>'}
    <div class="sheet-foot">
      <button value="cancel" formnovalidate class="ghost">Chiudi</button>
      <button type="button" class="primary grow" data-act="create">Crea nuovo esercizio</button>
    </div>`, {
    pick: async (b) => {
      plan.items.push(b.dataset.id);
      await savePlans(); buzz(10);
      b.closest('li').remove();
      render();
      toast('Aggiunto');
    },
    create: () => { closeDialog(); openExercise(null, plan.id); },
  });
}

function openExercise(id, addToPlan = null) {
  const ex = exById(id) || { id: null, name: '', kind: 'machine', reps: 10, sets: 3, step: 5, setup: '', icon: 'machine', muscle: '', tips: [], alts: [] };
  const n = id ? logsOf(id).length : 0;
  const cur = ex.icon || KIND_ICON[ex.kind];
  const inPlans = id ? state.plans.filter((p) => p.items.includes(id)).map((p) => p.name) : [];
  const others = state.exercises.filter((e) => e.id !== id);
  openDialog(`
    <h2>${id ? 'Modifica esercizio' : 'Nuovo esercizio'}</h2>
    ${inPlans.length > 1 ? `<p class="hint">Usato in: ${inPlans.map(esc).join(', ')}. Le modifiche valgono per tutte.</p>` : ''}
    <label class="field"><span>Nome</span><input name="name" required value="${esc(ex.name)}" placeholder="es. Rematore con manubrio"></label>
    <div class="field"><span>Icona</span>
      <div class="icon-grid">${ICON_KEYS.map((k) => `<label class="icon-opt"><input type="radio" name="icon" value="${k}" ${k === cur ? 'checked' : ''}>${icon(k)}</label>`).join('')}</div>
    </div>
    <label class="field"><span>Muscoli</span><input name="muscle" value="${esc(ex.muscle)}" placeholder="es. Dorso · bicipiti"></label>
    <label class="field"><span>Tipo</span><select name="kind">
      ${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === ex.kind ? 'selected' : ''}>${v.label} – ${v.hint}</option>`).join('')}
    </select></label>
    <div class="two">
      <label class="field"><span>Serie</span><input name="sets" type="number" min="1" max="10" required inputmode="numeric" value="${ex.sets}"></label>
      <label class="field"><span>Ripetizioni / secondi</span><input name="reps" type="number" min="1" max="600" required inputmode="numeric" value="${ex.reps}"></label>
    </div>
    <div class="two">
      <label class="field"><span>Peso di partenza (kg)</span><input name="start" type="number" min="0" step="0.25" inputmode="decimal" value="${ex.start ?? ''}" placeholder="—"></label>
      <label class="field"><span>Aumento (kg)</span><input name="step" type="number" min="0" step="0.25" inputmode="decimal" value="${ex.step}"></label>
    </div>
    <label class="field"><span>Regolazioni macchina</span><input name="setup" value="${esc(ex.setup)}" placeholder="es. sedile 4, schienale 2"></label>
    <details class="howto">
      <summary>Alternative se l'attrezzo è occupato${ex.alts?.length ? ` (${ex.alts.length})` : ''}</summary>
      <div class="check-list">${others.map((o) => `<label class="check-opt"><input type="checkbox" name="alts" value="${o.id}" ${(ex.alts || []).includes(o.id) ? 'checked' : ''}><span>${esc(o.name)}</span></label>`).join('')}</div>
    </details>
    <label class="field"><span>Come si esegue <small>· un consiglio per riga</small></span><textarea name="tips" rows="4">${esc((ex.tips || []).join('\n'))}</textarea></label>
    <div class="sheet-foot">
      ${id ? '<button type="button" class="icon danger-t" data-act="del" aria-label="Elimina">🗑</button>' : ''}
      <button value="cancel" formnovalidate class="ghost">Annulla</button>
      <button value="save" class="primary grow">Salva</button>
    </div>`, {
    del: async () => {
      const ok = await ask({
        title: `Eliminare "${ex.name}"?`,
        text: `Sparisce da tutte le schede${n ? ` insieme alle sue ${n} registrazioni` : ''}.`,
        ok: 'Elimina', danger: true,
      });
      if (!ok) return;
      const snap = { ex: clone(ex), logs: clone(logsOf(id)), plans: clone(state.plans) };
      await deleteExercise(id, snap.logs.map((l) => l.id));
      state.plans.forEach((p) => { p.items = p.items.filter((x) => x !== id); });
      await savePlans();
      await load(); closeDialog(); render();
      toast('Esercizio eliminato', async () => {
        await db.put('exercises', snap.ex);
        for (const l of snap.logs) await db.put('logs', l);
        state.plans = snap.plans; await savePlans();
        await load(); render();
      });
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
        alts: fd.getAll('alts').map(String),
        sets: Math.max(1, Number(fd.get('sets')) || 3),
        reps: Math.max(1, Number(fd.get('reps')) || 10),
        step: noWeight({ kind }) ? 0 : Math.max(0, Number(fd.get('step')) || 0),
        start: noWeight({ kind }) || fd.get('start') === '' ? null : Math.max(0, round(Number(fd.get('start')))),
        setup: String(fd.get('setup') || '').trim(),
        order: ex.id ? ex.order : Math.max(-1, ...state.exercises.map((e) => e.order)) + 1,
      };
      if (!item.name) return false;
      await db.put('exercises', item);
      const target = planById(addToPlan);
      if (!ex.id && target && !target.items.includes(item.id)) { target.items.push(item.id); await savePlans(); }
      await load(); render(); toast('Salvato');
    },
  });
}

async function movePlanItem(id, d) {
  const plan = planById(state.planView);
  const i = plan.items.indexOf(id);
  const j = i + d;
  if (i < 0 || j < 0 || j >= plan.items.length) return;
  [plan.items[i], plan.items[j]] = [plan.items[j], plan.items[i]];
  await savePlans(); buzz(8); render();
}

async function removeFromPlan(id) {
  const plan = planById(state.planView);
  const i = plan.items.indexOf(id);
  plan.items = plan.items.filter((x) => x !== id);
  await savePlans(); render();
  toast(`Tolto da ${plan.name}`, async () => { plan.items.splice(i, 0, id); await savePlans(); render(); });
}

async function newPlan() {
  const name = await ask({ title: 'Nuova scheda', text: 'Dai un nome alla scheda.', input: 'Scheda personale', ok: 'Crea' });
  if (!name) return;
  const p = { id: uid(), name, desc: '', items: [] };
  state.plans.push(p);
  state.planView = p.id;
  await savePlans(); render();
}

async function renamePlan() {
  const plan = planById(state.planView);
  const name = await ask({ title: 'Rinomina scheda', input: plan.name, ok: 'Salva' });
  if (!name) return;
  plan.name = name;
  await savePlans(); render();
}

async function deletePlan() {
  const plan = planById(state.planView);
  if (state.plans.length === 1) { toast('Serve almeno una scheda'); return; }
  if (!await ask({ title: `Eliminare "${plan.name}"?`, text: 'Gli esercizi e lo storico restano.', ok: 'Elimina', danger: true })) return;
  const snap = { plans: clone(state.plans), active: state.settings.activePlan, week: clone(state.settings.week) };
  state.plans = state.plans.filter((p) => p.id !== plan.id);
  for (const k of Object.keys(state.settings.week)) if (state.settings.week[k] === `plan:${plan.id}`) delete state.settings.week[k];
  if (state.settings.activePlan === plan.id) state.settings.activePlan = state.plans[0].id;
  await saveSettings();
  state.planView = state.settings.activePlan;
  await savePlans(); render();
  toast('Scheda eliminata', async () => {
    state.plans = snap.plans; state.settings.activePlan = snap.active; state.settings.week = snap.week; state.planView = plan.id;
    await savePlans(); await saveSettings(); render();
  });
}

async function usePlan(id) {
  state.settings.activePlan = id;
  await saveSettings(); buzz(8);
  if (state.tab === 'plan') toast(`Oggi: ${planById(id).name}`);
  render();
}

/* ---------- Dati ---------- */
async function renderData() {
  const persisted = await navigator.storage?.persisted?.();
  const est = await navigator.storage?.estimate?.();
  const last = state.settings.lastBackup ? new Date(state.settings.lastBackup).toLocaleString('it-IT') : 'mai';
  view.innerHTML = `
    <section class="panel">
      <h3>⚙️ Impostazioni</h3>
      <label class="field row"><span>Recupero tra le serie</span>
        <select id="set-rest">${[45, 60, 75, 90, 120, 150, 180].map((s) => `<option value="${s}" ${s === state.settings.restSec ? 'selected' : ''}>${s} s</option>`).join('')}</select></label>
      <label class="field row switch"><span>Avvia il timer quando segni una serie</span>
        <input type="checkbox" id="set-auto" ${state.settings.autoRest ? 'checked' : ''}></label>
      <label class="field row"><span>Inizio scheda cartacea</span><input type="date" id="set-start" value="${state.settings.startDate}"></label>
    </section>
    <section class="panel">
      <h3>🔒 Dove sono i tuoi dati</h3>
      <p>Solo in questo browser, su questo telefono. Nessun server, nessun account: GitHub ospita solo il codice dell'app.</p>
      <p class="hint">Archiviazione protetta: <strong>${persisted ? 'sì ✓' : 'no'}</strong>${est?.usage != null ? ` · ${(est.usage / 1024).toFixed(0)} KB usati` : ''}</p>
      ${persisted ? '' : '<p class="hint">Senza protezione il browser potrebbe cancellare i dati se manca spazio. Installare l\'app sulla schermata Home di solito la attiva.</p><button type="button" class="ghost" data-persist>Richiedi protezione</button>'}
    </section>
    <section class="panel">
      <h3>💾 Backup</h3>
      <p>${state.logs.length} registrazioni · ${state.exercises.length} esercizi · ${state.plans.length} schede<br><span class="hint">Ultimo backup: ${last}</span></p>
      <p class="hint">Se cancelli i dati del browser o disinstalli l'app, i dati si perdono. Esporta un backup ogni tanto.</p>
      <div class="actions">
        <button type="button" class="primary" data-export>Esporta backup</button>
        <label class="ghost button">Importa…<input type="file" accept="application/json,.json" id="import" hidden></label>
      </div>
    </section>
    <section class="panel">
      <h3>Zona pericolosa</h3>
      <button type="button" class="danger" data-reset>Cancella tutto e ripristina le schede iniziali</button>
    </section>
    <p class="hint center">Gym · v6</p>`;
}

async function exportData() {
  const data = {
    app: 'gym', version: SCHEMA, exportedAt: new Date().toISOString(),
    exercises: state.exercises, logs: state.logs, plans: state.plans, sessions: state.sessions,
    settings: { ...state.settings, lastBackup: null },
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
  const ok = await ask({
    title: 'Importare il backup?',
    text: `Sostituisce i dati attuali con ${data.logs.length} registrazioni e ${data.exercises.length} esercizi.`,
    ok: 'Importa', danger: true,
  });
  if (!ok) return;
  const settings = { ...state.settings, ...(data.settings || {}), lastBackup: new Date().toISOString() };
  const meta = [{ key: 'seeded', value: true }, { key: 'settings', value: settings }];
  if (Array.isArray(data.plans)) meta.push({ key: 'plans', value: data.plans }, { key: 'schema', value: Math.min(Number(data.version) || 4, SCHEMA) });
  if (Array.isArray(data.sessions)) meta.push({ key: 'sessions', value: data.sessions });
  await replaceAll({ exercises: data.exercises, logs: data.logs, meta });
  await load(); await migrate(); render(); toast('Backup importato');
}

async function resetAll() {
  const ok = await ask({ title: 'Cancellare tutto?', text: 'Registrazioni, schede e impostazioni tornano come all\'inizio. Non si può annullare: esporta prima un backup se ti serve.', ok: 'Cancella tutto', danger: true });
  if (!ok) return;
  await replaceAll({});
  state.settings = { startDate: isoDay(), restSec: 90, autoRest: true, lastBackup: null, activePlan: 'rodaggio', week: {}, weekAppliedOn: null };
  state.plans = []; state.sessions = [];
  await seed(); await load(); await migrate(); render(); toast('Dati cancellati');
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

/* ---------- fogli, conferme e avvisi ---------- */
const dlg = $('#dlg');
const form = $('#dlg-form');
const askDlg = $('#ask');
const toastEl = $('#toast');
let handlers = {};

// timer e avvisi devono stare nel "top layer" del foglio aperto per restare visibili
const floatTo = (host) => host.append(timerEl, toastEl);

function openDialog(html, h = {}) {
  form.innerHTML = html;
  handlers = h;
  floatTo(dlg);
  if (!dlg.open) dlg.showModal();
  form.scrollTop = 0;
}
function closeDialog() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => { handlers.close?.(); floatTo(document.body); });

// Conferma o richiesta di testo dentro l'app (al posto di confirm/prompt)
function ask({ title, text = '', ok = 'OK', danger = false, input = null }) {
  return new Promise((resolve) => {
    const f = askDlg.querySelector('form');
    f.querySelector('h3').textContent = title;
    f.querySelector('p').textContent = text;
    f.querySelector('p').hidden = !text;
    const inp = f.elements.answer;
    inp.hidden = input === null;
    inp.required = input !== null;
    inp.value = input ?? '';
    const yes = f.querySelector('[value="yes"]');
    yes.textContent = ok;
    yes.className = danger ? 'danger-fill' : 'primary';
    askDlg.returnValue = '';
    askDlg.addEventListener('close', () => {
      const confirmed = askDlg.returnValue === 'yes';
      resolve(input === null ? confirmed : (confirmed ? inp.value.trim() || null : null));
    }, { once: true });
    askDlg.showModal();
    if (input !== null) { inp.focus(); inp.select(); }
  });
}
askDlg.addEventListener('click', (e) => { if (e.target === askDlg) askDlg.close('no'); });

form.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.step) {
    const inp = form.elements[b.dataset.step];
    const next = (Number(inp.value) || 0) + Number(b.dataset.d) * Number(inp.dataset.inc || 1);
    inp.value = Math.max(0, round(next));
    inp.dispatchEvent(new Event('input', { bubbles: true }));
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
function toast(msg, undo) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Annulla</button>' : ''}`;
  toastEl.hidden = false;
  if (undo) {
    toastEl.querySelector('button').onclick = async () => {
      toastEl.hidden = true;
      await undo();
      buzz(10);
    };
  }
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.hidden = true; }, undo ? 6000 : 2200);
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
  if (d.log) openLog(d.log, d.replaces ? { replaces: d.replaces } : {});
  else if ('rest' in d) startRest();
  else if (d.goto) setTab(d.goto);
  else if (d.useplan) usePlan(d.useplan);
  else if (d.viewplan) { state.planView = d.viewplan; render(); }
  else if (d.wday) openWeekday(Number(d.wday));
  else if ('newplan' in d) newPlan();
  else if ('renplan' in d) renamePlan();
  else if ('delplan' in d) deletePlan();
  else if ('addto' in d) openAddToPlan();
  else if (d.unplan) removeFromPlan(d.unplan);
  else if (d.hist) { state.histEx = d.hist; render(); }
  else if (d.dellog) {
    const log = state.logs.find((l) => l.id === d.dellog);
    if (!log) return;
    const snap = clone(log);
    await db.del('logs', log.id); await load(); render();
    toast('Registrazione eliminata', async () => { await db.put('logs', snap); await load(); render(); });
  }
  else if ('edit' in d) openExercise(d.edit || null);
  else if (d.move) movePlanItem(d.move, Number(d.d));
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

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { pendingFlush?.(); return; }
  await applyWeekPlan();
  if (state.tab === 'today') render();
});

/* ---------- aggiornamenti dell'app ---------- */
async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('./sw.js');
  const updateBtn = $('#update');
  const offer = (worker) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    updateBtn.hidden = false;
    updateBtn.onclick = () => {
      updateBtn.innerHTML = 'Aggiornamento…';
      worker.postMessage('skip-waiting');
    };
  };
  offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !updateBtn.onclick) return;
    reloading = true;
    location.reload();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

/* ---------- avvio ---------- */
async function init() {
  await load();
  if (!state.exercises.length && !(await db.get('meta', 'seeded'))) { await seed(); await load(); }
  await migrate();
  await applyWeekPlan();
  render();
  navigator.storage?.persist?.().catch(() => {});
  registerSW().catch(() => {});
}

init().catch((err) => {
  view.innerHTML = `<p class="empty">Impossibile aprire il database: ${esc(err?.message || err)}</p>`;
});
