#!/usr/bin/env node
'use strict';
/**
 * Генератор статичного сайту фотографа. Без залежностей (потрібен лише Node 18+).
 *   node build.js   →  папка dist/
 * Контент береться з content/*.json (їх редагує адмінка /admin).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'dist');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const readText = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function listJSON(dir) {
  const d = path.join(ROOT, dir);
  if (!fs.existsSync(d)) return [];
  return fs
    .readdirSync(d)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ _file: f.slice(0, -5), ...readJSON(`${dir}/${f}`) }));
}

/* ---------- helpers ---------- */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const toArr = (v) => (Array.isArray(v) ? v.filter(Boolean) : v ? [v] : []);
const paras = (t) =>
  String(t || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
const excerpt = (t, n = 155) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
};
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const fmtDate = (d) => {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : '';
};
const isoDate = (d) => (String(d || '').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
const clean = (o) => {
  if (Array.isArray(o)) return o.map(clean).filter((v) => v !== undefined);
  if (o && typeof o === 'object') {
    const r = {};
    for (const [k, v] of Object.entries(o)) {
      const c = clean(v);
      if (c === undefined || c === '' || c === null || (Array.isArray(c) && !c.length)) continue;
      r[k] = c;
    }
    return Object.keys(r).length ? r : undefined;
  }
  return o;
};
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(clean(obj)).replace(/</g, '\\u003c')}</script>`;

/* ---------- settings ---------- */
const S = {
  site_name: 'Ім’я Прізвище',
  photographer_name: 'Ім’я Прізвище',
  tagline: 'Фотограф',
  city: 'Суми',
  region: '',
  site_url: 'https://example.com',
  phone: '',
  email: '',
  instagram: '',
  telegram: '',
  booking_text: 'Замовити зйомку',
  booking_url: '',
  default_og_image: '',
  gsc_verification: '',
  github_repo: '',
  github_branch: 'main',
  cloudinary_cloud_name: '',
  cloudinary_api_key: '',
  ...readJSON('content/settings.json'),
};
// Прихований контакт (show_… = false) не потрапляє ні на сторінки, ні в розмітку, ні в посилання галерей
for (const k of ['phone', 'email', 'instagram', 'telegram']) if (S['show_' + k] === false) S[k] = '';
const SITE = S.site_url.replace(/\/$/, '');
// Якщо сайт живе в підпапці (напр. https://user.github.io/repo), усі локальні адреси отримують цей префікс
const BASE = (() => { try { return new URL(SITE).pathname.replace(/\/$/, ''); } catch (e) { return ''; } })();
const abs = (u) => (!u ? '' : /^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? u : '/' + u));
const BOOK = S.booking_url || S.telegram || S.instagram || (S.email ? `mailto:${S.email}` : '/tsiny/');

/* ---------- images (Cloudinary-aware) ---------- */
const isCld = (u) => /^https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(u || '');
const cld = (u, t) => u.replace('/image/upload/', `/image/upload/${t}/`);
const dimCache = new Map();
function localDims(u) {
  if (!u || !u.startsWith('/')) return null;
  const f = path.join(ROOT, 'static', u.split('?')[0]);
  if (dimCache.has(f)) return dimCache.get(f);
  let r = null;
  try {
    const b = fs.readFileSync(f);
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { r = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; break; }
        i += 2 + b.readUInt16BE(i + 2);
      }
    } else if (b.toString('ascii', 1, 4) === 'PNG') {
      r = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    }
  } catch (e) { /* немає файлу — без розмірів */ }
  dimCache.set(f, r);
  return r;
}
function img(u, { alt = '', sizes = '100vw', widths = [480, 800, 1200, 1800], eager = false, cls = '' } = {}) {
  if (!u) return '';
  const d = localDims(u);
  const wh = d ? ` width="${d.w}" height="${d.h}"` : '';
  let src = u, ss = '';
  if (isCld(u)) {
    src = cld(u, `f_auto,q_auto,w_${widths[Math.min(1, widths.length - 1)]}`);
    ss = ` srcset="${widths.map((w) => `${cld(u, `f_auto,q_auto,w_${w}`)} ${w}w`).join(', ')}" sizes="${sizes}"`;
  }
  return `<img src="${esc(src)}"${ss}${wh} alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}
