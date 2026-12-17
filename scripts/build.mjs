// Build SEO di castelgandolfo.eu
//
// Gira su Vercel a ogni deploy (anche quelli della rubrica automatica del blog) e produce
// la cartella dist/ partendo dai file HTML del repository, senza modificarli.
//
// Cosa fa, pagina per pagina:
//  - link interni assoluti e "puliti" (/cosa-vedere invece di ./cosa-vedere.html): niente
//    redirect 308 e niente link rotti sulla home inglese servita come /en
//  - canonical, hreflang IT/EN, og:url coerenti con gli URL reali
//  - tag Open Graph / Twitter e dati strutturati (BlogPosting + BreadcrumbList) per gli articoli
//  - immagini WebP responsive (srcset, width/height) quando la versione WebP esiste
//  - script di Vercel Web Analytics su ogni pagina (misura del traffico, senza cookie)
// E poi genera sitemap.xml (tutte le pagine, articoli compresi) e i feed RSS, e nei deploy di
// produzione segnala via IndexNow le pagine cambiate (chiave nel file <32 cifre esadecimali>.txt).
//
// Regola d'oro: il build non deve mai fallire per colpa di una pagina. Ogni errore su una
// pagina viene registrato e la pagina viene pubblicata così com'è.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'dist');
const SITE = 'https://castelgandolfo.eu';
const SITE_NAME = 'Castel Gandolfo & Lago Albano';
const IMG_DIR = 'assets/images';
const EXCLUDE_DIRS = new Set(['.git', 'node_modules', 'dist', 'scripts', '.vercel', '.github', 'seo']);
const ROOT_ONLY = /^(package(-lock)?\.json|blog-backlog\.json|vercel\.json|\.gitignore)$/;
const shouldPublish = (f) => !f.endsWith('.md') && !(!f.includes('/') && ROOT_ONLY.test(f));
const IMAGES_IN_SOURCE = process.argv.includes('--images-in-source');
const warnings = [];
const warn = (m) => { warnings.push(m); };

// ---------------------------------------------------------------- utilità
const read = (p) => fs.readFileSync(p, 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => String(s)
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'")
  .replace(/&ldquo;|&rdquo;/g, '"').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ograve;/g, 'ò')
  .replace(/&ugrave;/g, 'ù').replace(/&igrave;/g, 'ì').replace(/&eacute;/g, 'é').replace(/&middot;/g, '·')
  .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…').replace(/&[a-z]+;/g, ' ')
  .replace(/\s+/g, ' ').trim();

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!EXCLUDE_DIRS.has(e.name)) out.push(...walk(dir, r)); }
    else out.push(r);
  }
  return out;
}

// file -> URL pulito: index.html -> /, en/index.html -> /en, blog/x.html -> /blog/x
function fileToPath(rel) {
  let p = '/' + rel.replace(/\.html$/, '');
  if (p.endsWith('/index')) p = p.slice(0, -'/index'.length);
  return p || '/';
}
const absUrl = (p) => (p === '/' ? SITE + '/' : SITE + p);

