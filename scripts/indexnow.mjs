// Invio a IndexNow (Bing, Yandex, Seznam, Naver) DOPO la pubblicazione in produzione.
//
// Lo lancia .github/workflows/indexnow.yml quando Vercel comunica a GitHub che un deploy di
// produzione è andato a buon fine: a quel punto castelgandolfo.eu serve già le pagine nuove
// e il file della chiave, quindi il motore di ricerca le trova davvero.
//
// Cosa invia:
//  - le pagine HTML cambiate nel commit pubblicato (articolo nuovo, card del blog, pagina corretta);
//  - tutto il sito se il commit aggiunge il file della chiave (primo invio).
// Uso: node scripts/indexnow.mjs            (nella cartella del repository, commit pubblicato in HEAD)
//      node scripts/indexnow.mjs --dry-run  (mostra cosa invierebbe, senza inviare)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const SITE = 'https://castelgandolfo.eu';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const DRY_RUN = process.argv.includes('--dry-run');
// stesse esclusioni di scripts/build.mjs
const EXCLUDE_DIRS = new Set(['.git', 'node_modules', 'dist', 'scripts', '.vercel', '.github', 'seo']);

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!EXCLUDE_DIRS.has(e.name)) out.push(...walk(dir, r)); }
    else out.push(r);
  }
  return out;
}

// stessa logica di scripts/build.mjs: index.html -> /, en/index.html -> /en, blog/x.html -> /blog/x
function fileToPath(rel) {
  let p = '/' + rel.replace(/\.html$/, '');
  if (p.endsWith('/index')) p = p.slice(0, -'/index'.length);
  return p || '/';
}
const absUrl = (p) => (p === '/' ? SITE + '/' : SITE + p);
const isPage = (f) => f.endsWith('.html') && !/^404\.html$/.test(f) && !/^google[0-9a-f]+\.html$/.test(f)
  && !f.split('/').slice(0, -1).some((d) => EXCLUDE_DIRS.has(d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, opts = {}, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(timer); }
}

async function main() {
  const keyFile = fs.readdirSync(ROOT).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  if (!keyFile) { console.log('IndexNow: nessun file chiave, niente da fare'); return 0; }
  const key = keyFile.slice(0, -4);
  if (fs.readFileSync(path.join(ROOT, keyFile), 'utf8').trim() !== key) {
    console.error(`IndexNow: ${keyFile} non contiene la chiave`);
    return 1;
  }

  let changed;
  try {
    changed = execFileSync('git', ['diff', '--name-only', 'HEAD~1', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
      .toString().split('\n').filter(Boolean);
  } catch (e) {
    console.error('IndexNow: commit precedente non disponibile, invio saltato');
    return 1;
  }

  const files = changed.includes(keyFile)
    ? walk(ROOT).filter(isPage)
    : changed.filter((f) => isPage(f) && fs.existsSync(path.join(ROOT, f)));
  const urlList = [...new Set(files.map(fileToPath))].sort().map(absUrl).slice(0, 10000);
  if (!urlList.length) { console.log('IndexNow: nessuna pagina cambiata in questo commit'); return 0; }
  console.log(`IndexNow: ${urlList.length} URL ${changed.includes(keyFile) ? '(primo invio, tutto il sito)' : 'cambiati'}`);
  for (const u of urlList.slice(0, 10)) console.log('  ' + u);
  if (urlList.length > 10) console.log(`  … e altri ${urlList.length - 10}`);
  if (DRY_RUN) { console.log('IndexNow: --dry-run, niente inviato'); return 0; }

  // il deploy è già online, ma prima di inviare si attende che il dominio serva la chiave
  // (fino a 2 minuti); se il controllo non riesce si invia comunque e decide la risposta del servizio
  let live = false;
  for (let i = 0; i < 12 && !live; i++) {
    try {
      const r = await fetchWithTimeout(`${SITE}/${keyFile}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } }, 10000);
      live = r.ok && (await r.text()).trim() === key;
    } catch {}
    if (!live) await sleep(10000);
  }
  console.log(live ? 'IndexNow: chiave raggiungibile sul sito' : 'IndexNow: chiave non verificata dal runner, invio comunque');

  const res = await fetchWithTimeout(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${keyFile}`, urlList })
  });
  const body = (await res.text()).slice(0, 300);
  console.log(`IndexNow: risposta ${res.status}${body ? ' ' + body : ''}`);
  // 200 = ricevuto, 202 = ricevuto con verifica della chiave in corso
  return res.status === 200 || res.status === 202 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error('IndexNow: errore', e.message);
  process.exit(1);
});
