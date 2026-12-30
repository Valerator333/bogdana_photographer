/* Галерея: лайтбокс, обране, завантаження (одне фото / ZIP), поділитися. Без залежностей. */
(() => {
  const grid = document.querySelector('.grid[data-gallery]');
  if (!grid) return;
  const D = grid.dataset;
  const client = D.client === '1';
  const $ = (s, r = document) => r.querySelector(s);
  const figs = [...grid.querySelectorAll('.ph')];
  const links = figs.map((f) => f.querySelector('a'));
  const photos = links.map((a, i) => ({ full: a.dataset.full, orig: a.dataset.orig, n: figs[i].dataset.n }));
  const canFav = client && D.favs === '1';
  const canDl = client && D.dl === '1';

  const SVG = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    x: SVG('<path d="M5 5l14 14M19 5 5 19"/>'),
    prev: SVG('<path d="M15 4.500 7.500 12 15 19.500"/>'),
    next: SVG('<path d="M9 4.500 16.500 12 9 19.500"/>'),
    heart: SVG('<path d="M12 20.500s-7.500-4.600-9.200-9.400C1.600 7.600 3.600 4.500 6.800 4.500c2 0 3.500 1 5.200 3 1.700-2 3.200-3 5.200-3 3.200 0 5.200 3.100 4 6.600-1.700 4.800-9.200 9.400-9.200 9.400z"/>'),
    dl: SVG('<path d="M12 3.500v12.500M6.500 10.500 12 16l5.500-5.500M4 20.500h16"/>'),
  };

  /* --- допоміжне --- */
  let toastTimer;
  function toast(msg) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select(); let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
      ta.remove(); return ok;
    }
  }
  const isCld = (u) => /res\.cloudinary\.com\/.+\/image\/upload\//.test(u);
  const dlUrl = (u) => (isCld(u) ? u.replace('/image/upload/', '/image/upload/fl_attachment/') : u);
  const slug = (s) => (s || 'photos').toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '-').replace(/^-|-$/g, '') || 'photos';
  const fileName = (i) => {
    const m = photos[i].orig.split('?')[0].match(/\.(jpe?g|png|webp|avif|gif)$/i);
    return `${slug(D.title)}-${photos[i].n}.${m ? m[1].toLowerCase() : 'jpg'}`;
  };
  function dlOne(i) {
    const a = document.createElement('a');
    a.href = dlUrl(photos[i].orig); a.download = fileName(i); a.rel = 'noopener';
    document.body.append(a); a.click(); a.remove();
  }

  /* --- обране --- */
  const key = 'pxfav:' + (D.code || location.pathname);
  let favs = new Set();
  try { favs = new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch (e) { /* ignore */ }
  function saveFavs() { try { localStorage.setItem(key, JSON.stringify([...favs])); } catch (e) { /* ignore */ } renderFavs(); }
  function toggleFav(i) { favs.has(i) ? favs.delete(i) : favs.add(i); saveFavs(); }
  function renderFavs() {
    figs.forEach((f, i) => {
      const b = f.querySelector('.fav'); if (!b) return;
      const on = favs.has(i);
      f.classList.toggle('is-fav', on); b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', on ? 'Прибрати з обраного' : 'Додати в обране');
    });
    const c = $('#btn-fav .cnt'); if (c) { c.textContent = favs.size; c.hidden = !favs.size; }
    syncLb();
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.fav'); if (!b) return;
    e.preventDefault(); toggleFav(+b.dataset.fav);
  });

  /* --- лайтбокс --- */
  const lb = document.createElement('dialog');
  lb.className = 'lb'; lb.setAttribute('aria-label', 'Перегляд фото');
  lb.innerHTML = `<button class="lb-x" type="button" aria-label="Закрити">${I.x}</button>
<button class="lb-prev" type="button" aria-label="Попереднє фото">${I.prev}</button>
<button class="lb-next" type="button" aria-label="Наступне фото">${I.next}</button>
<div class="lb-stage"><img alt=""></div>
<div class="lb-bar"><span class="lb-count"></span><span class="lb-tools">${canFav ? `<button class="lb-fav" type="button" aria-label="Додати в обране">${I.heart}</button>` : ''}${canDl ? `<button class="lb-dl" type="button" aria-label="Завантажити фото">${I.dl}</button>` : ''}</span></div>`;
  document.body.append(lb);
  const lbImg = $('.lb-stage img', lb);
  let cur = 0;
  const pre = (i) => { const n = (i + photos.length) % photos.length; const im = new Image(); im.src = photos[n].full; };
  function show(i) {
    cur = (i + photos.length) % photos.length;
    lbImg.src = photos[cur].full;
    lbImg.alt = links[cur].querySelector('img')?.alt || '';
    $('.lb-count', lb).textContent = `${cur + 1} / ${photos.length}`;
    pre(cur + 1); pre(cur - 1); syncLb();
  }
  function syncLb() {
    const b = $('.lb-fav', lb); if (!b) return;
    const on = favs.has(cur); b.classList.toggle('on', on);
    b.setAttribute('aria-label', on ? 'Прибрати з обраного' : 'Додати в обране');
  }
  function open(i) { show(i); if (!lb.open) lb.showModal(); $('.lb-x', lb).focus(); }
  links.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); open(i); }));
  $('.lb-x', lb).onclick = () => lb.close();
  $('.lb-prev', lb).onclick = () => show(cur - 1);
  $('.lb-next', lb).onclick = () => show(cur + 1);
  $('.lb-fav', lb)?.addEventListener('click', () => toggleFav(cur));
  $('.lb-dl', lb)?.addEventListener('click', () => dlOne(cur));
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(cur - 1);
    else if (e.key === 'ArrowRight') show(cur + 1);
  });
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target.classList.contains('lb-stage')) lb.close(); });
  let sx = null;
  const stage = $('.lb-stage', lb);
  stage.addEventListener('pointerdown', (e) => { sx = e.clientX; });
  stage.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1));
  });
  lb.addEventListener('close', () => { try { links[cur].focus({ preventScroll: true }); } catch (e) { /* ignore */ } });

  if (!client) return;

  /* --- ZIP (без стиснення, власний мінімальний writer) --- */
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const csize = central.reduce((s, p) => s + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }
  let busy = false;
  async function zipDownload(indices, label) {
    if (busy) return; busy = true;
    const prog = $('#prog'); const q = [...indices]; const files = []; let done = 0, failed = 0;
    const show = () => { prog.hidden = false; prog.textContent = `Готуємо архів: ${done} з ${indices.length}`; };
    show();
    const worker = async () => {
      while (q.length) {
        const i = q.shift();
        try { const r = await fetch(photos[i].orig); if (!r.ok) throw new Error(r.status); files[indices.indexOf(i)] = { name: fileName(i), blob: await r.blob() }; }
        catch (e) { failed++; }
        done++; show();
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
      const ok = files.filter(Boolean);
      if (!ok.length) throw new Error('empty');
      prog.textContent = 'Збираємо архів…';
      const blob = await makeZip(ok);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${slug(D.title)}-${label}.zip`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast(failed ? `Архів готовий, але ${failed} фото не вдалося додати` : 'Архів завантажується');
    } catch (e) {
      toast('Не вдалося створити архів. Спробуйте завантажити фото по одному.');
    } finally { prog.hidden = true; busy = false; }
  }
  const dlBtn = $('#btn-dl');
  if (dlBtn && dlBtn.tagName === 'BUTTON') dlBtn.addEventListener('click', () => zipDownload(photos.map((_, i) => i), 'усі'));

  /* --- поділитися --- */
  $('#btn-share')?.addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: D.title, url: location.href }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    toast((await copy(location.href)) ? 'Посилання скопійовано' : 'Скопіюйте посилання з адресного рядка');
  });

  /* --- панель «Обране» --- */
  if (!canFav) return;
  const dlg = $('#favdlg');
  const listText = () => {
    const nums = [...favs].sort((a, b) => a - b).map((i) => photos[i].n);
    return `Вибрані фото з галереї «${D.title}» (${nums.length}): ${nums.join(', ')}`;
  };
  function renderPanel() {
    const arr = [...favs].sort((a, b) => a - b);
    $('#favinfo', dlg).textContent = arr.length ? `Вибрано фото: ${arr.length}. Натисніть на мініатюру, щоб відкрити.` : 'Поки нічого не вибрано. Натискайте на серце біля фото, які хочете отримати.';
    const th = $('#favthumbs', dlg); th.innerHTML = '';
    arr.forEach((i) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `Фото ${photos[i].n}`);
      const src = links[i].querySelector('img'); const im = document.createElement('img'); im.src = src.currentSrc || src.src; im.alt = '';
      const s = document.createElement('span'); s.textContent = photos[i].n; b.append(im, s);
      b.onclick = () => { dlg.close(); open(i); }; th.append(b);
    });
    ['#fav-send', '#fav-zip', '#fav-copy', '#fav-clear'].forEach((s) => { const el = $(s, dlg); if (el) el.hidden = !arr.length; });
    if (!canDl) $('#fav-zip', dlg).hidden = true;
  }
  $('#btn-fav')?.addEventListener('click', () => { renderPanel(); dlg.showModal(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('#fav-clear', dlg).onclick = () => { favs.clear(); saveFavs(); renderPanel(); };
  $('#fav-copy', dlg).onclick = async () => toast((await copy(listText())) ? 'Список скопійовано' : 'Не вдалося скопіювати');
  $('#fav-zip', dlg).onclick = () => { dlg.close(); zipDownload([...favs].sort((a, b) => a - b), 'обране'); };
  $('#fav-send', dlg).onclick = async () => {
    const text = listText();
    if (D.email) { location.href = `mailto:${D.email}?subject=${encodeURIComponent('Вибір фото: ' + D.title)}&body=${encodeURIComponent(text)}`; return; }
    if (D.telegram) window.open(D.telegram, '_blank', 'noopener');
    await copy(text);
    toast(D.telegram ? 'Список скопійовано. Вставте його в чат' : 'Список скопійовано. Надішліть його фотографу');
  };
  renderFavs();
})();