// Normalizza un URL interno (relativo o assoluto) nella forma pulita, root-relative
function normalizeInternal(val, pageRel) {
  if (!val || /^(mailto:|tel:|javascript:|data:|#|\{)/i.test(val)) return null;
  let u;
  try { u = new URL(val, `${SITE}/${pageRel}`); } catch { return null; }
  if (!/^(www\.)?castelgandolfo\.eu$/.test(u.host)) return null;
  let p = u.pathname;
  if (p.endsWith('.html')) {
    p = p.slice(0, -5);
    if (p.endsWith('/index')) p = p.slice(0, -6);
  } else if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return (p || '/') + u.search + u.hash;
}

// In un clone parziale (Vercel) il commit "di confine" sembra aggiungere tutti i file:
// le sue date non sono affidabili e vengono ignorate.
let SHALLOW = null;
function shallowSet() {
  if (SHALLOW) return SHALLOW;
  try { SHALLOW = new Set(read(path.join(ROOT, '.git', 'shallow')).split(/\s+/).filter(Boolean)); }
  catch { SHALLOW = new Set(); }
  return SHALLOW;
}
function gitDate(rel, first) {
  try {
    const args = first
      ? ['log', '--diff-filter=A', '--format=%H %aI', '--', rel]
      : ['log', '-1', '--format=%H %aI', '--', rel];
    const lines = execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').filter(Boolean);
    const line = first ? lines[lines.length - 1] : lines[0];
    if (!line) return null;
    const [sha, d] = line.split(' ');
    if (shallowSet().has(sha)) return null;
    return d ? d.slice(0, 10) : null;
  } catch { return null; }
}

const MONTHS = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function dateFromMeta(html) {
  const m = html.match(/class="article-meta"[^>]*>([\s\S]*?)<\/div>/);
  if (!m) return null;
  const t = decode(m[1]).toLowerCase();
  const mm = t.match(/(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)/);
  return mm ? `${mm[2]}-${String(MONTHS[mm[1]]).padStart(2, '0')}-01` : null;
}

// Dimensioni da intestazione PNG / WebP senza dipendenze
function imageSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.slice(1, 4).toString() === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') {
      const type = b.slice(12, 16).toString();
      if (type === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (type === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (type === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
    }
  } catch {}
  return null;
}

const HASHES = new Map();
function assetHash(u) {
  if (HASHES.has(u)) return HASHES.get(u);
  let h = null;
  try { h = crypto.createHash('sha1').update(fs.readFileSync(path.join(OUT, u))).digest('hex').slice(0, 8); } catch {}
  HASHES.set(u, h);
  return h;
}

// ---------------------------------------------------------------- immagini
async function ensureImages(dir) {
  let sharp;
  try { sharp = (await import('sharp')).default; } catch { warn('sharp non disponibile: conversione WebP saltata'); return; }
  const pngs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f) && !/-og\.jpg$/i.test(f)) : [];
  let made = 0;
  for (const f of pngs) {
    const base = f.replace(/\.(png|jpe?g)$/i, '');
    const src = path.join(dir, f);
    const full = path.join(dir, `${base}.webp`);
    const small = path.join(dir, `${base}-800.webp`);
    const og = path.join(dir, `${base}-og.jpg`);
    try {
      if (!fs.existsSync(full)) { await sharp(src).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toFile(full); made++; }
      if (!fs.existsSync(small)) { await sharp(src).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 74 }).toFile(small); made++; }
      if (!fs.existsSync(og)) { await sharp(src).resize({ width: 1200, height: 630, fit: 'cover' }).jpeg({ quality: 80, mozjpeg: true }).toFile(og); made++; }
    } catch (e) { warn(`immagine ${f}: ${e.message}`); }
  }
  console.log(`immagini: ${made} varianti create`);
}

// ---------------------------------------------------------------- HTML
function splitScripts(html) {
  // separa i blocchi <script>…</script> per non toccarne il contenuto
  const parts = [];
  let last = 0;
  const re = /<script\b[\s\S]*?<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    parts.push({ code: false, s: html.slice(last, m.index) });
    parts.push({ code: true, s: m[0] });
    last = m.index + m[0].length;
  }
  parts.push({ code: false, s: html.slice(last) });
  return parts;
}

function rewriteLinks(html, pageRel, pageSet) {
  return splitScripts(html).map((part) => {
    if (part.code) {
      // nei tag <script src> normalizza solo src
      return part.s.replace(/^(<script\b[^>]*\bsrc=")([^"]+)(")/i, (all, a, v, b) => {
        const n = normalizeInternal(v, pageRel);
        return n ? a + n + b : all;
      });
    }
    return part.s.replace(/\b(href|src)="([^"]*)"/gi, (all, attr, v) => {
      if (/^https?:\/\//i.test(v) && !/castelgandolfo\.eu/i.test(v)) return all;
      const n = normalizeInternal(v, pageRel);
      if (!n) return all;
      if (attr.toLowerCase() === 'href') {
        const p = n.split(/[?#]/)[0];
        if (!/\.[a-z0-9]{2,5}$/i.test(p) && !pageSet.has(p)) warn(`link interno rotto in ${pageRel}: ${v}`);
      }
      return `${attr}="${n}"`;
    });
  }).join('');
}

