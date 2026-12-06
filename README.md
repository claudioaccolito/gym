# Gym 🏋️

Diario di allenamento in palestra, come PWA in JavaScript puro: nessun framework, nessuna build, nessuna dipendenza.

**Privacy:** i dati (pesi, ripetizioni, note) restano solo nel browser del dispositivo, in IndexedDB. Non c'è nessun server e nessun account. GitHub Pages serve solo i file statici dell'app.

## Funzioni

- **Icone e istruzioni:** ogni esercizio ha un pittogramma dell'attrezzo, i muscoli coinvolti e i passaggi di "Come si esegue".
- **Più schede:** *Rodaggio* (la scheda della palestra), *Completo A* e *Completo B* (corpo intero, ~45 min, da alternare), più quelle che crei tu. Ogni scheda mostra la durata stimata; lo storico di un esercizio è condiviso tra le schede.
- **Oggi:** avanzamento dell'allenamento (es. 3/9) con il pulsante per il prossimo esercizio, e gli esercizi della scheda con l'ultimo peso e l'indicazione *↑ Aumenta / = Mantieni*. Tocchi un esercizio, l'app ti propone il peso (già aumentato se l'ultima volta hai completato tutte le serie) e segni le ripetizioni serie per serie, la fatica (1–10) e le note.
- **Serie una alla volta:** tocchi ✓ a fine serie e parte da solo il timer di recupero (si disattiva in Scheda).
- **Timer di recupero** (90 s di default, regolabile) con vibrazione e beep; tiene lo schermo acceso mentre conta.
- **Progressi:** statistiche, record personale, grafico dell'andamento per esercizio, elenco delle sedute e tabella "Sett. 1/2/3" da ricopiare sulla scheda cartacea.
- **Scheda:** puoi aggiungere, modificare, riordinare ed eliminare esercizi. Per ognuno imposti il tipo di carico (macchina, manubri, bilanciere, corpo libero), l'incremento in kg e le regolazioni della macchina.
- **Dati:** export/import di un backup JSON, stato dell'archiviazione persistente, reset.
- Funziona offline e si installa sulla schermata Home.

## Pubblicazione su GitHub Pages

```bash
git init
git add .
git commit -m "Gym v1"
git branch -M main
git remote add origin git@github.com:claudioaccolito/gym.git
git push -u origin main
```

Poi su GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
Dopo circa un minuto l'app è su `https://claudioaccolito.github.io/gym/`.

Tutti i percorsi sono relativi, quindi funziona anche in una sottocartella o su un dominio tuo (per esempio servita da Caddy nel homelab).

## Installazione sul telefono

Apri l'URL con Chrome → menu ⋮ → **Installa app** (oppure *Aggiungi a schermata Home*).
Una volta installata, il browser di solito concede l'archiviazione persistente: i dati non vengono cancellati in automatico. Lo stato è visibile nella scheda **Dati**.

## Backup

I dati spariscono se cancelli i dati del sito/browser o disinstalli l'app. Ogni tanto vai su **Dati → Esporta backup**: scarichi un file `gym-backup-AAAA-MM-GG.json`, che puoi reimportare su qualsiasi dispositivo. L'app ti ricorda di farlo se sono passati più di 14 giorni dall'ultimo backup.

## Sviluppo locale

```bash
python3 -m http.server 8000
# apri http://localhost:8000
```

Il service worker richiede HTTPS oppure `localhost`.

## Aggiornamenti

Il service worker usa una strategia *stale-while-revalidate*: dopo un push, la nuova versione viene scaricata in background e usata dall'avvio successivo. Per forzare un aggiornamento completo della cache, cambia `CACHE` in `sw.js` (es. `gym-v2`).

## Struttura

```
index.html            shell dell'app
style.css             stile (tema scuro/chiaro automatico)
app.js                logica e viste
icons.js              pittogrammi SVG degli esercizi
db.js                 wrapper IndexedDB
sw.js                 service worker (offline)
manifest.webmanifest  manifest PWA
icons/                icone
```

## Formato dei dati

```js
// esercizio
{ id, name, kind: 'machine'|'dumbbell'|'barbell'|'bodyweight', sets, reps, step, setup, order, icon, muscle, tips: [] }
// registrazione
{ id, exId, planId, date: 'YYYY-MM-DD', ts, kg, reps: [10, 10, 9], rpe, note }
// scheda (in meta 'plans')
{ id, name, desc, items: [exId, ...] }
```
