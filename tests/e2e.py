"""Test end-to-end di Gym (Playwright + Chromium).

Esecuzione:
    pip install playwright && python -m playwright install chromium
    python tests/e2e.py

Serve una copia dell'app da una cartella temporanea, così il test
dell'aggiornamento può modificare sw.js senza toccare il repository.
"""
import functools
import http.server
import json
import re
import shutil
import sys
import tempfile
import threading
from datetime import date, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
FILES = ['index.html', 'style.css', 'app.js', 'db.js', 'icons.js', 'sw.js', 'manifest.webmanifest', 'icons']

# ---------- server statico ----------
site = Path(tempfile.mkdtemp(prefix='gym-e2e-'))
for f in FILES:
    src = ROOT / f
    (shutil.copytree if src.is_dir() else shutil.copy)(src, site / f)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(site)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_address[1]}/'

# ---------- utilità ----------
DB_READ = """async (store) => {
  const r = indexedDB.open('gym'); await new Promise(o => r.onsuccess = o);
  const t = r.result.transaction(store);
  const q = t.objectStore(store).getAll();
  const out = await new Promise(o => q.onsuccess = () => o(q.result)); r.result.close(); return out;
}"""
DB_WRITE = """async ([store, values, deletes]) => {
  const r = indexedDB.open('gym'); await new Promise(o => r.onsuccess = o);
  const t = r.result.transaction(store, 'readwrite'); const s = t.objectStore(store);
  (deletes || []).forEach(k => s.delete(k)); (values || []).forEach(v => s.put(v));
  await new Promise(o => t.oncomplete = o); r.result.close();
}"""

TODAY = date.today()
def ago(n): return (TODAY - timedelta(days=n)).isoformat()


class Ctx:
    def __init__(self, browser):
        self.context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='it-IT', accept_downloads=True)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.page.goto(URL)
        self.page.wait_for_selector('.card')

    def read(self, store): return self.page.evaluate(DB_READ, store)
    def write(self, store, values=(), deletes=()): self.page.evaluate(DB_WRITE, [store, list(values), list(deletes)])
    def meta(self, key): return next((m['value'] for m in self.read('meta') if m['key'] == key), None)
    def ex(self, name): return next(e for e in self.read('exercises') if e['name'] == name)
    def reload(self):
        self.page.reload(); self.page.wait_for_selector('.card')
    def card(self, name):
        title = self.page.locator('.name', has_text=re.compile('^' + re.escape(name)))
        return self.page.locator('#view .list .card').filter(has=title).first
    def save(self):
        self.page.click('#dlg button[value=save]'); self.page.wait_for_selector('#dlg', state='hidden')
    def close(self):
        assert not self.errors, f'Errori in console: {self.errors}'
        self.context.close()


TESTS = []
def test(fn): TESTS.append(fn); return fn


# ---------- test ----------
@test
def installazione_pulita(b):
    c = Ctx(b)
    plans = c.meta('plans')
    assert [p['name'] for p in plans] == ['Rodaggio', 'Completo A', 'Completo B'], plans
    assert len(c.read('exercises')) == 16
    assert len(plans[0]['items']) == 9 and len(plans[1]['items']) == 6 and len(plans[2]['items']) == 6
    assert c.meta('schema') == 5
    assert c.ex('Chest press')['alts'], 'alternative mancanti'
    expect(c.page.locator('.hero')).to_contain_text('Rodaggio · 9 esercizi')
    c.close()


@test
def progressione_aumenta(b):
    c = Ctx(b)
    c.card('Chest press').click()
    expect(c.page.locator('input[name=kg]')).to_have_value('20')
    expect(c.page.locator('input[name=k2]')).to_have_value('20')
    c.save()
    logs = c.read('logs'); assert len(logs) == 1 and logs[0]['kgs'] == [20, 20, 20] and logs[0]['planId'] == 'rodaggio'
    logs[0]['date'] = ago(3); c.write('logs', logs); c.reload()
    expect(c.card('Chest press')).to_contain_text('Aumenta')
    c.card('Chest press').click()
    expect(c.page.locator('input[name=kg]')).to_have_value('25')
    c.close()


