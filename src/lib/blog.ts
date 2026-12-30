import { getCollection, type CollectionEntry } from 'astro:content';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export type Post = CollectionEntry<'blog'>;
const TZ = 'Asia/Hong_Kong';

export async function getPosts(): Promise<Post[]> {
  const all = await getCollection('blog', (p) => import.meta.env.DEV || !p.data.draft);
  return all.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

export const fmtDate = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(new Date(d));
export const fmtLongDate = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(new Date(d));
export const fmtTime = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(d));
export const fmtShort = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).format(new Date(d));

// Markdown -> sanitised HTML (the body is written in the admin, but never trust raw HTML).
export function renderBody(md: string): string {
  const html = marked.parse(md, { gfm: true, async: false }) as string;
  return sanitizeHtml(html, {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'img', 'blockquote', 'hr', 'br',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'code', 'pre'],
    allowedAttributes: { a: ['href', 'title', 'target', 'rel'], img: ['src', 'alt', 'width', 'height', 'loading'], th: ['align'], td: ['align'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    transformTags: {
      a: (tag, attribs) => {
        const external = /^https?:\/\//i.test(attribs.href ?? '');
        return { tagName: 'a', attribs: external ? { ...attribs, target: '_blank', rel: 'noopener noreferrer' } : attribs };
      },
      img: (tag, attribs) => ({ tagName: 'img', attribs: { ...attribs, loading: 'lazy' } }),
    },
  });
}

export function eventJsonLd(post: Post, site: URL) {
  const e = post.data.event;
  if (!e) return undefined;
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: post.data.title,
    description: post.data.excerpt,
    startDate: e.start,
    ...(e.end && { endDate: e.end }),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(e.venue && { location: { '@type': 'Place', name: e.venue, address: { '@type': 'PostalAddress', addressCountry: 'HK' } } }),
    image: [new URL(post.data.cover, site).href],
    organizer: { '@type': 'Organization', name: 'Dynamix Plus', url: site.origin },
    ...(post.data.ctaUrl && e.priceHKD != null && {
      offers: { '@type': 'Offer', url: post.data.ctaUrl, price: e.priceHKD, priceCurrency: 'HKD', availability: 'https://schema.org/InStock' },
    }),
  };
}
