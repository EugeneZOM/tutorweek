import type { Plugin } from 'vite'

/** Pages listed in sitemap.xml, with their priority. */
const PAGES = [
  ['/', '1.0'],
  ['/install', '0.8'],
  ['/privacy', '0.3'],
]

/**
 * Narrows the Content-Security-Policy from firebase.json (`frame-src https:`) to the one page the app may embed:
 * the Firebase sign-in helper. Its domain differs between installations, so it is known only at build time.
 */
export function framePolicyPlugin(authDomain = ''): Plugin {
  const content = `frame-src ${authDomain ? `https://${authDomain}` : "'none'"}`
  return {
    name: 'frame-policy',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' },
    ],
  }
}

/**
 * Puts the site's public address (VITE_SITE_URL) into index.html and generates robots.txt and sitemap.xml.
 * Without it the links stay relative and there is no sitemap.
 */
export function sitePlugin(siteUrl = ''): Plugin {
  const url = siteUrl.replace(/\/+$/, '')
  return {
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', url),
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /', ...(url ? ['', `Sitemap: ${url}/sitemap.xml`] : []), ''].join('\n')
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots })
      if (!url) return
      const entries = PAGES.map(
        ([path, priority]) =>
          `  <url>\n    <loc>${url}${path}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>${priority}</priority>\n  </url>\n`,
      ).join('')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}</urlset>\n`,
      })
    },
  }
}