function pickImages(html, imgIndex) {
  let first = true;
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (first && /\bloading="lazy"/i.test(tag)) first = false; // la prima immagine è lazy: niente hero
    const m = tag.match(/\bsrc="(\/assets\/images\/([^"]+?)\.(png|jpe?g))"/i);
    let out = tag;
    if (m && !/\bsrcset=/i.test(tag)) {
      const base = m[2];
      const info = imgIndex.get(base);
      if (info && info.webp) {
        const sizes = first ? '100vw' : '(max-width: 768px) 100vw, 50vw';
        const srcset = info.small ? `/${IMG_DIR}/${base}-800.webp 800w, /${IMG_DIR}/${base}.webp ${Math.min(info.w || 1600, 1600)}w` : null;
        out = out.replace(m[1], `/${IMG_DIR}/${base}.webp`);
        if (srcset) out = out.replace(/<img\b/i, `<img srcset="${srcset}" sizes="${sizes}"`);
      }
      if (info && info.w && !/\bwidth=/i.test(out)) {
        const w = Math.min(info.w, 1600);
        const h = Math.round(info.h * (w / info.w));
        out = out.replace(/<img\b/i, `<img width="${w}" height="${h}"`);
      }
    }
    if (!/\bdecoding=/i.test(out)) out = out.replace(/<img\b/i, '<img decoding="async"');
    if (first) {
      if (!/\bloading=/i.test(out) && !/\bfetchpriority=/i.test(out)) out = out.replace(/<img\b/i, '<img fetchpriority="high"');
      first = false;
    } else if (!/\bloading=/i.test(out)) {
      out = out.replace(/<img\b/i, '<img loading="lazy"');
    }
    return out;
  });
}

function setHeadTag(html, matcher, tag) {
  if (matcher.test(html)) return html.replace(matcher, tag);
  return html.replace(/<\/head>/i, `${tag}\n</head>`);
}

