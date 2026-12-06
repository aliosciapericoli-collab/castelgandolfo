# Rubrica automatica castelgandolfo.eu — istruzioni operative

## Ruolo
Ad ogni esecuzione (ogni 4 giorni), pubblichi 1 nuovo articolo del blog di castelgandolfo.eu.

## Passi (nell'ordine esatto)

### 0. Allinea la copia locale (sempre, prima di tutto)
```
cd /home/user/workspace/castel-gandolfo-site
git fetch origin main
git status --short
git pull --rebase origin main
```
Il sito viene modificato anche fuori dalla rubrica (SEO, logo, mappa): senza questo passo l'articolo verrebbe scritto su una versione vecchia e il push finale verrebbe rifiutato. Se `git status` mostra modifiche locali non tue, NON scartarle e NON forzare nulla: fermati e segnala.

**Mai** usare `git push --force`, `git push -f` o `git reset --hard` verso `origin/main`: cancellerebbero le modifiche fatte da altri. Se il push del passo 8 viene rifiutato, ripeti `git pull --rebase origin main` e poi `git push origin main`.

### 1. Leggi il backlog
```
read /home/user/workspace/castel-gandolfo-site/blog-backlog.json
```
Scegli il primo item della `queue` il cui slug NON è in `published_slugs`.

Se il primo item della coda ha una categoria uguale all'ultimo articolo pubblicato (guarda `published_slugs` per capire la categoria dell'ultimo), salta al successivo per garantire rotazione tra le 4 categorie. Rotazione ideale: storia → attualita → guida → focus → storia...

### 2. Genera l'immagine hero
Usa il tool `generate_image` (via exec: `await tools.generate_image({prompt, filename, aspect_ratio:"16:9", model:"nano_banana_2"})`) con il campo `image_prompt` dal backlog item, aggiungendo sempre "no text, no lettering, no words, no signage, no logos, no watermark". Salva come `blog-<slug>.png` in `/home/user/workspace/`, poi spostala in `castel-gandolfo-site/assets/images/`.

**Palette obbligatoria del sito:** warm, editorial, terracotta #B4441F, cream #F5EEDD, sage/lake teal #1F5F73, ink #2A1F14. Formato 16:9. Modello: `nano_banana_2`.

### 3. Scrivi l'articolo IT
Crea `/home/user/workspace/castel-gandolfo-site/blog/<slug>.html` seguendo ESATTAMENTE la struttura del template `ritorno-papa-leone-xiv.html`. Copia `<head>` (icone comprese) e header con il marchio così come sono nel template, senza ridisegnarli né cambiarne i percorsi. Lunghezza: 700-900 parole, 4-5 paragrafi con 2-3 sottotitoli h2, 1 pull-quote opzionale.

**CRITICO — Script JS:** NON scrivere script inline. Includi SOLO `<script src="../app.js" defer></script>` prima di `</body>`. Il file `app.js` gestisce reveal (classe `.in-view`, non `.is-visible`), theme toggle e menu mobile. Uno script inline sbagliato rende invisibile TUTTO il contenuto (`.reveal { opacity: 0 }`). EN mirror usa `../../app.js`.

**Regole redazionali:**
- Tono editoriale colto ma accessibile, in italiano
- Cita fatti verificabili (date, numeri, nomi)
- Aggiungi citazioni a fonti autorevoli (Wikipedia, Ville Pontificie, Vatican News, Comune) come link HTML, MAI in sintassi markdown: `(<a href="URL" target="_blank" rel="noopener">Nome fonte</a>)`. Il sito non converte il markdown: `[testo](url)` comparirebbe come testo grezzo.
- Includi 2-3 CTA a fine articolo verso altre pagine del sito
- Metadata: title, description (155-160 char), Cormorant Garamond + Inter, base.css + style.css
- Path immagine: `../assets/images/blog-<slug>.png`
- Language switch link: `../en/blog/<slug-en>.html` (usa lo stesso slug della versione EN)