const ogImage = (u) => (isCld(u) ? cld(u, 'f_jpg,q_auto,w_1200,h_630,c_fill') : abs(u));
const bigUrl = (u) => (isCld(u) ? cld(u, 'f_auto,q_auto,w_2000') : u);

/* ---------- icons ---------- */
const ic = (d, extra = '') => `<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const ICON = {
  heart: ic('<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.6 4.5 6.8 4.5c2 0 3.5 1 5.2 3 1.7-2 3.2-3 5.2-3 3.200 0 5.200 3.100 4 6.600-1.700 4.800-9.200 9.400-9.200 9.400z"/>'),
  download: ic('<path d="M12 3.500v12.500M6.500 10.500 12 16l5.500-5.500M4 20.500h16"/>'),
  link: ic('<path d="M10 14a4.500 4.500 0 0 0 6.400 0l3-3a4.500 4.500 0 0 0-6.400-6.400l-1 1M14 10a4.500 4.500 0 0 0-6.400 0l-3 3a4.500 4.500 0 0 0 6.400 6.400l1-1"/>'),
};

/* ---------- assets with content hash ---------- */
function emitAsset(src, name, ext) {
  const body = readText(src);
  const h = crypto.createHash('md5').update(body).digest('hex').slice(0, 8);
  const rel = `/assets/${name}.${h}.${ext}`;
  fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(OUT, rel), body);
  return rel;
}

/* ---------- layout ---------- */
const NAV = [['/', 'Головна'], ['/portfolio/', 'Портфоліо'], ['/pro-mene/', 'Про мене'], ['/tsiny/', 'Ціни']];
let CSS = '', JS_SITE = '', JS_GALLERY = '';
const written = [];
function write(p, html) {
  const file = p.endsWith('.html') ? p : p.endsWith('/') ? p + 'index.html' : p + '/index.html';
  const full = path.join(OUT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  if (BASE) html = html.replace(/\b(href|src|data-full|data-orig)="\/(?!\/)/g, `$1="${BASE}/`);
  fs.writeFileSync(full, html);
  written.push(file);
}

function contactLinks() {
  const out = [];
  if (S.phone) out.push(`<a href="tel:${esc(S.phone.replace(/[^\d+]/g, ''))}">${esc(S.phone)}</a>`);
  if (S.email) out.push(`<a href="mailto:${esc(S.email)}">${esc(S.email)}</a>`);
  if (S.telegram) out.push(`<a href="${esc(S.telegram)}" rel="noopener">Telegram</a>`);
  if (S.instagram) out.push(`<a href="${esc(S.instagram)}" rel="noopener">Instagram</a>`);
  return out;
}

function header(cur) {
  const items = NAV.map(([h, t]) => {
    const on = h === '/' ? cur === '/' : cur.startsWith(h);
    return `<a href="${h}"${on ? ' aria-current="page"' : ''}>${t}</a>`;
  }).join('');
  return `<header class="site-header"><a class="logo" href="/">${esc(S.site_name)}</a>
<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Меню"><span></span><span></span></button>
<nav id="site-nav" class="site-nav" aria-label="Основна навігація">${items}<a class="btn btn-sm nav-cta" href="${esc(BOOK)}">${esc(S.booking_text)}</a></nav></header>`;
}
function footer() {
  const c = contactLinks();
  return `<footer class="site-footer"><div class="foot-grid">
<div><p class="foot-name">${esc(S.site_name)}</p><p>${esc(S.tagline)}${S.city ? `, ${esc(S.city)}` : ''}</p></div>
<nav aria-label="Розділи сайту"><ul>${NAV.map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('')}</ul></nav>
<div><ul>${c.map((x) => `<li>${x}</li>`).join('')}</ul></div></div>
<p class="copy">© ${new Date().getFullYear()} ${esc(S.photographer_name)}</p></footer>`;
}

