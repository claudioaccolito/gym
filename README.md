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
- **Attrezzo occupato:** per ogni esercizio ci sono delle alternative (es. chest press → panca con manubri). L'esercizio della scheda risulta fatto e lo storico resta separato.
- **Peso per serie:** puoi segnare un peso diverso in ogni serie (es. 25/25/20 kg).
- **Stallo:** dopo 3 sedute di fila allo stesso peso senza completare le serie, l'app propone di scendere del ~10% e risalire.
- **Durata reale** della sessione, confrontata con la stima, e durata media in Progressi.
- **La tua settimana:** programmi palestra e corsa (facile, ripetute, lungo) per ogni giorno; la scheda del giorno si attiva da sola e ti avvisa se metti le gambe il giorno prima di ripetute o lungo.
- Conferme dentro l'app e **Annulla** dopo ogni eliminazione.
- Funziona offline e si installa sulla schermata Home.

## Pubblicazione

Ogni push su `main` avvia la GitHub Action **Test e pubblicazione** (`.github/workflows/deploy.yml`):

1. esegue i test end-to-end (`tests/e2e.py`, Playwright + Chromium);
2. se passano, scrive l'hash del commit in `VERSION` dentro `sw.js` e pubblica sul ramo `gh-pages`, da cui GitHub Pages serve l'app.

Se un test fallisce, l'app online non cambia. Sul telefono compare **"Nuova versione disponibile · Aggiorna"**: l'aggiornamento parte solo quando lo tocchi, così non cambia a metà allenamento.

### Test in locale

```bash
pip install playwright && python -m playwright install chromium
python tests/e2e.py
```

## Prima pubblicazione (storico)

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

Il service worker tiene in cache tutti i file della versione corrente (`gym-<VERSION>`). Quando la Action pubblica un `sw.js` con una `VERSION` nuova, il browser scarica la nuova versione in background e l'app mostra il pulsante **Aggiorna**. In locale `VERSION` vale `dev`.

## Struttura

```
index.html            shell dell'app
style.css             stile (tema scuro/chiaro automatico)
app.js                logica e viste
tests/e2e.py          test end-to-end
.github/workflows/    test e pubblicazione automatica
icons.js              pittogrammi SVG degli esercizi
db.js                 wrapper IndexedDB
sw.js                 service worker (offline)
manifest.webmanifest  manifest PWA
icons/                icone
```

## Formato dei dati

```js
// esercizio
{ id, name, kind: 'machine'|'dumbbell'|'barbell'|'bodyweight', sets, reps, step, setup, order, icon, muscle, tips: [], alts: [exId], start }
// registrazione
{ id, exId, planId, replaces?, date: 'YYYY-MM-DD', ts, kg, kgs: [25, 25, 20], reps: [10, 10, 9], rpe, note }
// sessione (in meta 'sessions')
{ date, planId, start, end }
// scheda (in meta 'plans')
{ id, name, desc, items: [exId, ...] }
```