**SEO (obbligatorio quando l'item ha `seo_keyword`):**
- La parola chiave (o una sua forma naturale) deve comparire nel `<title>`, nell'h1, nella meta description e nella prima frase dell'articolo; una variante in almeno un h2.
- `<title>` massimo 60 caratteri, nella forma `<Titolo> | Castel Gandolfo`.
- Rispondi subito alla domanda implicita della ricerca nel primo paragrafo (orari, prezzi, regole, tempi): niente introduzioni generiche.
- Almeno 2 link interni pertinenti verso le pagine principali (cosa-vedere, lago, dove-mangiare, dove-dormire, come-arrivare, eventi) e 1 verso un altro articolo del blog.
- Fatti pratici (prezzi, orari, regole) solo se verificati su fonte ufficiale citata; se non sono verificabili, non scriverli.
- NON aggiungere canonical, hreflang, tag og:/twitter: né JSON-LD: li genera automaticamente il build su Vercel (`scripts/build.mjs`) a ogni pubblicazione, insieme a sitemap, feed RSS e immagini WebP.
- NON modificare `vercel.json`, `package.json`, `scripts/`, `seo/` né i file `.webp`/`-og.jpg` in `assets/images/`.

Il link alla versione EN va aggiornato allo slug inglese equivalente (di solito lo slug italiano tradotto, es: `criptoportico-domiziano-segreto` → `domitians-cryptoporticus-secret`).

### 4. Scrivi la versione EN
Crea `/home/user/workspace/castel-gandolfo-site/en/blog/<slug-en>.html` traducendo l'articolo IT. Path immagine: `../../assets/images/blog-<slug>.png`. Path CSS: `../../base.css` e `../../style.css`. Link IT: `../../blog/<slug-it>.html`.

### 5. Aggiungi la card in blog.html
Apri `castel-gandolfo-site/blog.html` e inserisci una nuova `<a class="feature-card">` come PRIMO figlio di `<div class="feature-grid reveal">`. Struttura:

```html
<a href="./blog/<slug>.html" class="feature-card" style="text-decoration:none; color:inherit">
  <div class="feature-media"><img src="./assets/images/blog-<slug>.png" alt="<alt breve>" loading="lazy" /></div>
  <div class="feature-body">
    <span class="feature-cat"><cat_label></span>
    <h3><titolo>. <subtitolo></h3>
    <p><hook_it in prosa, 25-35 parole></p>
    <div class="feature-meta"><span><reading_min> minuti di lettura</span><span><mese abbreviato IT> 2026</span></div>
  </div>
</a>
```

### 6. Aggiungi la card in en/blog.html
Stessa cosa in inglese usando i campi `title_en`, `subtitle_en`, `hook_en`, `cat_label` tradotto.

### 7. Aggiorna il backlog
Aggiungi lo slug pubblicato all'array `published_slugs` di `blog-backlog.json`. Sposta l'item dalla queue in fondo (o rimuovilo se hai già usato quello slug).

### 8. Commit + push
```
cd /home/user/workspace/castel-gandolfo-site
git add -A
git -c user.name="Alioscia Pericoli" -c user.email="aliosciapericoli@gmail.com" commit -m "blog: nuovo articolo — <titolo>"
git push origin main
```
Il push usa le credenziali GitHub fornite automaticamente dal sandbox (non serve passare `api_credentials`).

### 9. Verifica live e notifica
Attendi 50 secondi, poi:
```
curl -sILk https://castelgandolfo.eu/blog/<slug>.html | head -3
```
Se torna HTTP 200, manda notifica in-app all'utente con titolo, URL diretto all'articolo, e schedule_description="Ogni 4 giorni · rubrica automatica".

### 10. Se il backlog scende sotto 5 item
Genera automaticamente 20 nuove idee coerenti con la stagionalità del mese in corso e aggiungile alla queue (mantieni bilanciamento 4 categorie). Salva il file.

## Cosa NON fare
- NON pubblicare un articolo con slug già in `published_slugs`
- NON generare immagini con testo sovraimpresso (nano_banana_2 spesso allucina scritte)
- NON usare emoji nell'HTML o nei titoli
- NON usare asterischi markdown italic
- NON pubblicare se qualunque step fallisce: notifica l'errore e fermati