function layout({ p, title, description, image, type = 'website', noindex = false, body, jsonld = [], chrome = true, gallery = false }) {
  const url = SITE + p;
  const og = ogImage(image || S.default_og_image);
  const robots = noindex ? '<meta name="robots" content="noindex, nofollow, noarchive">' : '';
  const canon = noindex ? '' : `<link rel="canonical" href="${esc(url)}">`;
  return `<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${robots}${canon}
<meta name="theme-color" content="#eef2ec">
${S.gsc_verification ? `<meta name="google-site-verification" content="${esc(S.gsc_verification)}">` : ''}
${noindex ? '' : `<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(S.site_name)}">
<meta property="og:locale" content="uk_UA">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${og ? `<meta property="og:image" content="${esc(og)}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}`}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;600&family=Noto+Serif:wght@400;500&display=swap">
<link rel="stylesheet" href="${CSS}">
${jsonld.map(ld).join('\n')}
</head>
<body class="${chrome ? 'with-chrome' : 'bare'}">
${chrome ? header(p) : ''}
<main id="main">
${body}
</main>
${chrome ? footer() : ''}
${chrome ? `<script src="${JS_SITE}" defer></script>` : ''}
${gallery ? `<script src="${JS_GALLERY}" defer></script>` : ''}
</body>
</html>
`;
}

/* ---------- components ---------- */
function cover({ h1, sub, actions = '', image, alt }) {
  return `<section class="cover" id="top">
<div class="cover-text"><h1>${esc(h1)}</h1>${sub ? `<p class="cover-sub">${esc(sub)}</p>` : ''}${actions ? `<div class="cover-actions">${actions}</div>` : ''}</div>
<div class="cover-img">${img(image, { alt, sizes: '(min-width:800px) 50vw, 100vw', widths: [500, 800, 1200, 1600], eager: true })}</div>
</section>`;
}
function gridItems(urls, altFn, client) {
  return urls
    .map((u, i) => {
      const n = String(i + 1).padStart(3, '0');
      const full = bigUrl(u);
      return `<figure class="ph" data-n="${n}"><a href="${esc(full)}" data-full="${esc(full)}" data-orig="${esc(u)}" aria-label="Відкрити фото ${n}">${img(u, { alt: altFn(i), sizes: '(min-width:900px) 33vw, 50vw', widths: [400, 700, 1000] })}</a>${
        client ? `<button type="button" class="fav" data-fav="${i}" aria-pressed="false" aria-label="Додати в обране">${ICON.heart}</button><figcaption>${n}</figcaption>` : ''
      }</figure>`;
    })
    .join('\n');
}
const crumbs = (list) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: list.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })),
});
const orgLD = (extra = {}) => ({
  '@context': 'https://schema.org',
  '@type': 'Photographer',
  name: S.photographer_name,
  url: SITE + '/',
  image: abs(S.default_og_image),
  telephone: S.phone,
  email: S.email,
  address: { '@type': 'PostalAddress', addressLocality: S.city, addressRegion: S.region, addressCountry: 'UA' },
  areaServed: S.city,
  sameAs: [S.instagram, S.telegram],
  ...extra,
});
/* Інструменти галереї (обране, завантаження, посилання): однакові для приватних і публічних зйомок */
function galleryTools(c, favs, dl) {
  const on = favs || dl;
  const bar = on
    ? `<div class="bar" id="photos"><span class="bar-title">${esc(c.title)}</span><div class="bar-actions">
${favs ? `<button type="button" id="btn-fav" class="ib" aria-label="Обране">${ICON.heart}<span class="cnt" hidden>0</span></button>` : ''}
${dl ? (c.zip_url ? `<a id="btn-dl" class="ib" href="${esc(c.zip_url)}" aria-label="Завантажити всі фото" rel="noopener">${ICON.download}</a>` : `<button type="button" id="btn-dl" class="ib" aria-label="Завантажити всі фото">${ICON.download}</button>`) : ''}
<button type="button" id="btn-share" class="ib" aria-label="Поділитися посиланням">${ICON.link}</button></div></div>`
    : '';
  const attrs = `data-gallery${on ? ' data-client="1"' : ''} data-code="${esc(c.code)}" data-title="${esc(c.title)}" data-dl="${dl ? 1 : 0}" data-favs="${favs ? 1 : 0}" data-email="${esc(S.email)}" data-telegram="${esc(S.telegram)}"`;
  const extras = on
    ? `<div class="prog" id="prog" role="status" hidden></div>
