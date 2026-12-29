(() => {
  const nav = document.getElementById('site-nav');
  const toggle = nav.querySelector('.nav__toggle');
  const menu = document.getElementById('nav-menu');

  function closeMenu() {
    menu.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', '展开导航菜单');
  }

  toggle.addEventListener('click', () => {
    const open = menu.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '收起导航菜单' : '展开导航菜单');
  });

  menu.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      closeMenu();
      toggle.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 960) closeMenu();
  });

  function formatSize(bytes) {
    if (!Number.isFinite(bytes)) return '';
    const mb = bytes / 1024 / 1024;
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
  }

  fetch('downloads/manifest.json')
    .then(response => response.ok ? response.json() : null)
    .then(manifest => {
      if (!manifest) return;
      const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
      for (const el of document.querySelectorAll('[data-download-version]')) el.textContent = manifest.version;
      for (const file of manifest.files || []) {
        for (const link of document.querySelectorAll(`[data-download="${file.key}"]`)) link.href = !local && file.url ? file.url : `downloads/${file.name}`;
        for (const size of document.querySelectorAll(`[data-size="${file.key}"]`)) size.textContent = formatSize(file.size);
        for (const size of document.querySelectorAll(`a[data-download="${file.key}"] [data-size="${file.key}"]`)) size.textContent = `，${formatSize(file.size)}`;
      }
    })
    .catch(() => {});

  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      const code = button.closest('.code-block')?.querySelector('code');
      if (!code) return;
      const text = code.textContent;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      button.textContent = '已复制';
      button.classList.add('is-copied');
      clearTimeout(button._resetTimer);
      button._resetTimer = setTimeout(() => {
        button.textContent = '复制';
        button.classList.remove('is-copied');
      }, 1600);
    });
  }
})();
