// Build-time list of everything the client can edit in /admin (served as /admin/fields.json,
// but blocked from the web by admin/.htaccess: only the PHP admin reads it from disk).
import type { APIRoute } from 'astro';
import { editable as homeData } from '../../data/home';
import { editable as pagesData } from '../../data/pages';
import { contactBase } from '../../data/site';
import { originals, IMAGE_KEYS } from '../../data/overrides';

type Field = {
  path: string; label: string; kind: 'text' | 'long' | 'image'; value: string;
  original?: string; html?: boolean; sizeKeys?: { w: string; h: string };
};
type Section = { id: string; name: string; fields: Field[] };
type Group = { id: string; name: string; sections: Section[] };

// Never editable: links, ids, layout flags and functional lists.
const SKIP = new Set(['href', 'id', 'tone', 'w', 'h', 'programmeOptions', 'groupSizes', 'members']);

const GROUPS: Record<string, string> = {
  home: 'Home', about: 'About', workshopsPage: 'Workshops', wellnessPage: 'Workplace Wellness',
  corporatePage: 'Corporate Training', facilitationPage: 'Facilitation Training', tailored: 'Tailored Programmes',
  approachPage: 'Our Approach', contactPage: 'Contact', ctaBand: 'Site-wide', site: 'Site settings',
};
const HOME_SECTIONS: Record<string, string> = {
  seo: 'Search & sharing (SEO)', hero: 'Hero', pillars: 'Three pillars', aiHumanity: 'More technology, not less humanity',
  audiences: 'Who it is for', connection: 'Connected online', workshops: 'Workshops in focus', wellness: 'Workplace wellness',
  teamBuilding: 'Team building', approach: 'How people learn', framework: 'Human Intelligence Framework™',
  timeLadder: 'Time ladder', stats: 'Numbers', clients: 'Clients heading', about: 'About Dynamix', finalCta: 'Closing call to action',
};
const KEYS: Record<string, string> = {
  seo: 'Search & sharing', cta: 'Button', alt: 'Image description (for screen readers)', src: 'Image', figure: 'Hero figure image',
  who: 'Heading', word: 'Word', question: 'Question', tagline: 'Tagline', subtitle: 'Subtitle', intro: 'Intro', body: 'Body text',
  text: 'Text', title: 'Title', lead: 'Lead', kicker: 'Kicker', facts: 'Facts', statement: 'Statement', forWho: 'Who it is for',
  listLead: 'List introduction', list: 'List', takeaway: 'Take-away', boundary: 'Role boundary', focus: 'Learning focus',
  person: 'Contact person', whatsapp: 'WhatsApp number', phone: 'Phone number', email: 'Email address', legal: 'Legal company name', brand: 'Brand name',
  after: 'Closing sentence', outcome: 'Shared learning outcome (all six sessions)', questions: 'Questions', bullets: 'Bullet points', steps: 'Steps', items: 'Items', stages: 'Stages',
};
const humanize = (k: string) => KEYS[k] ?? k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const itemName = (o: any): string =>
  typeof o === 'object' && o ? [o.title, o.who, o.word, o.name, o.label, o.question].find((v) => typeof v === 'string') ?? '' : '';

function collect(ns: string, rootKey: string, root: unknown, groups: Map<string, Group>) {
  const gName = ns === 'home' ? GROUPS.home : ns === 'site' ? GROUPS.site : GROUPS[rootKey] ?? humanize(rootKey);
  const group = groups.get(gName) ?? { id: gName.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: gName, sections: [] };
  groups.set(gName, group);

  const walk = (node: any, trail: string[], labels: string[]) => {
    if (typeof node === 'string') {
      const key = trail[trail.length - 1];
      if (SKIP.has(key)) return;
      const first = ns === 'home' || ns === 'site' ? rootKey : trail[0];
      const secName = ns === 'home' ? HOME_SECTIONS[rootKey] ?? humanize(rootKey) : ns === 'site' ? 'Contact details' : rootKey === 'ctaBand' ? 'Closing banner' : humanize(first);
      let section = group.sections.find((s) => s.name === secName);
      if (!section) group.sections.push((section = { id: `${group.id}-${secName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: secName, fields: [] }));
      const path = [ns, rootKey, ...trail].join('.');
      const kind = IMAGE_KEYS.has(key) ? 'image' : node.length > 100 ? 'long' : 'text';
      const shown = key === 'src' ? labels.slice(0, -1) : labels;
      const f: Field = { path, label: shown.join(' › ') || humanize(key), kind, value: node };
      if (path in originals) f.original = String(originals[path]);
      if (/<strong>/.test(node) || (path in originals && /<strong>/.test(String(originals[path])))) f.html = true;
      if (kind === 'image') {
        const parent = trail.slice(0, -1).reduce((n: any, k) => n[k], root as any);
        if (parent && typeof parent.w === 'number' && typeof parent.h === 'number')
          f.sizeKeys = { w: [ns, rootKey, ...trail.slice(0, -1), 'w'].join('.'), h: [ns, rootKey, ...trail.slice(0, -1), 'h'].join('.') };
      }
      section.fields.push(f);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((child, i) => {
        const isLeaf = typeof child === 'string';
        const parentKey = trail[trail.length - 1] ?? rootKey;
        const lbl = isLeaf ? `${humanize(parentKey)} ${i + 1}` : `Item ${i + 1}${itemName(child) ? ` – ${itemName(child)}` : ''}`;
        walk(child, [...trail, String(i)], isLeaf ? [...labels.slice(0, -1), lbl] : [...labels, lbl]);
      });
      return;
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (SKIP.has(k)) continue;
        const name = (ns !== 'home' && trail.length === 0 && ns !== 'site') || k === 'items' ? [] : [humanize(k)];
        walk(v, [...trail, k], k === 'seo' && trail.length === 0 ? [humanize(k)] : [...labels, ...name]);
      }
    }
  };
  walk(root, [], []);
}

export const GET: APIRoute = () => {
  const groups = new Map<string, Group>();
  for (const [k, v] of Object.entries(homeData)) collect('home', k, v, groups);
  for (const [k, v] of Object.entries(pagesData)) collect('pages', k, v, groups);
  collect('site', 'contact', contactBase, groups);
  const order = Object.values(GROUPS);
  const list = [...groups.values()].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return new Response(JSON.stringify({ generated: new Date().toISOString(), groups: list }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