${favs ? `<dialog id="favdlg" class="panel"><form method="dialog"><button class="x" aria-label="Закрити">×</button></form><h2>Обране</h2><p id="favinfo"></p><div id="favthumbs" class="thumbs"></div>
<div class="panel-actions"><button type="button" id="fav-send" class="btn">Надіслати фотографу</button><button type="button" id="fav-zip" class="btn btn-ghost">Завантажити вибране</button><button type="button" id="fav-copy" class="btn btn-ghost">Скопіювати список</button><button type="button" id="fav-clear" class="linkbtn">Очистити</button></div></dialog>` : ''}`
    : '';
  return { bar, attrs, extras };
}
const cta = (heading, text) => `<section class="band"><div class="wrap narrow"><h2>${esc(heading)}</h2>${text ? `<p>${esc(text)}</p>` : ''}<a class="btn btn-light" href="${esc(BOOK)}">${esc(S.booking_text)}</a></div></section>`;

/* ---------- build ---------- */
function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  if (fs.existsSync(path.join(ROOT, 'static'))) fs.cpSync(path.join(ROOT, 'static'), OUT, { recursive: true });
  CSS = emitAsset('src/site.css', 'site', 'css');
  JS_SITE = emitAsset('src/site.js', 'site', 'js');
  JS_GALLERY = emitAsset('src/gallery.js', 'gallery', 'js');

  const home = readJSON('content/pages/home.json');
  const about = readJSON('content/pages/about.json');
  const prices = readJSON('content/pages/prices.json');
  // Усі зйомки в одній колекції. Видимість: public — на сайті в портфоліо, усе інше (і порожнє значення) — приватна, лише за посиланням.
  const shoots = listJSON('content/shoots').map((c) => ({ ...c, photos: toArr(c.photos), code: String(c.code || c._file) }));
  const portfolio = shoots
    .filter((c) => c.visibility === 'public')
    .map((c) => {
      if (!c.slug) console.warn(`⚠ Публічна зйомка «${c.title}» без адреси сторінки (slug): використано код ${c.code}`);
      return { ...c, slug: c.slug || c.code };
    })
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || String(b.date || '').localeCompare(String(a.date || '')));
  const galleries = shoots.filter((c) => c.visibility !== 'public');

  const card = (c) => `<a class="card" href="/portfolio/${esc(c.slug)}/">${img(c.cover || c.photos[0], { alt: `${c.alt_text || c.title}, ${S.city}`, sizes: '(min-width:900px) 33vw, 100vw', widths: [400, 700, 1000] })}<span class="card-title">${esc(c.title)}</span><span class="card-meta">${[fmtDate(c.date), c.photos.length ? `${c.photos.length} фото` : ''].filter(Boolean).join(', ')}</span></a>`;

  /* Головна */
  {
    const title = home.seo_title || `${S.site_name}, ${S.tagline}`;
    const body = `${cover({
      h1: home.hero_title,
      sub: home.hero_subtitle,
      image: home.hero_image,
      alt: `${S.tagline}, ${S.city}`,
      actions: `<a class="btn" href="/portfolio/">Дивитися портфоліо</a><a class="btn btn-ghost" href="/tsiny/">Ціни</a>`,
    })}
<section class="section"><div class="wrap"><div class="section-head"><h2>${esc(home.portfolio_heading || 'Портфоліо')}</h2><a class="more" href="/portfolio/">Усі зйомки</a></div>
<div class="cards">${portfolio.slice(0, 6).map(card).join('\n')}</div></div></section>
<section class="section tint"><div class="wrap split">
<div class="split-img">${img(home.intro_image, { alt: `${S.photographer_name}, фотограф у місті ${S.city}`, sizes: '(min-width:900px) 40vw, 100vw', widths: [500, 800, 1100] })}</div>
<div class="prose"><h2>${esc(home.intro_heading)}</h2>${paras(home.intro_text)}<p><a class="more" href="/pro-mene/">Більше про мене</a></p></div></div></section>
${cta(home.cta_heading, home.cta_text)}`;
    write('/', layout({ p: '/', title, description: home.description, image: home.hero_image, body, jsonld: [orgLD({ description: home.description })] }));
  }

  /* Портфоліо: список */
  {
    const t = `Портфоліо: фотосесії у ${S.city}`;
    const desc = `Приклади фотосесій у ${S.city}: ${portfolio.slice(0, 3).map((c) => c.title).join(', ')}. Оберіть формат зйомки та перегляньте повні історії.`;
    const body = `<section class="section"><div class="wrap"><h1 class="page-title">Портфоліо</h1>
