# Security + performance update

1. Back up the live /public_html/.htaccess in cPanel File Manager first.
2. Unzip this over the project root (replace when asked).
3. Upgrade packages (fixes the audit findings in Astro 5.x):
   npm install astro@latest @astrojs/sitemap@latest
   npm run build && npm audit --omit=dev
4. git add -A && git commit -m "Security and performance hardening" && git push
5. Check: https://securityheaders.com/?q=plus.onesparklabo.org and browser console for CSP errors.
