// Hide/unhide and duplicated programme pages, managed in /admin/manage.php#Pages.
import raw from './service-pages.json';

export const services = raw as { hidden: string[]; copies: { slug: string; base: string; title: string; hidden: boolean; data: any }[] };
export const isHidden = (key: string) => services.hidden.includes(key);