@test
def peso_diverso_per_serie(b):
    c = Ctx(b)
    c.card('Chest press').click()
    c.page.fill('input[name=k2]', '15')
    c.page.click('#dlg [data-step=kg][data-d="1"]')  # il peso principale non tocca la serie cambiata a mano
    expect(c.page.locator('input[name=k0]')).to_have_value('25')
    expect(c.page.locator('input[name=k2]')).to_have_value('15')
    c.save()
    log = c.read('logs')[0]
    assert log['kgs'] == [25, 25, 15] and log['kg'] == 25, log
    log['date'] = ago(2); c.write('logs', [log]); c.reload()
    expect(c.card('Chest press')).to_contain_text('Mantieni')  # serie a pesi diversi: niente aumento
    c.page.click('[data-tab=history]')
    c.page.click('.chip[data-hist]', timeout=2000)
    expect(c.page.locator('.log-list')).to_contain_text('25/25/15 kg')
    c.close()


@test
def stallo_propone_scarico(b):
    c = Ctx(b)
    ex = c.ex('Chest press')
    c.write('logs', [{'id': f's{i}', 'exId': ex['id'], 'date': ago(9 - i * 3), 'ts': i, 'kg': 30, 'kgs': [30, 30, 30], 'reps': [10, 8, 7], 'rpe': 9, 'note': ''} for i in range(3)])
    c.reload()
    expect(c.card('Chest press')).to_contain_text('Scarica')
    c.card('Chest press').click()
    expect(c.page.locator('input[name=kg]')).to_have_value('25')
    expect(c.page.locator('.tip.down')).to_be_visible()
    c.close()


@test
def alternativa_attrezzo_occupato(b):
    c = Ctx(b)
    c.card('Chest press').click()
    c.page.locator('#dlg .alts .chip', has_text='Panca piana manubri').click()
    expect(c.page.locator('#dlg h2')).to_have_text('Panca piana manubri')
    expect(c.page.locator('#dlg')).to_contain_text('al posto di Chest press')
    c.save()
    expect(c.card('Chest press')).to_contain_text('fatto con Panca piana manubri')
    expect(c.card('Chest press')).to_contain_text('Fatto')
    expect(c.card('Panca piana manubri')).not_to_contain_text('Fatto')
    log = c.read('logs')[0]
    assert log['exId'] == c.ex('Panca piana manubri')['id'] and log['replaces'] == c.ex('Chest press')['id']
    c.card('Chest press').click()  # riapre la registrazione dell'alternativa
    expect(c.page.locator('#dlg h2')).to_have_text('Panca piana manubri')
    c.close()


@test
def salvataggio_automatico_serie(b):
    c = Ctx(b)
    c.card('Chest press').click()
    c.page.click('#dlg .setrow[data-set="0"] .check')
    c.page.wait_for_timeout(300)
    logs = c.read('logs')
    assert len(logs) == 1 and logs[0]['done'] == [True, False, False] and logs[0]['complete'] is False, logs
    # cambio le ripetizioni della seconda serie dopo il primo ✓: salvate in automatico
    c.page.click('#dlg [data-step=r1][data-d="-1"]')
    c.page.wait_for_timeout(800)
    assert c.read('logs')[0]['reps'][1] == 9
    # chiudo senza salvare e ricarico l'app: l'esercizio è "in corso"
    c.page.click('#dlg button[value=cancel]')
    c.reload()
    expect(c.card('Chest press')).to_contain_text('In corso 1/3')
    expect(c.page.locator('.hero')).to_contain_text('0/9')  # non conta come completato
    expect(c.page.locator('.hero .primary')).to_have_text('Riprendi: Chest press')
    # riapro: la serie 1 è spuntata, le altre no
    c.card('Chest press').click()
    expect(c.page.locator('#dlg .setrow[data-set="0"]')).to_have_class(re.compile('ok'))
    expect(c.page.locator('#dlg .setrow[data-set="1"]')).not_to_have_class(re.compile('ok'))
    expect(c.page.locator('input[name=r1]')).to_have_value('9')
    c.page.click('#dlg .setrow[data-set="1"] .check')
    c.page.click('#dlg .setrow[data-set="2"] .check')
    c.page.wait_for_timeout(300)
    log = c.read('logs')[0]
    assert log['complete'] is True and log['done'] == [True, True, True], log
    expect(c.page.locator('#dlg button[value=save]')).to_have_text('Fatto ✓ Chiudi')
    c.page.click('#dlg button[value=save]')
    expect(c.card('Chest press')).to_contain_text('Fatto')
    # 10/9/10 non è tutto completo: niente aumento
    log['date'] = ago(2); c.write('logs', [log]); c.reload()
    expect(c.card('Chest press')).to_contain_text('Mantieni')
    c.close()


