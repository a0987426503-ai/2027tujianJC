import {
  allProviders,
  allTopics,
  clientManuals,
  combinedGuides,
  siteConfig,
  troubleshootingManuals,
} from './atlas-store.ts';
import { getComparePairs } from './ranking-engine.ts';
import { getPrimaryOrigin } from './site-origin.ts';

export interface SitemapItem {
  path: string;
  priority: string;
  changefreq: string;
}

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildRootUrl(pathWithSlash: string): string {
  const origin = getPrimaryOrigin().replace(/\/$/, '');
  const clean = pathWithSlash.startsWith('/') ? pathWithSlash : `/${pathWithSlash}`;
  return `${origin}${clean}`;
}

export function collectFlatSitemapEntries(): SitemapItem[] {
  const staticPages: SitemapItem[] = [
    { path: '/', priority: '1.0', changefreq: 'daily' },
    { path: '/ranking/', priority: '0.9', changefreq: 'weekly' },
    { path: '/providers/', priority: '0.9', changefreq: 'weekly' },
    { path: '/compare/', priority: '0.8', changefreq: 'weekly' },
    { path: '/recommend/', priority: '0.8', changefreq: 'weekly' },
    { path: '/tier-list/', priority: '0.8', changefreq: 'weekly' },
    { path: '/database/', priority: '0.7', changefreq: 'weekly' },
    { path: '/guides/', priority: '0.8', changefreq: 'weekly' },
    { path: '/clients/', priority: '0.8', changefreq: 'monthly' },
    { path: '/issues/', priority: '0.8', changefreq: 'monthly' },
    { path: '/methodology/', priority: '0.6', changefreq: 'monthly' },
    { path: '/about/', priority: '0.5', changefreq: 'monthly' },
    { path: '/changelog/', priority: '0.5', changefreq: 'weekly' },
    { path: '/disclaimer/', priority: '0.4', changefreq: 'monthly' },
    { path: '/search/', priority: '0.4', changefreq: 'monthly' },
  ];

  const dynamicPages: SitemapItem[] = [
    ...allProviders.map((p) => ({
      path: `/reviews/${p.slug}/`,
      priority: p.featured ? '0.8' : '0.7',
      changefreq: 'weekly',
    })),
    ...getComparePairs().map((pair) => ({
      path: `/compare/${pair.pairSlug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...allTopics.map((t) => ({
      path: `/recommend/${t.slug}/`,
      priority: '0.7',
      changefreq: 'weekly',
    })),
    ...combinedGuides.map((g) => ({
      path: `/guides/${g.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...clientManuals.map((c) => ({
      path: `/clients/${c.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
    ...troubleshootingManuals.map((i) => ({
      path: `/issues/${i.slug}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
  ];

  return [...staticPages, ...dynamicPages];
}

export function buildSingleSitemapResponse(): Response {
  const entries = collectFlatSitemapEntries();
  const lastmod = siteConfig.data_updated_at;
  const rows = entries
    .map(
      (item) => [
        '  <url>',
        `    <loc>${escapeXml(buildRootUrl(item.path))}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${item.changefreq}</changefreq>`,
        `    <priority>${item.priority}</priority>`,
        '  </url>',
      ].join('\n'),
    )
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    rows,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

export function buildRssFeedResponse(): Response {
  const origin = getPrimaryOrigin();
  const pubIso = `${siteConfig.data_updated_at}T08:00:00+08:00`;
  const items = [
    ...combinedGuides.map((entry) => ({
      title: entry.doc.title,
      link: buildRootUrl(`/guides/${entry.slug}/`),
      description: entry.doc.summary,
      pubDate: pubIso,
    })),
    ...clientManuals.map((c) => ({
      title: c.title,
      link: buildRootUrl(`/clients/${c.slug}/`),
      description: c.summary,
      pubDate: pubIso,
    })),
    ...troubleshootingManuals.map((i) => ({
      title: i.title,
      link: buildRootUrl(`/issues/${i.slug}/`),
      description: i.summary,
      pubDate: pubIso,
    })),
  ];

  const itemsXml = items
    .map((item) =>
      [
        '    <item>',
        `      <title>${escapeXml(item.title)}</title>`,
        `      <link>${escapeXml(item.link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(item.link)}</guid>`,
        `      <description>${escapeXml(item.description)}</description>`,
        `      <pubDate>${new Date(item.pubDate).toUTCString()}</pubDate>`,
        '    </item>',
      ].join('\n'),
    )
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(siteConfig.site_name)}</title>`,
    `    <link>${escapeXml(origin)}/</link>`,
    `    <description>${escapeXml(siteConfig.site_tagline)}</description>`,
    '    <language>zh-cn</language>',
    `    <atom:link href="${escapeXml(buildRootUrl('/feed.xml'))}" rel="self" type="application/rss+xml" />`,
    itemsXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
