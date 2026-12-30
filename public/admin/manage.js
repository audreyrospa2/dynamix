(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let D = {}, tab = ['Team', 'Enquiries', 'Pages'].find((t) => location.hash === `#${t}`) || 'Blog';
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k.startsWith('on') ? (el[k] = v) : v !== false && el.setAttribute(k, v);
    el.append(...kids.flat().filter((x) => x != null && x !== false));
    return el;
  };
  const btn = (label, onclick, cls = 'ghost') => h('button', { type: 'button', class: `btn btn--${cls}`, onclick }, label);
  const say = (text, kind = 'ok') => $('msg').replaceChildren(text ? h('p', { class: `banner banner--${kind}` }, text) : '');

  async function api(url, body, form) {
    const res = await fetch(url, body || form ? { method: 'POST', headers: { 'X-CSRF-Token': D.csrf }, body: form || JSON.stringify(body) } : {});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }
  async function send(action, body, done) {
    say('Saving…', 'warn');
    try {
      await api(`collections.php?action=${action}`, body);
      await load();
      say(done);
      return true;
    } catch (e) { say(e.message, 'bad'); window.scrollTo(0, 0); return false; }
  }
  const LIVE = 'Saved. The website updates in about 2 minutes.';

  function field(obj, key, label, type = 'text') {
    if (type === 'image') {
      const path = h('span', { class: 'hint' }, obj[key] || 'No picture yet');
      return h('div', { class: 'field' }, h('b', {}, label), path, h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', onchange: async (e) => {
        const form = new FormData();
        form.append('image', e.target.files[0]);
        try { obj[key] = (await api('api.php?action=upload', null, form)).path; path.textContent = obj[key]; } catch (err) { say(err.message, 'bad'); }
      } }));
    }
    const input = h(type === 'area' ? 'textarea' : 'input', type === 'area' ? { rows: key === 'body' ? 18 : 3 } : { type });
    if (type === 'checkbox') input.checked = !!obj[key]; else input.value = obj[key] ?? '';
    input.oninput = () => { obj[key] = type === 'checkbox' ? input.checked : input.value; };
    return h('label', { class: 'field' }, h('b', {}, label), input);
  }

  function editPost(source, isNew) {
    const p = structuredClone(source);
    p.tags = (p.tags || []).join(', ');
    const ev = { ...p.event };
    say('');
    $('main').replaceChildren(h('section', { class: 'card' },
      h('h2', {}, isNew ? 'New post' : 'Edit post'),
      isNew ? field(p, 'slug', 'Web address (e.g. my-new-post)') : h('p', { class: 'hint' }, `/blog/${p.slug}/`),
      field(p, 'title', 'Title'), field(p, 'date', 'Publish date', 'date'), field(p, 'excerpt', 'Short summary (max 300 characters)', 'area'),
      field(p, 'body', 'Content (Markdown)', 'area'), field(p, 'cover', 'Cover picture', 'image'), field(p, 'coverAlt', 'Cover description'),
      field(p, 'poster', 'Poster (optional)', 'image'), field(p, 'posterAlt', 'Poster description'), field(p, 'tags', 'Tags, separated by commas'),
      field(p, 'ctaLabel', 'Button label'), field(p, 'ctaUrl', 'Button link', 'url'),
      h('h2', {}, 'Event details (leave the start empty if not an event)'),
      field(ev, 'start', 'Start, e.g. 2027-01-14T10:00:00+08:00'), field(ev, 'end', 'End'), field(ev, 'venue', 'Venue'), field(ev, 'language', 'Language'), field(ev, 'fee', 'Fee'),
      field(p, 'draft', 'Draft (hidden from the website)', 'checkbox'),
      h('div', {}, btn('Save', () => {
        const event = Object.fromEntries(Object.entries(ev).filter(([, v]) => v !== ''));
        if (event.start && [event.start, event.end || event.start].some((v) => Number.isNaN(Date.parse(v)))) return say('Check the event start and end.', 'bad');
        const post = { ...p, tags: p.tags.split(','), event };
        if (!event.start) delete post.event;
        send('save-post', { post, isNew }, LIVE);
      }, 'primary'), ' ', btn('Cancel', render))));
    window.scrollTo(0, 0);
  }

  const row = (title, note, ...actions) => h('section', { class: 'card' }, h('h2', {}, title), h('p', { class: 'hint' }, note), h('div', {}, actions.flatMap((a) => [a, ' '])));

  const NAMES = { wellness: 'Workplace Wellness', corporate: 'Corporate Training', facilitation: 'Facilitation Training', tailored: 'Tailored Programmes' };
  const savePages = () => send('save-pages', { services: D.services }, LIVE);

  function addCopy(base, data, title) {
    D.services.copies.push({ base, title: `${title} (copy)`.slice(0, 60), slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-copy`, hidden: true, data: structuredClone(data) });
    editPage(D.services.copies.at(-1));
  }

  function editPage(p) {
    const inputs = [];
    const walk = (node, trail) => Object.entries(node).forEach(([k, v]) => {
      if (['href', 'id', 'tone'].includes(k)) return;
      if (v && typeof v === 'object') walk(v, [...trail, k]);
      else if (typeof v === 'string') inputs.push(field(node, k, [...trail, k].map((x) => (/^\d+$/.test(x) ? Number(x) + 1 : x)).join(' › '), k === 'src' || k === 'figure' ? 'image' : v.length > 80 ? 'area' : 'text'));
    });
    walk(p.data, []);
    say('');
    $('main').replaceChildren(h('section', { class: 'card' }, h('h2', {}, `Edit: ${p.title}`),
      field(p, 'title', 'Menu name'), field(p, 'slug', 'Web address'), field(p, 'hidden', 'Hidden from the website', 'checkbox'), ...inputs,
      h('div', {}, btn('Save', savePages, 'primary'), ' ', btn('Cancel', () => load()))));
    window.scrollTo(0, 0);
  }

  const views = {
    Pages: () => [
      Object.entries(NAMES).map(([key, name]) => {
        const off = D.services.hidden.includes(key);
        return row(name, off ? 'Hidden' : 'Visible',
          btn(off ? 'Unhide' : 'Hide', () => { D.services.hidden = off ? D.services.hidden.filter((k) => k !== key) : [...D.services.hidden, key]; savePages(); }),
          btn('Duplicate', () => addCopy(key, D.bases[key], name)));
      }),
      D.services.copies.map((p, i) => row(p.title, `/${p.slug}/ · ${p.hidden ? 'Hidden' : 'Visible'}`,
        btn('Edit', () => editPage(p)),
        btn(p.hidden ? 'Unhide' : 'Hide', () => { p.hidden = !p.hidden; savePages(); }),
        btn('Duplicate', () => addCopy(p.base, p.data, p.title)),
        btn('Delete', () => { if (confirm(`Delete “${p.title}”?`)) { D.services.copies.splice(i, 1); savePages(); } }))),
    ],
    Blog: () => [
      btn('+ Add post', () => editPost({ date: new Date().toISOString().slice(0, 10), draft: true }, true), 'primary'),
      D.posts.map((p) => row(p.title, `${p.date} · ${p.draft ? 'Draft' : 'Published'}`,
        btn('Edit', () => editPost(p, false)),
        btn('Duplicate', () => editPost({ ...p, slug: `${p.slug}-copy`, title: `${p.title} (copy)`, draft: true }, true)),
        btn('Delete', () => confirm(`Delete “${p.title}”?`) && send('delete-post', { slug: p.slug }, LIVE)))),
    ],
    Team: () => [
      h('div', {}, btn('+ Add member', () => { D.team.push({ role: 'Trainer & Facilitator' }); render(); }), ' ', btn('Save team', () => send('save-team', { team: D.team }, LIVE), 'primary')),
      D.team.map((m, i) => h('section', { class: 'card' },
        field(m, 'name', 'Name'), field(m, 'role', 'Role'), field(m, 'intro', 'Introduction', 'area'), field(m, 'src', 'Photo', 'image'),
        h('div', {}, btn('Duplicate', () => { D.team.splice(i + 1, 0, { ...m }); render(); }), ' ',
          btn('Move up', () => { if (i) { D.team.splice(i - 1, 0, ...D.team.splice(i, 1)); render(); } }), ' ',
          btn('Remove', () => { D.team.splice(i, 1); render(); })))),
    ],
    Enquiries: () => D.enquiries.length ? D.enquiries.map((q) => row(`${q.name}${q.organisation ? ` · ${q.organisation}` : ''}`, `${q.at} · ${q.email}`,
      h('p', {}, [q.programme, q.size, q.date, q.budget].filter(Boolean).join(' · ')), h('p', { style: 'white-space:pre-wrap' }, q.message),
      btn('Delete', () => confirm('Delete this enquiry?') && send('delete-enquiry', { id: q.id }, 'Deleted.')))) : [h('p', {}, 'No enquiries yet.')],
  };

  function render() {
    $('tabs').replaceChildren(...Object.keys(views).map((name) => btn(name, () => { tab = name; say(''); render(); }, name === tab ? 'primary' : 'ghost')));
    $('main').replaceChildren(...views[tab]().flat());
  }
  async function load() { D = await api('collections.php?action=list'); render(); }
  load().catch((e) => say(e.message, 'bad'));
})();