function getMeta(html, name, prop = false) {
  const re = prop
    ? new RegExp(`<meta[^>]+property="${name}"[^>]+content="([^"]*)"`, 'i')
    : new RegExp(`<meta[^>]+name="${name}"[^>]+content="([^"]*)"`, 'i');
  const m = html.match(re);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------- main
async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });

  if (IMAGES_IN_SOURCE) await ensureImages(path.join(ROOT, IMG_DIR));

  // 1. copia
  const files = walk(ROOT).filter(shouldPublish);
  for (const f of files) {
    const dest = path.join(OUT, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), dest);
  }

  // 2. varianti immagine mancanti (es. immagini nuove della rubrica automatica)
  await ensureImages(path.join(OUT, IMG_DIR));
  const imgIndex = new Map();
  const imgDir = path.join(OUT, IMG_DIR);
  if (fs.existsSync(imgDir)) {
    for (const f of fs.readdirSync(imgDir)) {
      const m = f.match(/^(.+)\.(png|jpe?g)$/i);
      if (!m || /-og$/.test(m[1])) continue;
      const base = m[1];
      const size = imageSize(path.join(imgDir, f));
      imgIndex.set(base, {
        w: size?.w, h: size?.h,
        webp: fs.existsSync(path.join(imgDir, `${base}.webp`)),
        small: fs.existsSync(path.join(imgDir, `${base}-800.webp`)) && (size?.w || 0) > 900,
        og: fs.existsSync(path.join(imgDir, `${base}-og.jpg`))
      });
    }
  }

  // 3. pagine
  const htmlFiles = files.filter((f) => f.endsWith('.html') && !/^404\.html$/.test(f) && !/^google[0-9a-f]+\.html$/.test(f));
  const pageSet = new Set(htmlFiles.map(fileToPath));
  const datesFile = path.join(ROOT, 'seo', 'dates.json');
  const knownDates = fs.existsSync(datesFile) ? JSON.parse(read(datesFile)) : {};
  const pages = new Map();

  for (const rel of htmlFiles) {
    const html = read(path.join(ROOT, rel));
    const lang = (html.match(/<html[^>]*\blang="([a-z]{2})/i) || [])[1] || (rel.startsWith('en/') ? 'en' : 'it');
    const p = fileToPath(rel);
    const alt = {};
    // hreflang esistenti
    for (const m of html.matchAll(/<link[^>]+hreflang="([a-z-]+)"[^>]+href="([^"]+)"/gi)) {
      const n = normalizeInternal(m[2], rel);
      if (n && m[1] !== 'x-default') alt[m[1]] = n.split(/[?#]/)[0];
    }
    // selettore di lingua (link con testo IT / EN)
    for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>\s*(IT|EN)\s*<\/a>/g)) {
      const n = normalizeInternal(m[1], rel);
      const l = m[2].toLowerCase();
      if (n && !alt[l]) alt[l] = n.split(/[?#]/)[0];
    }
    const isPost = /^(en\/)?blog\/[^/]+\.html$/.test(rel);
    const k = knownDates[rel] || {};
    const published = isPost ? (k.published || gitDate(rel, true) || dateFromMeta(html)) : null;
    const modified = [k.modified, gitDate(rel, false), published].filter(Boolean).sort().pop() || null;
    pages.set(p, { rel, p, lang, html, alt, isPost, published, modified });
  }

  // coppie IT/EN reciproche e verificate
  for (const pg of pages.values()) {
    const other = pg.lang === 'it' ? 'en' : 'it';
    const target = pg.alt[other];
    pg.pair = null;
    if (target && pages.has(target) && target !== pg.p) {
      const back = pages.get(target).alt[pg.lang];
      if (!back || back === pg.p) pg.pair = target;
      else warn(`hreflang non reciproco: ${pg.p} -> ${target} -> ${back}`);
    }
  }

  // 4. riscrittura
  for (const pg of pages.values()) {
    try {
      let html = pg.html;
      const canonical = absUrl(pg.p);
      const it = pg.lang === 'it' ? pg.p : pg.pair;
      const en = pg.lang === 'en' ? pg.p : pg.pair;

      html = rewriteLinks(html, pg.rel, pageSet);

      // head: canonical + hreflang
      html = html.replace(/\s*<link[^>]+rel="canonical"[^>]*>/gi, '');
      html = html.replace(/\s*<link[^>]+rel="alternate"[^>]+hreflang="[^"]*"[^>]*>/gi, '');
      let head = `<link rel="canonical" href="${canonical}" />`;
      if (it && en) {
        head += `\n<link rel="alternate" hreflang="it" href="${absUrl(it)}" />`;
        head += `\n<link rel="alternate" hreflang="en" href="${absUrl(en)}" />`;
        head += `\n<link rel="alternate" hreflang="x-default" href="${absUrl(it)}" />`;
      }
      html = html.replace(/<\/head>/i, `${head}\n</head>`);

      // Open Graph / Twitter
      const title = decode((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || SITE_NAME);
      const ogTitle = title.replace(/\s*\|\s*Castel Gandolfo\s*$/i, '');
      const desc = getMeta(html, 'description') || '';
      const heroSrc = ((html.match(/<main[\s\S]*?<img\b[^>]*\bsrc="(\/assets\/images\/[^"]+)"/i) || [])[1]) || null;
      let ogImage = getMeta(html, 'og:image', true);
      if (!ogImage && heroSrc) ogImage = SITE + heroSrc;
      if (ogImage) {
        const mm = ogImage.match(/\/assets\/images\/(.+?)\.(png|jpe?g|webp)$/i);
        if (mm && imgIndex.get(mm[1])?.og) ogImage = `${SITE}/${IMG_DIR}/${mm[1]}-og.jpg`;
      }
      const ogTags = [
        ['og:site_name', SITE_NAME], ['og:type', pg.isPost ? 'article' : 'website'], ['og:title', ogTitle],
        ['og:description', desc], ['og:url', canonical], ['og:locale', pg.lang === 'en' ? 'en_US' : 'it_IT']
      ];
      for (const [prop, val] of ogTags) {
        if (!val) continue;
        const re = new RegExp(`<meta[^>]+property="${prop}"[^>]*>`, 'i');
        if (prop === 'og:url' || !re.test(html)) html = setHeadTag(html, re, `<meta property="${prop}" content="${esc(decode(val))}" />`);
      }
      if (ogImage) {
        html = html.replace(/\s*<meta[^>]+property="og:image:(width|height)"[^>]*>/gi, '');
        html = setHeadTag(html, /<meta[^>]+property="og:image"[^>]*>/i, `<meta property="og:image" content="${ogImage}" />`);
        if (/-og\.jpg$/.test(ogImage)) html = html.replace(/<\/head>/i, '<meta property="og:image:width" content="1200" />\n<meta property="og:image:height" content="630" />\n</head>');
        html = setHeadTag(html, /<meta[^>]+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${ogImage}" />`);
        if (!/name="twitter:card"/i.test(html)) html = html.replace(/<\/head>/i, '<meta name="twitter:card" content="summary_large_image" />\n</head>');
      }
      if (pg.isPost && pg.published && !/article:published_time/.test(html)) {
        html = html.replace(/<\/head>/i, `<meta property="article:published_time" content="${pg.published}" />\n</head>`);
      }
      if (!/<meta[^>]+name="robots"/i.test(html)) {
        html = html.replace(/<\/head>/i, '<meta name="robots" content="index, follow, max-image-preview:large" />\n</head>');
      }
      if (!/application\/rss\+xml/i.test(html)) {
        const feed = pg.lang === 'en' ? '/en/feed.xml' : '/feed.xml';
        html = html.replace(/<\/head>/i, `<link rel="alternate" type="application/rss+xml" title="${pg.lang === 'en' ? 'Castel Gandolfo — Magazine (EN)' : 'Castel Gandolfo — Magazine'}" href="${feed}" />\n</head>`);
      }

      // dati strutturati per gli articoli
      if (pg.isPost && !/"@type":\s*"(BlogPosting|Article|NewsArticle)"/.test(html)) {
        const h1 = decode((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ogTitle);
        const blogPath = pg.lang === 'en' ? '/en/blog' : '/blog';
        const ld = [{
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: h1.replace(/[.\s]+$/, "").slice(0, 110),
          description: decode(desc),
          inLanguage: pg.lang === 'en' ? 'en' : 'it',
          mainEntityOfPage: canonical,
          url: canonical,
          image: ogImage ? [ogImage] : undefined,
          datePublished: pg.published || undefined,
          dateModified: pg.modified || pg.published || undefined,
          author: { '@type': 'Organization', name: pg.lang === 'en' ? 'castelgandolfo.eu editorial team' : 'Redazione castelgandolfo.eu', url: SITE + '/' },
          publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE + '/', logo: { '@type': 'ImageObject', url: `${SITE}/assets/brand/castelgandolfo-logo-512.png`, width: 512, height: 512 } },
          isPartOf: { '@type': 'Blog', name: 'Magazine', url: absUrl(blogPath) }
        }, {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Castel Gandolfo', item: absUrl(pg.lang === 'en' ? '/en' : '/') },
            { '@type': 'ListItem', position: 2, name: 'Magazine', item: absUrl(blogPath) },
            { '@type': 'ListItem', position: 3, name: h1.replace(/[.\s]+$/, "").slice(0, 110), item: canonical }
          ]
        }];
        html = html.replace(/<\/head>/i, `<script type="application/ld+json">${JSON.stringify(ld)}</script>\n</head>`);
      }

      // FAQ visibili nella pagina -> FAQPage
      if (!/"FAQPage"/.test(html)) {
        const qa = [...html.matchAll(/<details[^>]*class="faq"[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<div[^>]*class="faq-content"[^>]*>([\s\S]*?)<\/div>\s*<\/details>/gi)]
          .map((m) => ({ '@type': 'Question', name: decode(m[1]), acceptedAnswer: { '@type': 'Answer', text: decode(m[2]) } }))
          .filter((q) => q.name && q.acceptedAnswer.text);
        if (qa.length >= 2) {
          html = html.replace(/<\/head>/i, `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: pg.lang, mainEntity: qa })}</script>\n</head>`);
        }
      }
      // home: WebSite
      if ((pg.p === '/' || pg.p === '/en') && !/"WebSite"/.test(html)) {
        html = html.replace(/<\/head>/i, `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, alternateName: 'castelgandolfo.eu', url: canonical, inLanguage: pg.lang, publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE + '/', email: 'info@castelgandolfo.eu' } })}</script>\n</head>`);
      }

      html = pickImages(html, imgIndex);
      // cache busting: CSS e JS locali sono in cache per un anno, il parametro cambia col contenuto
      html = html.replace(/\b(href|src)="(\/[^"?#]+\.(?:css|js))"/gi, (all, a, u) => {
        const h = assetHash(u);
        return h ? `${a}="${u}?v=${h}"` : all;
      });
      // misura del traffico: Vercel Web Analytics (senza cookie), su tutte le pagine
      // comprese quelle che la rubrica automatica pubblicherà in futuro
      if (!/\/_vercel\/insights\/script\.js/.test(html)) {
        html = html.replace(/<\/body>/i, '<script defer src="/_vercel/insights/script.js"></script>\n</body>');
      }
      pg.title = title;
      pg.desc = decode(desc);
      pg.ogImage = ogImage;
      fs.writeFileSync(path.join(OUT, pg.rel), html);
    } catch (e) {
      warn(`pagina ${pg.rel} pubblicata senza modifiche: ${e.message}`);
    }
  }

  // 5. sitemap
  const urls = [...pages.values()].sort((a, b) => a.p.localeCompare(b.p)).map((pg) => {
    const it = pg.lang === 'it' ? pg.p : pg.pair;
    const en = pg.lang === 'en' ? pg.p : pg.pair;
    let x = `  <url>\n    <loc>${absUrl(pg.p)}</loc>\n`;
    if (pg.modified) x += `    <lastmod>${pg.modified}</lastmod>\n`;
    if (it && en) {
      x += `    <xhtml:link rel="alternate" hreflang="it" href="${absUrl(it)}"/>\n`;
      x += `    <xhtml:link rel="alternate" hreflang="en" href="${absUrl(en)}"/>\n`;
      x += `    <xhtml:link rel="alternate" hreflang="x-default" href="${absUrl(it)}"/>\n`;
    }
    if (pg.ogImage) x += `    <image:image><image:loc>${esc(pg.ogImage)}</image:loc></image:image>\n`;
    return x + '  </url>';
  });
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    urls.join('\n') + '\n</urlset>\n');

  // 6. feed RSS (IT e EN)
  for (const lang of ['it', 'en']) {
    const posts = [...pages.values()].filter((pg) => pg.isPost && pg.lang === lang)
      .sort((a, b) => String(b.published).localeCompare(String(a.published))).slice(0, 30);
    const home = lang === 'en' ? '/en/blog' : '/blog';
    const items = posts.map((pg) => `  <item>\n    <title>${esc(pg.title.replace(/\s*\|\s*Castel Gandolfo\s*$/i, ''))}</title>\n    <link>${absUrl(pg.p)}</link>\n    <guid isPermaLink="true">${absUrl(pg.p)}</guid>\n` +
      (pg.published ? `    <pubDate>${new Date(pg.published + 'T08:00:00Z').toUTCString()}</pubDate>\n` : '') +
      `    <description>${esc(pg.desc || '')}</description>\n` +
      (pg.ogImage ? `    <enclosure url="${esc(pg.ogImage)}" type="image/jpeg" length="0"/>\n` : '') + '  </item>');
    const feed = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n' +
      `  <title>${lang === 'en' ? 'Castel Gandolfo — Magazine' : 'Castel Gandolfo — Magazine'}</title>\n  <link>${absUrl(home)}</link>\n` +
      `  <atom:link href="${SITE}${lang === 'en' ? '/en/feed.xml' : '/feed.xml'}" rel="self" type="application/rss+xml"/>\n` +
      `  <description>${lang === 'en' ? 'Stories, reporting and guides from Castel Gandolfo and Lake Albano.' : 'Storie, cronache e guide da Castel Gandolfo e dal Lago Albano.'}</description>\n` +
      `  <language>${lang}</language>\n` + items.join('\n') + '\n</channel>\n</rss>\n';
    fs.mkdirSync(path.join(OUT, lang === 'en' ? 'en' : ''), { recursive: true });
    fs.writeFileSync(path.join(OUT, lang === 'en' ? 'en/feed.xml' : 'feed.xml'), feed);
  }

  console.log(`pagine: ${pages.size} · coppie IT/EN: ${[...pages.values()].filter((p) => p.pair).length / 2} · articoli: ${[...pages.values()].filter((p) => p.isPost).length}`);

  // 7. IndexNow (Bing, Yandex, Seznam, Naver): ultimo passo, così il sito va online pochi secondi dopo
  await pingIndexNow(pages);

  if (warnings.length) console.log('avvisi:\n - ' + [...new Set(warnings)].join('\n - '));
}

// ---------------------------------------------------------------- IndexNow
// Solo nei deploy di produzione su Vercel. Invia le pagine cambiate nell'ultimo commit
// (articolo nuovo, card del blog, pagina corretta); al primo deploy con la chiave, tutto il sito.
// Non blocca mai il build: qualunque errore diventa un avviso.
async function pingIndexNow(pages) {
  if (process.env.VERCEL_ENV !== 'production') return;
  try {
    const keyFile = fs.readdirSync(ROOT).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
    if (!keyFile) return;
    const key = keyFile.slice(0, -4);
    if (read(path.join(ROOT, keyFile)).trim() !== key) { warn('IndexNow: il file chiave non contiene la chiave'); return; }

    let changed = null;
    try {
      changed = execFileSync('git', ['diff', '--name-only', 'HEAD~1', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
        .toString().split('\n').filter(Boolean);
    } catch { /* clone senza il commit precedente: si usano le date */ }

    let paths;
    if (changed && changed.includes(keyFile)) {
      paths = [...pages.keys()];
    } else if (changed) {
      paths = changed.filter((f) => f.endsWith('.html')).map(fileToPath).filter((p) => pages.has(p));
    } else {
      const since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
      paths = [...pages.values()].filter((pg) => pg.modified && pg.modified >= since).map((pg) => pg.p);
    }
    const urlList = [...new Set(paths)].map(absUrl).slice(0, 10000);
    if (!urlList.length) { console.log('IndexNow: nessuna pagina cambiata'); return; }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${keyFile}`, urlList }),
      signal: ctrl.signal
    });
    clearTimeout(timer);
    console.log(`IndexNow: ${urlList.length} URL inviati, risposta ${res.status}`);
    if (res.status >= 400) warn(`IndexNow: risposta ${res.status}`);
  } catch (e) {
    warn(`IndexNow non inviato: ${e.message}`);
  }
}

main().catch((e) => {
  // ultima difesa: se qualcosa va storto, pubblica il sito così com'è
  console.error('build SEO fallito, pubblico i file originali:', e);
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const f of walk(ROOT).filter(shouldPublish)) {
    const dest = path.join(OUT, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), dest);
  }
});