@test
def bozza_abbandonata_non_fa_aumentare(b):
    c = Ctx(b)
    ex = c.ex('Chest press')
    c.write('logs', [{'id': 'd1', 'exId': ex['id'], 'date': ago(3), 'ts': 1, 'kg': 20, 'kgs': [20, 20, 20],
                      'reps': [10, 10, 10], 'done': [True, False, False], 'complete': False, 'rpe': 7, 'note': ''}])
    c.reload()
    expect(c.card('Chest press')).to_contain_text('Mantieni')
    c.card('Chest press').click()
    expect(c.page.locator('input[name=kg]')).to_have_value('20')
    expect(c.page.locator('#dlg .prev')).to_contain_text('1 di 3 serie')
    # togliere l'unica spunta elimina la bozza
    c.page.click('#dlg .setrow[data-set="0"] .check'); c.page.wait_for_timeout(300)
    c.page.click('#dlg .setrow[data-set="0"] .check'); c.page.wait_for_timeout(300)
    assert [l['id'] for l in c.read('logs')] == ['d1']
    c.close()


@test
def elimina_e_annulla(b):
    c = Ctx(b)
    c.card('Leg extension').click(); c.save()
    c.page.click('[data-tab=history]')
    c.page.click('[data-dellog]')
    assert len(c.read('logs')) == 0
    c.page.click('#toast button')
    c.page.wait_for_timeout(200)
    assert len(c.read('logs')) == 1
    c.close()


@test
def schede_finestre_in_app(b):
    c = Ctx(b)
    c.page.click('[data-tab=plan]')
    c.page.click('[data-newplan]')
    expect(c.page.locator('#ask')).to_be_visible()
    c.page.fill('#ask input[name=answer]', 'Petto extra')
    c.page.click('#ask button[value=yes]')
    expect(c.page.locator('.plan-head h3')).to_have_text('Petto extra')
    c.page.click('[data-addto]')
    c.page.locator('#dlg [data-act=pick]', has_text='Pectoral machine').click()
    c.page.click('#dlg button[value=cancel]')
    assert len(next(p for p in c.meta('plans') if p['name'] == 'Petto extra')['items']) == 1
    # togli dalla scheda e annulla
    c.page.click('[data-unplan]')
    assert len(next(p for p in c.meta('plans') if p['name'] == 'Petto extra')['items']) == 0
    c.page.click('#toast button'); c.page.wait_for_timeout(200)
    assert len(next(p for p in c.meta('plans') if p['name'] == 'Petto extra')['items']) == 1
    # elimina scheda: annulla nella conferma, poi conferma
    c.page.click('[data-delplan]'); c.page.click('#ask button[value=no]')
    assert len(c.meta('plans')) == 4
    c.page.click('[data-delplan]'); c.page.click('#ask button[value=yes]')
    c.page.wait_for_timeout(200)
    assert len(c.meta('plans')) == 3
    c.close()


@test
def settimana_programma_e_avvisi(b):
    c = Ctx(b)
    wd_today = (TODAY.weekday() + 1) % 7  # JS: 0 = domenica
    c.page.click(f'.wday[data-wday="{wd_today}"]')
    c.page.locator('#dlg .radio-opt', has_text='Completo B').click()
    c.save()
    expect(c.page.locator('.chips.plans .chip[aria-pressed=true]')).to_have_text('Completo B')
    # A il giorno prima del lungo -> avviso
    d1, d2 = (wd_today + 2) % 7, (wd_today + 3) % 7
    c.page.click(f'.wday[data-wday="{d1}"]'); c.page.locator('#dlg .radio-opt', has_text='Completo A').click(); c.save()
    c.page.click(f'.wday[data-wday="{d2}"]'); c.page.locator('#dlg .radio-opt', has_text='Lungo').click(); c.save()
    expect(c.page.locator('.warn')).to_contain_text('Completo A lavora le gambe')
    # il giorno dopo la scheda si attiva da sola (simulato azzerando weekAppliedOn)
    s = c.meta('settings'); s['activePlan'] = 'rodaggio'; s['weekAppliedOn'] = None
    c.write('meta', [{'key': 'settings', 'value': s}]); c.reload()
    expect(c.page.locator('.chips.plans .chip[aria-pressed=true]')).to_have_text('Completo B')
    c.close()