<p class="lead">Кожна зйомка тут показана повністю, без добірки кращих кадрів.</p>
<div class="cards">${portfolio.map(card).join('\n')}</div></div></section>${cta('Хочете схожу історію?', 'Напишіть, і ми підберемо формат, місце та час.')}`;
    write('/portfolio/', layout({ p: '/portfolio/', title: `${t} | ${S.site_name}`, description: desc, image: portfolio[0]?.cover || portfolio[0]?.photos[0], body, jsonld: [crumbs([['Головна', '/'], ['Портфоліо', '/portfolio/']])] }));
  }

  /* Портфоліо: колекції */
  portfolio.forEach((c, idx) => {
    const p = `/portfolio/${c.slug}/`;
    const altFn = (i) => `${c.alt_text || c.title} — ${S.city}, кадр ${i + 1}`;
    const desc = c.description || excerpt(c.body) || `${c.title}: фотосесія у ${S.city}.`;
    const others = portfolio.filter((x) => x !== c).slice(0, 3);
    const favs = c.favorites_enabled !== false;
    const dl = c.download_enabled !== false;
    const t = galleryTools(c, favs, dl);
    const body = `<section class="section"><div class="wrap">
<nav class="crumbs" aria-label="Навігаційний ланцюжок"><a href="/">Головна</a> / <a href="/portfolio/">Портфоліо</a> / <span>${esc(c.title)}</span></nav>
<h1 class="page-title">${esc(c.h1 || c.title)}</h1>
<p class="meta">${[fmtDate(c.date), c.photos.length ? `${c.photos.length} фото` : ''].filter(Boolean).join(', ')}</p>
${c.body ? `<div class="prose intro">${paras(c.body)}</div>` : ''}</div>
${t.bar}
<div class="grid" ${t.attrs}>${gridItems(c.photos, altFn, favs)}</div>${t.extras}</section>
${others.length ? `<section class="section tint"><div class="wrap"><div class="section-head"><h2>Інші зйомки</h2></div><div class="cards">${others.map(card).join('\n')}</div></div></section>` : ''}
${cta('Хочете так само?', 'Розкажіть про вашу ідею, і я запропоную формат та дату.')}`;
    write(p, layout({
      p, title: `${c.seo_title || `${c.title}: фотосесія у ${S.city}`} | ${S.site_name}`, description: desc, image: c.cover || c.photos[0], type: 'article', body, gallery: true,
      jsonld: [
        crumbs([['Головна', '/'], ['Портфоліо', '/portfolio/'], [c.title, p]]),
        { '@context': 'https://schema.org', '@type': 'ImageGallery', name: c.title, description: desc, url: SITE + p, author: { '@type': 'Person', name: S.photographer_name },
          image: c.photos.slice(0, 40).map((u, i) => ({ '@type': 'ImageObject', contentUrl: abs(bigUrl(u)), caption: altFn(i) })) },
      ],
    }));
  });

  /* Про мене */
  {
    const p = '/pro-mene/';
    const extra = toArr(about.extra_photos).slice(0, 3);
    const body = `<section class="section"><div class="wrap split">
<div class="split-img">${img(about.photo, { alt: `${S.photographer_name}, фотограф, ${S.city}`, sizes: '(min-width:900px) 40vw, 100vw', widths: [500, 800, 1100], eager: true })}</div>
<div class="prose"><h1 class="page-title">${esc(about.heading || 'Про мене')}</h1>${paras(about.body)}<p><a class="btn" href="${esc(BOOK)}">${esc(S.booking_text)}</a></p></div></div>
${extra.length ? `<div class="wrap strip">${extra.map((u, i) => img(u, { alt: `${S.photographer_name}: робота ${i + 1}`, sizes: '(min-width:900px) 33vw, 100vw', widths: [400, 700, 1000] })).join('')}</div>` : ''}</section>`;
    write(p, layout({ p, title: `${about.seo_title || `Про мене: фотограф у ${S.city}`} | ${S.site_name}`, description: about.description, image: about.photo, body,
      jsonld: [crumbs([['Головна', '/'], ['Про мене', p]]), { '@context': 'https://schema.org', '@type': 'AboutPage', name: about.heading, url: SITE + p, mainEntity: { '@type': 'Person', name: S.photographer_name, jobTitle: 'Фотограф' } }] }));
  }

  /* Ціни */
  {
    const p = '/tsiny/';
    const pk = toArr(prices.packages);
    const body = `<section class="section"><div class="wrap"><h1 class="page-title">${esc(prices.heading || 'Ціни')}</h1>
