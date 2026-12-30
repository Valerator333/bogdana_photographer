/* Меню на мобільних */
(() => {
  const b = document.querySelector('.nav-toggle');
  const n = document.getElementById('site-nav');
  if (!b || !n) return;
  b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    n.classList.toggle('open', open);
  });
  n.addEventListener('click', (e) => { if (e.target.closest('a')) { b.setAttribute('aria-expanded', 'false'); n.classList.remove('open'); } });
})();
