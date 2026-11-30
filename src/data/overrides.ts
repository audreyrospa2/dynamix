// Client edits made in /admin are stored in overrides.json as { "home.hero.tagline": "New text", ... }.
// At build time they are laid over the default copy in home.ts / pages.ts / site.ts, so the
// published site stays 100% static. Anything that does not pass validation is ignored (and logged),
// so a bad edit can never break the build or inject markup.
import raw from './overrides.json';

type Primitive = string | number;
const overrides = raw as Record<string, Primitive>;

/** Original (default) value of every field that has an override. Used by the admin's "Reset". */
export const originals: Record<string, Primitive> = {};

export const IMAGE_KEYS = new Set(['src', 'figure']);
export const IMAGE_RE = /^\/images\/[A-Za-z0-9_\-./]+\.(webp|jpe?g|png)$/;

const VALIDATORS: Record<string, RegExp> = {
  email: /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/,
  whatsapp: /^\+?[0-9 ()\-]{6,25}$/,
  phone: /^\+?[0-9 ()\-]{6,25}$/,
};

/** Plain text, or text with <strong> only. Everything else is removed. */
export function cleanText(input: string): string {
  let s = input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/<(?!\/?strong>)/g, '')
    .trim();
  const open = (s.match(/<strong>/g) ?? []).length;
  const close = (s.match(/<\/strong>/g) ?? []).length;
  if (open !== close) s = s.replace(/<\/?strong>/g, '');
  return s.slice(0, 3000);
}

export function applyOverrides(namespace: string, roots: Record<string, unknown>): void {
  const prefix = `${namespace}.`;
  for (const [path, value] of Object.entries(overrides)) {
    if (!path.startsWith(prefix)) continue;
    const parts = path.slice(prefix.length).split('.');
    const key = parts.pop() as string;
    let node: any = roots;
    for (const p of parts) node = node?.[p];
    if (node == null || typeof node !== 'object' || !(key in node)) {
      console.warn(`[overrides] ignored "${path}": no such field`);
      continue;
    }
    const old = node[key];
    if (typeof old !== typeof value) {
      console.warn(`[overrides] ignored "${path}": wrong type`);
      continue;
    }
    let next: Primitive = value;
    if (typeof value === 'string') {
      next = cleanText(value);
      const bad =
        next === '' ||
        (IMAGE_KEYS.has(key) && (!IMAGE_RE.test(next) || next.includes('..'))) ||
        (VALIDATORS[key] && !VALIDATORS[key].test(next));
      if (bad) {
        console.warn(`[overrides] ignored "${path}": invalid value`);
        continue;
      }
    } else if (!Number.isInteger(value) || value < 1 || value > 8000) {
      console.warn(`[overrides] ignored "${path}": invalid number`);
      continue;
    }
    if (!(path in originals)) originals[path] = old;
    node[key] = next;
  }
}