${prices.intro ? `<div class="prose intro">${paras(prices.intro)}</div>` : ''}
<div class="packs">${pk.map((x) => `<article class="pack${x.highlight ? ' is-hl' : ''}"><h2>${esc(x.name)}</h2><p class="price">${esc(x.price)}</p>${x.duration ? `<p class="dur">${esc(x.duration)}</p>` : ''}${x.description ? `<p>${esc(x.description)}</p>` : ''}${toArr(x.includes).length ? `<ul>${toArr(x.includes).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}<a class="btn${x.highlight ? ' btn-light' : ''}" href="${esc(BOOK)}">${esc(S.booking_text)}</a></article>`).join('')}</div>
${prices.note ? `<div class="prose note">${paras(prices.note)}</div>` : ''}</div></section>`;
    write(p, layout({ p, title: `${prices.seo_title || `Ціни на фотосесії у ${S.city}`} | ${S.site_name}`, description: prices.description, image: S.default_og_image, body,
      jsonld: [crumbs([['Головна', '/'], ['Ціни', p]]), orgLD({ hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Фотосесії', itemListElement: pk.map((x) => ({ '@type': 'Offer', price: x.price_value, priceCurrency: x.price_value ? 'UAH' : undefined, itemOffered: { '@type': 'Service', name: x.name, description: x.description } })) } })] }));
  }

  /* Галереї клієнтів: /g/<code>/ — поза пошуком */
  const gLinks = [];
  for (const g of galleries) {
    const code = g.code;
    const p = `/g/${code}/`;
    const photos = toArr(g.photos);
    const cov = g.cover || photos[0];
    const date = fmtDate(g.date);
    const dl = g.download_enabled !== false;
    const favs = g.favorites_enabled !== false;
    const t = galleryTools(g, favs, dl);
    gLinks.push(`${g.title}  →  ${SITE}${p}`);
    const body = `${cover({ h1: g.title, sub: date, image: cov, alt: g.title, actions: `<a class="btn" href="#photos">Переглянути</a>` })}
${t.bar || '<span id="photos"></span>'}
${g.note ? `<div class="wrap narrow prose gnote">${paras(g.note)}</div>` : ''}
<div class="grid" ${t.attrs}>${gridItems(photos, (i) => `${g.title}, фото ${i + 1}`, favs)}</div>
${t.extras}
<footer class="g-foot"><p>${esc(S.photographer_name)}${S.city ? `, ${esc(S.city)}` : ''}</p></footer>`;
    write(p, layout({ p, title: `${g.title} | ${S.photographer_name}`, description: `Приватна галерея: ${g.title}`, image: cov, noindex: true, chrome: false, gallery: true, body }));
  }

  /* 404 */
  write('/404.html', layout({ p: '/404/', title: `Сторінку не знайдено | ${S.site_name}`, description: 'Сторінку не знайдено', noindex: true,
    body: `<section class="section"><div class="wrap narrow"><h1 class="page-title">Сторінку не знайдено</h1><p class="lead">Можливо, посилання застаріло. Почніть з головної або перегляньте портфоліо.</p><p><a class="btn" href="/">На головну</a> <a class="btn btn-ghost" href="/portfolio/">Портфоліо</a></p></div></section>` }));

  /* robots, sitemap, конфіг адмінки */
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /admin/\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const urls = [['/', ''], ['/portfolio/', ''], ['/pro-mene/', ''], ['/tsiny/', '']];
  const imgXml = (c) => c.photos.slice(0, 100).map((u) => `<image:image><image:loc>${esc(abs(bigUrl(u)))}</image:loc></image:image>`).join('');
  const sm = [
    ...urls.map(([u]) => `<url><loc>${SITE}${u}</loc></url>`),
    ...portfolio.map((c) => `<url><loc>${SITE}/portfolio/${esc(c.slug)}/</loc>${isoDate(c.date) ? `<lastmod>${isoDate(c.date)}</lastmod>` : ''}${imgXml(c)}</url>`),
  ];
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${sm.join('\n')}\n</urlset>\n`);
  // Конфіг для адмінки (лише публічні значення)
  fs.mkdirSync(path.join(OUT, 'admin'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'admin', 'config.json'), JSON.stringify({ repo: S.github_repo, branch: S.github_branch || 'main', cloud_name: S.cloudinary_cloud_name, api_key: S.cloudinary_api_key }));

  console.log(`✔ Зібрано ${written.length} сторінок → dist/`);
  if (gLinks.length && !process.env.CI) {
    console.log('Приватні галереї (посилання для клієнтів):');
    gLinks.forEach((l) => console.log('  • ' + l));
  }
}
build();
