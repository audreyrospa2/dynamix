// Dynamix Plus admin UI. Plain JavaScript, no dependencies, no inline code (strict CSP).
// All text is inserted with textContent/createTextNode, never innerHTML.
(() => {
  'use strict';
  const app = document.getElementById('app');
  const S = {
    csrf: '', user: null, repo: '', groups: [], overrides: {}, deploy: { state: 'unknown' }, warning: '',
    groupId: null, query: '', pending: new Map(), previews: new Map(), publishing: false, poll: null, banner: null,
  };

  /* ---------- tiny DOM helper ---------- */
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };

  /* ---------- API ---------- */
  async function api(action, { method = 'GET', body, form, query = '' } = {}) {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (method === 'POST') opts.headers['X-CSRF-Token'] = S.csrf;
    if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    if (form) opts.body = form;
    const res = await fetch(`api.php?action=${encodeURIComponent(action)}${query ? `&${query}` : ''}`, opts);
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401) { location.reload(); throw new Error('signed out'); }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { field: data.field });
    return data;
  }

  /* ---------- values ---------- */
  const fields = () => S.groups.flatMap((g) => g.sections.flatMap((s) => s.fields));
  const byPath = () => new Map(fields().map((f) => [f.path, f]));
  const origValue = (f) => (f.original !== undefined ? f.original : f.value);
  const savedValue = (f) => (f.path in S.overrides ? S.overrides[f.path] : origValue(f));
  const toDisplay = (f, v) => (f.html ? v.replace(/<strong>(.*?)<\/strong>/g, '**$1**') : v);
  const fromDisplay = (f, v) => (f.html ? v.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>') : v);
  const currentValue = (f) => {
    const p = S.pending.get(f.path);
    if (!p) return savedValue(f);
    return p.value === null ? origValue(f) : p.value;
  };

  function setPending(f, entry) {
    // entry.value: string | null (null = back to original)
    const saved = savedValue(f);
    const target = entry.value === null ? origValue(f) : entry.value;
    if (target === saved && !entry.w) S.pending.delete(f.path);
    else S.pending.set(f.path, entry);
    refreshBar();
    refreshFieldState(f);
  }

  function computeChanges() {
    const changes = {};
    const idx = byPath();
    for (const [path, e] of S.pending) {
      const f = idx.get(path);
      if (!f) continue;
      const toOriginal = e.value === null || e.value === origValue(f);
      if (toOriginal) {
        if (path in S.overrides) {
          changes[path] = null;
          if (f.sizeKeys) { changes[f.sizeKeys.w] = null; changes[f.sizeKeys.h] = null; }
        }
        continue;
      }
      changes[path] = e.value;
      if (f.kind === 'image' && f.sizeKeys && e.w) { changes[f.sizeKeys.w] = e.w; changes[f.sizeKeys.h] = e.h; }
    }
    return changes;
  }

  /* ---------- layout ---------- */
  const pill = () => {
    const d = S.deploy.state;
    const map = { live: ['Live', 'ok'], building: ['Publishing… (about 2 minutes)', 'warn'], pending: ['Publishing… (about 2 minutes)', 'warn'], failed: ['Last publish failed', 'bad'], unknown: ['Status unknown', 'muted'] };
    const [text, cls] = map[d] || map.unknown;
    const el = h('span', { class: `pill pill--${cls}` }, text);
    return S.deploy.url && d === 'failed' ? h('a', { href: S.deploy.url, target: '_blank', rel: 'noopener noreferrer', class: 'pill-link' }, el) : el;
  };

  function renderShell() {
    app.replaceChildren(
      h('header', { class: 'top' },
        h('img', { class: 'top__logo', src: '/images/logo-dynamix-plus.webp', width: '900', height: '281', alt: 'Dynamix Plus' }),
        h('span', { class: 'top__title' }, 'Website admin'),
        h('span', { id: 'pill-slot' }, pill()),
        h('span', { class: 'top__spacer' }),
        h('a', { class: 'top__link', href: 'manage.php' }, 'Blog, team & enquiries'),
        h('a', { class: 'top__link', href: '/', target: '_blank', rel: 'noopener' }, 'View site ↗'),
        h('span', { class: 'top__user' }, S.user.name),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: logout }, 'Sign out'),
      ),
      S.warning ? h('p', { class: 'banner banner--warn', role: 'status' }, S.warning) : '',
      h('div', { id: 'banner-slot' }),
      h('div', { class: 'layout' },
        h('nav', { class: 'nav', 'aria-label': 'Pages' },
          h('input', { class: 'search', type: 'search', placeholder: 'Search all text…', 'aria-label': 'Search all text', oninput: (e) => { S.query = e.target.value.trim().toLowerCase(); renderMain(); } }),
          h('ul', { id: 'nav-list' }),
        ),
        h('main', { id: 'main', class: 'main' }),
      ),
      h('footer', { class: 'bar', id: 'bar' }),
    );
    renderNav();
    renderMain();
    refreshBar();
  }

  function renderNav() {
    const list = document.getElementById('nav-list');
    list.replaceChildren(...S.groups.map((g) => {
      const n = [...S.pending.keys()].filter((p) => g.sections.some((s) => s.fields.some((f) => f.path === p))).length;
      return h('li', {},
        h('button', { type: 'button', class: `nav__item${g.id === S.groupId && !S.query ? ' is-active' : ''}`, onclick: () => { S.groupId = g.id; S.query = ''; document.querySelector('.search').value = ''; renderNav(); renderMain(); window.scrollTo(0, 0); } },
          g.name, n ? h('span', { class: 'count' }, n) : null));
    }), ...['Pages', 'Blog', 'Team', 'Enquiries'].map((name) => h('li', {}, h('a', { class: 'nav__item', href: `manage.php#${name}` }, name))));
  }

  function renderMain() {
    const main = document.getElementById('main');
    if (S.query) {
      const hits = S.groups.map((g) => ({ g, fs: g.sections.flatMap((s) => s.fields.map((f) => ({ f, s }))).filter(({ f }) => (f.label + ' ' + currentValue(f)).toLowerCase().includes(S.query)) })).filter((x) => x.fs.length);
      main.replaceChildren(h('h1', {}, `Search results`), ...(hits.length ? hits.flatMap(({ g, fs }) => [h('h2', { class: 'group-title' }, g.name), ...fs.map(({ f, s }) => fieldEl(f, s.name))]) : [h('p', { class: 'muted' }, 'Nothing found.')]));
      return;
    }
    const g = S.groups.find((x) => x.id === S.groupId) || S.groups[0];
    S.groupId = g.id;
    main.replaceChildren(
      h('h1', {}, g.name),
      h('p', { class: 'hint' }, 'Edit the text below, then press “Publish changes” at the bottom. Nothing goes live until you publish. In some fields, put **double asterisks** around words to make them bold.'),
      ...g.sections.map((s) => h('section', { class: 'card', id: s.id }, h('h2', {}, s.name), ...s.fields.map((f) => fieldEl(f)))),
    );
  }

  /* ---------- fields ---------- */
  function fieldEl(f, sectionName) {
    const id = `f-${f.path}`;
    const wrap = h('div', { class: 'field', 'data-path': f.path });
    const head = h('div', { class: 'field__head' },
      h('label', { for: id }, (sectionName ? `${sectionName} › ` : '') + f.label),
      h('span', { class: 'field__state' }),
      h('button', { type: 'button', class: 'link-btn field__reset', onclick: () => resetField(f, wrap) }, 'Reset to original'));
    wrap.append(head);

    if (f.kind === 'image') {
      const img = h('img', { class: 'thumb', alt: '', src: previewSrc(f) });
      img.addEventListener('error', () => img.replaceWith(h('div', { class: 'thumb thumb--missing' }, 'Preview appears after publishing')));
      const file = h('input', { type: 'file', id, accept: 'image/jpeg,image/png,image/webp', class: 'visually-hidden', onchange: (e) => onImage(f, e.target, wrap) });
      wrap.append(h('div', { class: 'imgrow' }, img, h('div', {}, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => file.click() }, 'Replace image…'), file,
        h('p', { class: 'hint' }, 'JPG, PNG or WebP. It is resized and optimised automatically. Use a similar shape to the current image.'), h('p', { class: 'field__err', role: 'alert' }))));
    } else {
      const val = toDisplay(f, currentValue(f));
      const input = f.kind === 'long' ? h('textarea', { id, rows: Math.min(10, Math.max(3, Math.ceil(val.length / 70))), maxlength: '3000' }) : h('input', { id, type: 'text', maxlength: '3000' });
      input.value = val;
      input.addEventListener('input', () => setPending(f, { value: fromDisplay(f, input.value) }));
      wrap.append(input, h('p', { class: 'field__err', role: 'alert' }));
    }
    refreshFieldState(f, wrap);
    return wrap;
  }

  const previewSrc = (f) => S.previews.get(f.path) || currentValue(f);

  function refreshFieldState(f, el) {
    el = el || document.querySelector(`.field[data-path="${CSS.escape(f.path)}"]`);
    if (!el) return;
    const edited = S.pending.has(f.path);
    const overridden = currentValue(f) !== origValue(f);
    el.classList.toggle('is-edited', edited);
    const state = el.querySelector('.field__state');
    state.textContent = edited ? 'Edited, not published yet' : overridden ? 'Changed from original' : '';
    el.querySelector('.field__reset').hidden = !overridden;
    el.querySelector('.field__err').textContent = '';
    renderNavCounts();
  }

  function renderNavCounts() {
    const list = document.getElementById('nav-list');
    if (!list) return;
    S.groups.forEach((g, i) => {
      const btn = list.children[i]?.firstChild;
      if (!btn) return;
      const n = [...S.pending.keys()].filter((p) => g.sections.some((s) => s.fields.some((f) => f.path === p))).length;
      btn.querySelector('.count')?.remove();
      if (n) btn.append(h('span', { class: 'count' }, n));
    });
  }

  function resetField(f, wrap) {
    S.previews.delete(f.path);
    setPending(f, { value: null });
    const input = wrap.querySelector('input[type=text], textarea');
    if (input) input.value = toDisplay(f, origValue(f));
    const img = wrap.querySelector('img.thumb');
    if (img) img.src = origValue(f);
    refreshFieldState(f, wrap);
  }

  /* ---------- images ---------- */
  async function shrink(file) {
    // Resize in the browser first, so large phone photos upload quickly. Falls back to the original file.
    try {
      const bmp = await createImageBitmap(file);
      const max = 2400;
      const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.88));
      return blob && blob.size < file.size ? blob : file;
    } catch { return file; }
  }

  async function onImage(f, input, wrap) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const err = wrap.querySelector('.field__err');
    err.textContent = '';
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { err.textContent = 'Please choose a JPG, PNG or WebP image.'; return; }
    wrap.classList.add('is-busy');
    try {
      const blob = await shrink(file);
      const form = new FormData();
      form.append('image', blob, 'upload');
      const r = await api('upload', { method: 'POST', form });
      S.previews.set(f.path, URL.createObjectURL(blob));
      setPending(f, { value: r.path, w: r.w, h: r.h });
      const img = wrap.querySelector('.thumb');
      const fresh = h('img', { class: 'thumb', alt: '', src: S.previews.get(f.path) });
      img.replaceWith(fresh);
    } catch (e) { err.textContent = e.message; }
    wrap.classList.remove('is-busy');
  }

  /* ---------- publish bar ---------- */
  function refreshBar() {
    const bar = document.getElementById('bar');
    if (!bar) return;
    const n = S.pending.size;
    bar.replaceChildren(
      h('span', { class: 'bar__msg' }, n ? `${n} unpublished change${n === 1 ? '' : 's'}` : 'No unpublished changes'),
      n ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: discard }, 'Discard changes') : '',
      h('button', { class: 'btn btn--primary', type: 'button', disabled: !n || S.publishing, onclick: publish }, S.publishing ? 'Publishing…' : 'Publish changes'),
    );
    bar.classList.toggle('is-active', n > 0);
  }

  function discard() {
    if (!confirm('Discard all unpublished changes?')) return;
    S.pending.clear();
    S.previews.clear();
    renderNav(); renderMain(); refreshBar();
  }

  function banner(kind, text) {
    document.getElementById('banner-slot').replaceChildren(text ? h('p', { class: `banner banner--${kind}`, role: 'status' }, text) : '');
  }

  async function publish() {
    const changes = computeChanges();
    if (!Object.keys(changes).length) { S.pending.clear(); refreshBar(); renderMain(); return; }
    S.publishing = true; refreshBar(); banner('warn', 'Publishing…');
    try {
      const r = await api('publish', { method: 'POST', body: { changes } });
      for (const [p, v] of Object.entries(changes)) { if (v === null) delete S.overrides[p]; else S.overrides[p] = v; }
      S.pending.clear();
      S.deploy = { state: 'building', sha: r.sha };
      banner('ok', 'Saved. Your changes will be live in about 2 minutes. You can keep editing meanwhile.');
      renderNav(); renderMain();
      pollStatus(r.sha);
    } catch (e) {
      banner('bad', e.message);
      if (e.field) { S.groupId = S.groups.find((g) => g.sections.some((s) => s.fields.some((f) => f.path === e.field)))?.id || S.groupId; S.query = ''; renderNav(); renderMain(); const el = document.querySelector(`.field[data-path="${CSS.escape(e.field)}"] .field__err`); if (el) el.textContent = e.message; }
    }
    S.publishing = false; refreshBar(); updatePill();
  }

  function updatePill() { const slot = document.getElementById('pill-slot'); if (slot) slot.replaceChildren(pill()); }

  function pollStatus(sha) {
    clearTimeout(S.poll);
    let tries = 0;
    const tick = async () => {
      tries++;
      try {
        const d = await api('status', { query: /^[a-f0-9]{40}$/.test(sha) ? `sha=${sha}` : '' });
        S.deploy = { ...d, sha };
      } catch { /* keep polling */ }
      updatePill();
      if (['live', 'failed'].includes(S.deploy.state)) {
        banner(S.deploy.state === 'live' ? 'ok' : 'bad', S.deploy.state === 'live' ? 'Your changes are now live.' : 'The website build failed, so the changes are not live. Please contact your developer.');
        return;
      }
      if (tries < 60) S.poll = setTimeout(tick, 8000);
    };
    S.poll = setTimeout(tick, 5000);
  }

  async function logout() {
    if (S.pending.size && !confirm('You have unpublished changes. Sign out anyway?')) return;
    S.pending.clear();
    try { await api('logout', { method: 'POST' }); } catch { /* ignore */ }
    location.reload();
  }

  window.addEventListener('beforeunload', (e) => { if (S.pending.size) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- boot ---------- */
  (async () => {
    try {
      const st = await api('state');
      Object.assign(S, { csrf: st.csrf, user: st.user, repo: st.repo, groups: st.groups, overrides: st.overrides || {}, deploy: st.deploy || { state: 'unknown' }, warning: st.warning || '' });
      S.groupId = S.groups[0]?.id;
      renderShell();
      if (S.deploy.state === 'building') pollStatus(S.deploy.sha || '');
    } catch (e) {
      app.replaceChildren(h('p', { class: 'loading' }, e.message));
    }
  })();
})();