@test
def durata_sessione(b):
    c = Ctx(b)
    c.page.click('.chips.plans .chip[data-useplan=full-a]')
    for name in ['Leg press', 'Chest press', 'Pulley basso', 'Shoulder press', 'Leg curl', 'Plank']:
        c.card(name).click()
        c.page.click('#dlg .setrow[data-set="0"] .check')
        c.save()
    sess = c.meta('sessions')
    assert len(sess) == 1 and sess[0]['planId'] == 'full-a' and sess[0]['end'] >= sess[0]['start']
    expect(c.page.locator('.hero')).to_contain_text('Allenamento completato')
    expect(c.page.locator('.hero')).to_contain_text('completati in')
    c.close()


@test
def backup_esporta_importa(b):
    c = Ctx(b)
    c.card('Chest press').click(); c.save()
    c.page.click('[data-tab=data]')
    with c.page.expect_download() as dl:
        c.page.click('[data-export]')
    path = dl.value.path()
    data = json.loads(Path(path).read_text())
    assert data['app'] == 'gym' and len(data['logs']) == 1 and len(data['plans']) == 3
    c.page.click('[data-reset]'); c.page.click('#ask button[value=yes]'); c.page.wait_for_timeout(300)
    assert len(c.read('logs')) == 0
    c.page.set_input_files('#import', path)
    c.page.click('#ask button[value=yes]'); c.page.wait_for_timeout(400)
    assert len(c.read('logs')) == 1 and len(c.meta('plans')) == 3
    c.close()


@test
def migrazione_da_v3(b):
    c = Ctx(b)
    extra = ['Leg press', 'Pulley basso (rematore seduto)', 'Shoulder press macchina', 'Leg curl', 'Calf raise', 'Face pull', 'Plank']
    exs = c.read('exercises')
    old = [dict((k, v) for k, v in e.items() if k != 'alts') for e in exs if e['name'] not in extra]
    c.write('exercises', old, [e['id'] for e in exs if e['name'] in extra])
    c.write('meta', [{'key': 'schema', 'value': 3}], ['plans'])
    c.reload()
    assert [p['name'] for p in c.meta('plans')] == ['Rodaggio', 'Completo A', 'Completo B']
    assert len(c.read('exercises')) == 16 and c.meta('schema') == 5
    assert all('alts' in e for e in c.read('exercises'))
    c.close()


@test
def aggiornamento_con_avviso(b):
    c = Ctx(b)
    c.page.evaluate('navigator.serviceWorker.ready')
    c.reload()  # ora la pagina è controllata dal service worker
    assert c.page.evaluate('!!navigator.serviceWorker.controller')
    sw = site / 'sw.js'
    original = sw.read_text()
    sw.write_text(re.sub(r"const VERSION = '[^']*'", "const VERSION = 'test-next'", original))
    try:
        c.page.evaluate('navigator.serviceWorker.getRegistration().then(r => r.update())')
        expect(c.page.locator('#update')).to_be_visible(timeout=10000)
        c.page.click('#update')
        c.page.wait_for_load_state('load')
        c.page.wait_for_selector('.card')
        expect(c.page.locator('#update')).to_be_hidden()
        assert 'gym-test-next' in c.page.evaluate('caches.keys()')
    finally:
        sw.write_text(original)
    c.close()


# ---------- esecuzione ----------
def main():
    failed = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for t in TESTS:
            try:
                t(browser)
                print(f'  ✓ {t.__name__}')
            except Exception as e:  # noqa: BLE001
                failed += 1
                print(f'  ✗ {t.__name__}: {e}')
        browser.close()
    server.shutdown()
    shutil.rmtree(site, ignore_errors=True)
    print(f'\n{len(TESTS) - failed}/{len(TESTS)} test superati')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
