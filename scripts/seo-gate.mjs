import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHAMPION_ID,
  FIXED_7_TO_8_IDS,
  FIXED_TOP_1_TO_3_IDS,
  SHUFFLE_4_TO_6_IDS,
  allProviders,
  allTopics,
  allTwentyFourArticles,
  clientManuals,
  combinedGuides,
  deepGuidePosts,
  siteConfig,
  troubleshootingManuals,
  walkthroughTutorials,
} from '../src/lib/atlas-store.ts';
import { countHanzi, flattenArticleText } from '../src/lib/format-utils.ts';
import {
  RESOLVED_MID_4_TO_6_IDS,
  RESOLVED_TOP_8_IDS,
  buildRankedCatalog,
  getComparePairs,
  getProvidersForTopic,
  getSixLeaderboards,
  scoredProviders,
} from '../src/lib/ranking-engine.ts';
import { getPrimaryHost, getPrimaryOrigin } from '../src/lib/site-origin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const FORBIDDEN_YEAR = ['20', '26'].join('');
const SUBDOMAIN_RE = /https?:\/\/(?:www|blog|go|m|cdn)\.[a-z0-9.-]+/gi;
const XML_NS_ALLOWED = new Set([
  'https://www.w3.org',
  'http://www.w3.org',
  'http://www.sitemaps.org',
  'https://www.sitemaps.org',
]);

const CODE_TERMS = [
  '未公开',
  '未实测',
  'unknown',
  'not_tested',
  'undefined',
  'NaN',
  'portal_rule',
  'portal_client',
  'portal_policy',
];

const LEDGER_TERMS = [
  '台账',
  '名录',
  '清单',
  '规格',
  '参数档案库',
  '全库',
  'SSOT',
];

const PLACEHOLDER_TERMS = [
  '此处' + '省略',
  '//' + ' ...',
  'TO' + 'DO',
  'TB' + 'D',
  '待' + '补充',
  '同' + '上',
  '保持' + '原样',
];

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function resolveDistTarget(hrefPath) {
  const clean = hrefPath.split('#')[0].split('?')[0];
  if (!clean || clean === '/') return path.join(DIST_DIR, 'index.html');
  const trimmed = clean.replace(/^\/+/, '');
  const asDirect = path.join(DIST_DIR, trimmed);
  const asIndex = path.join(DIST_DIR, trimmed, 'index.html');
  return fs.existsSync(asDirect) && fs.statSync(asDirect).isFile() ? asDirect : asIndex;
}

const errors = [];
function fail(msg) {
  errors.push(msg);
}

if (!fs.existsSync(DIST_DIR)) {
  fail('dist 目录不存在，请先运行 astro build。');
}

const distFiles = walkFiles(DIST_DIR);
const htmlFiles = distFiles.filter((f) => f.endsWith('.html'));
const expectedOrigin = getPrimaryOrigin().replace(/\/$/, '');
const expectedHost = getPrimaryHost();

// 1. 唯一 /sitemap.xml、robots.txt、feed.xml
const sitemapXmlFiles = distFiles
  .filter((f) => /sitemap/i.test(path.basename(f)) && f.endsWith('.xml'))
  .map((f) => path.relative(DIST_DIR, f).replace(/\\/g, '/'));

if (sitemapXmlFiles.length !== 1 || sitemapXmlFiles[0] !== 'sitemap.xml') {
  fail(`dist/ 下仅允许唯一 sitemap.xml，当前: ${sitemapXmlFiles.join(', ')}`);
}

const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');
const sitemapLocs = [];
if (!fs.existsSync(sitemapPath)) {
  fail('缺少 dist/sitemap.xml');
} else {
  const smXml = fs.readFileSync(sitemapPath, 'utf8');
  if (/<sitemapindex\b/i.test(smXml)) {
    fail('sitemap.xml 禁止包含 <sitemapindex>');
  }
  for (const m of smXml.matchAll(/<loc>(.*?)<\/loc>/gi)) {
    const loc = m[1].trim();
    sitemapLocs.push(loc);
    const u = new URL(loc);
    if (u.host !== expectedHost) {
      fail(`sitemap.xml 存在非主域名 URL: ${loc}`);
    }
  }
  const smSet = new Set(sitemapLocs);
  for (const hf of htmlFiles) {
    const rel = path.relative(DIST_DIR, hf).replace(/\\/g, '/');
    const urlPath = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
    const fullUrl = `${expectedOrigin}${urlPath}`;
    if (!smSet.has(fullUrl)) {
      fail(`页面未收录进 sitemap.xml: ${fullUrl}`);
    }
  }
  for (const art of allTwentyFourArticles) {
    if (!smSet.has(`${expectedOrigin}${art.route}`)) {
      fail(`sitemap.xml 缺少文章: ${art.route}`);
    }
  }
}

const robotsPath = path.join(DIST_DIR, 'robots.txt');
if (!fs.existsSync(robotsPath)) {
  fail('缺少 dist/robots.txt');
} else {
  const robotsTxt = fs.readFileSync(robotsPath, 'utf8');
  const expectedLine = `Sitemap: ${expectedOrigin}/sitemap.xml`;
  if (!robotsTxt.includes(expectedLine) || /sitemap-index|sitemap-0/i.test(robotsTxt)) {
    fail(`robots.txt 必须仅声明唯一 Sitemap: ${expectedLine}`);
  }
}

const feedPath = path.join(DIST_DIR, 'feed.xml');
if (!fs.existsSync(feedPath)) {
  fail('缺少 dist/feed.xml');
} else {
  const feedXml = fs.readFileSync(feedPath, 'utf8');
  if (!feedXml.includes(`${expectedOrigin}/feed.xml`)) {
    fail(`feed.xml 未使用统一主域名 ${expectedOrigin}/feed.xml`);
  }
  for (const m of feedXml.matchAll(/<link>(.*?)<\/link>/gi)) {
    const link = m[1].trim();
    if (link && !link.startsWith(`${expectedOrigin}/`)) {
      fail(`feed.xml 存在非主域名链接: ${link}`);
    }
  }
}

// 2. 年份 2027 / 日期 2027-01-01 / 零 2026 / 零子域名 / 零重定向 / 源码 AffiliateLink 独占校验
if (siteConfig.default_year !== 2027 || siteConfig.data_updated_at !== '2027-01-01') {
  fail(`site.json 年份或日期异常: ${siteConfig.default_year} / ${siteConfig.data_updated_at}`);
}

let subdomainHits = 0;
let year2026Hits = 0;
let redirectHits = 0;
let codeTermHits = 0;
let ledgerTermHits = 0;
let placeholderHits = 0;

for (const file of distFiles.filter((f) => /\.(html|xml|txt|json|js|css)$/i.test(f))) {
  const rel = path.relative(DIST_DIR, file);
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes(FORBIDDEN_YEAR)) {
    year2026Hits += 1;
    fail(`输出文件含禁止年份 ${FORBIDDEN_YEAR}: ${rel}`);
  }
  for (const hit of content.matchAll(SUBDOMAIN_RE)) {
    const orig = new URL(hit[0]).origin.toLowerCase();
    if (!XML_NS_ALLOWED.has(orig)) {
      subdomainHits += 1;
      fail(`输出文件含禁止子域名 URL (${hit[0]}): ${rel}`);
    }
  }
}

if (fs.existsSync(path.join(DIST_DIR, 'go')) || fs.existsSync(path.join(SRC_DIR, 'pages/go'))) {
  redirectHits += 1;
  fail('禁止存在 /go/ 跳转路由');
}
if (fs.existsSync(path.join(DIST_DIR, '_redirects')) || fs.existsSync(path.join(ROOT_DIR, 'public/_redirects'))) {
  redirectHits += 1;
  fail('禁止存在 _redirects 文件');
}

for (const cfgName of ['astro.config.mjs', 'wrangler.jsonc', 'package.json', 'tsconfig.json']) {
  const cfgPath = path.join(ROOT_DIR, cfgName);
  if (!fs.existsSync(cfgPath)) continue;
  const cfgTxt = fs.readFileSync(cfgPath, 'utf8');
  if (cfgTxt.includes(FORBIDDEN_YEAR)) {
    year2026Hits += 1;
    fail(`根配置含禁止年份 ${FORBIDDEN_YEAR}: ${cfgName}`);
  }
  for (const ph of PLACEHOLDER_TERMS) {
    if (cfgTxt.includes(ph)) {
      placeholderHits += 1;
      fail(`根配置含占位符「${ph}」: ${cfgName}`);
    }
  }
}

for (const sf of walkFiles(SRC_DIR)) {
  if (!/\.(astro|ts|js|mjs|css|json)$/i.test(sf)) continue;
  const rel = path.relative(ROOT_DIR, sf);
  const code = fs.readFileSync(sf, 'utf8');
  if (code.includes(FORBIDDEN_YEAR)) {
    year2026Hits += 1;
    fail(`源码包含禁止年份 ${FORBIDDEN_YEAR}: ${rel}`);
  }
  if (/Response\.redirect\(/i.test(code)) {
    redirectHits += 1;
    fail(`源码存在 Response.redirect 调用: ${rel}`);
  }
  for (const ph of PLACEHOLDER_TERMS) {
    if (code.includes(ph)) {
      placeholderHits += 1;
      fail(`源码含占位符「${ph}」: ${rel}`);
    }
  }
  if (sf.endsWith('.astro') && !sf.endsWith('AffiliateLink.astro')) {
    if (/<a\b[^>]*href\s*=\s*["']https?:\/\//i.test(code) || /<a\b[^>]*affiliate_url/i.test(code)) {
      fail(`Astro 页面绕过 AffiliateLink.astro 输出外链: ${rel}`);
    }
  }
}

// 3. HTML 全量检查 & 抽取真实渲染推广 <a> HTML 样本
const rawAffiliateUrls = new Set(allProviders.map((p) => p.affiliate_url));
let affiliateTagCount = 0;
let checkedInternalLinks = 0;
let deadLinkCount = 0;
const pageHeadings = [];
const sampledAffiliateAnchors = new Map();

for (const hf of htmlFiles) {
  const rel = path.relative(DIST_DIR, hf).replace(/\\/g, '/');
  const html = fs.readFileSync(hf, 'utf8');
  const route = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;

  const titleHit = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const h1Hit = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const clean = (s) => (s ? s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '');
  const titleClean = clean(titleHit?.[1]);
  const h1Clean = clean(h1Hit?.[1]);
  if (!titleClean) fail(`页面缺少 <title>: ${rel}`);
  if (!h1Clean) fail(`页面缺少 <h1>: ${rel}`);
  pageHeadings.push({
    route,
    title: titleClean,
    h1: h1Clean,
  });

  if (!html.includes('首页')) {
    fail(`页面主导航未直接露出“首页”: ${rel}`);
  }
  if (!html.includes('机场排行')) {
    fail(`页面主导航未直接露出“机场排行”: ${rel}`);
  }
  if (!html.includes('whitespace-nowrap')) {
    fail(`页面缺少 whitespace-nowrap 类名: ${rel}`);
  }
  if (!html.includes(`rel="canonical" href="${expectedOrigin}/`)) {
    fail(`页面 canonical 未统一为主域名: ${rel}`);
  }
  if (!html.includes(`property="og:url" content="${expectedOrigin}/`)) {
    fail(`页面 og:url 未统一为主域名: ${rel}`);
  }
  if (/http-equiv="refresh"/i.test(html) || /href="\/go\//i.test(html)) {
    redirectHits += 1;
    fail(`页面含禁止跳转标签: ${rel}`);
  }

  const htmlNoScripts = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  for (const hm of htmlNoScripts.matchAll(/\bhref="(\/[^"]*)"/gi)) {
    const targetHref = hm[1];
    if (targetHref.startsWith('/search/?q=')) continue;
    checkedInternalLinks += 1;
    const resolved = resolveDistTarget(targetHref);
    if (!fs.existsSync(resolved)) {
      deadLinkCount += 1;
      fail(`死链 ${targetHref} 位于 ${rel}`);
    }
  }

  for (const extMatch of htmlNoScripts.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>/gi)) {
    const extUrl = extMatch[1].replaceAll('&amp;', '&');
    if (!extUrl.startsWith(expectedOrigin) && !rawAffiliateUrls.has(extUrl)) {
      fail(`发现未列入合作白名单的外部链接 (${extUrl}): ${rel}`);
    }
  }

  for (const term of CODE_TERMS) {
    if (htmlNoScripts.includes(term)) {
      codeTermHits += 1;
      fail(`页面含代码词「${term}」: ${rel}`);
    }
  }
  if (/\bnull\b/i.test(htmlNoScripts)) {
    codeTermHits += 1;
    fail(`页面含代码词 null: ${rel}`);
  }
  for (const term of LEDGER_TERMS) {
    if (htmlNoScripts.includes(term)) {
      ledgerTermHits += 1;
      fail(`页面含生硬台账词「${term}」: ${rel}`);
    }
  }
  for (const ph of PLACEHOLDER_TERMS) {
    if (htmlNoScripts.includes(ph)) {
      placeholderHits += 1;
      fail(`页面含占位符「${ph}」: ${rel}`);
    }
  }

  for (const m of html.matchAll(/<a\b[^>]*data-affiliate-direct="true"[^>]*>[\s\S]*?<\/a>/gi)) {
    affiliateTagCount += 1;
    const fullAnchor = m[0];
    const openTagEnd = fullAnchor.indexOf('>') + 1;
    const tag = fullAnchor.slice(0, openTagEnd);
    const hrefHit = /href="([^"]+)"/i.exec(tag);
    if (!hrefHit) {
      fail(`推广链接缺少 href: ${rel}`);
      continue;
    }
    const decoded = hrefHit[1].replaceAll('&amp;', '&');
    if (!rawAffiliateUrls.has(decoded)) {
      fail(`推广链接未保留原始 affiliate_url (${decoded}): ${rel}`);
    }
    if (!/target="_blank"/i.test(tag) || !/rel="nofollow sponsored noopener noreferrer"/i.test(tag)) {
      fail(`推广链接缺少安全 target/rel 属性: ${rel}`);
    }
    if (!sampledAffiliateAnchors.has(decoded)) {
      sampledAffiliateAnchors.set(decoded, {
        route,
        html: fullAnchor.replace(/\s+/g, ' ').trim(),
      });
    }
  }
}

if (affiliateTagCount === 0) {
  fail('未检测到任何 data-affiliate-direct="true" 直连标签');
}

// 4. 严格排名核验：1~3固定、4~6确定性随机、7~8固定、光年梯归入9+确定性重排、全局无重复
const replay = buildRankedCatalog(siteConfig.shuffle_seed);
if (JSON.stringify(replay.map((x) => x.provider.id)) !== JSON.stringify(scoredProviders.map((x) => x.provider.id))) {
  fail('shuffle_seed 确定性排序不可复现');
}

const allActualIds = scoredProviders.map((p) => p.provider.id);
if (new Set(allActualIds).size !== allActualIds.length || allActualIds.length !== allProviders.length) {
  fail('服务商排序存在重复或遗漏');
}
if (JSON.stringify(allActualIds.slice(0, 3)) !== JSON.stringify([...FIXED_TOP_1_TO_3_IDS])) {
  fail(`第 1~3 名固定顺位错误: ${allActualIds.slice(0, 3).join(', ')}`);
}
const actualMid4To6 = allActualIds.slice(3, 6);
if (
  JSON.stringify(actualMid4To6) !== JSON.stringify(RESOLVED_MID_4_TO_6_IDS) ||
  JSON.stringify([...actualMid4To6].sort()) !== JSON.stringify([...SHUFFLE_4_TO_6_IDS].sort())
) {
  fail(`第 4~6 名确定性随机校验失败: ${actualMid4To6.join(', ')}`);
}
if (JSON.stringify(allActualIds.slice(6, 8)) !== JSON.stringify([...FIXED_7_TO_8_IDS])) {
  fail(`第 7~8 名固定顺位错误: ${allActualIds.slice(6, 8).join(', ')}`);
}
if (JSON.stringify(allActualIds.slice(0, 8)) !== JSON.stringify(RESOLVED_TOP_8_IDS)) {
  fail('前 8 名与解析序列不一致');
}

const gntItem = scoredProviders.find((p) => p.provider.id === 'guangnianti');
if (!gntItem || gntItem.effectiveRank < 9) {
  fail(`光年梯必须位于第 9 名及以后（当前 #${gntItem?.effectiveRank}）`);
}

const sixBoards = getSixLeaderboards();
const boardFingerprints = new Set();
for (const b of sixBoards) {
  if (b.items[0]?.provider.id !== CHAMPION_ID) {
    fail(`维度榜单 [${b.key}] 首名未锁定环球梯`);
  }
  const ids = b.items.map((x) => x.provider.id);
  if (new Set(ids).size !== ids.length) {
    fail(`维度榜单 [${b.key}] 出现重复项`);
  }
  const fp = ids.join(',');
  if (boardFingerprints.has(fp)) {
    fail(`维度榜单 [${b.key}] 与同页其他榜单列完全重复`);
  }
  boardFingerprints.add(fp);
}

for (const t of allTopics) {
  const list = getProvidersForTopic(t.slug);
  if (list[0]?.provider.id !== CHAMPION_ID) {
    fail(`专题 [${t.slug}] 首名未锁定环球梯`);
  }
  const ids = list.map((x) => x.provider.id);
  if (new Set(ids).size !== ids.length) {
    fail(`专题 [${t.slug}] 存在重复项`);
  }
}

const pairs = getComparePairs();
if (pairs.length === 0 || pairs[0].left.provider.id !== CHAMPION_ID) {
  fail('对比页首组未包含环球梯作为 #1');
}

// 5. 24 篇纯干货文章核验
if (allTwentyFourArticles.length !== 24) {
  fail(`全站纯干货文章应为 24 篇，当前为 ${allTwentyFourArticles.length} 篇`);
}

const brandNames = allProviders.map((p) => p.name);
const promoCodes = allProviders.map((p) => p.promo_code.trim()).filter((c) => c.length >= 2);
const priceRe = /\d+(?:\.\d+)?\s*(?:元|块)|[¥￥]\s*\d+/;
const trafficRe = /\d+(?:\.\d+)?\s*(?:GB|TB|MB)\b/i;

let totalHanzi = 0;
let artBrandLeaks = 0;
let artPromoLeaks = 0;
let artPriceLeaks = 0;
let artTrafficLeaks = 0;
let artLedgerLeaks = 0;
let artPlaceholderLeaks = 0;
const articleAuditRows = [];

for (const art of allTwentyFourArticles) {
  const hanzi = countHanzi(art.doc);
  totalHanzi += hanzi;
  if (hanzi < 1000) {
    fail(`文章 ${art.route} 纯汉字仅 ${hanzi} 字（要求 >= 1000）`);
  }
  if (art.doc.updated_at !== '2027-01-01') {
    fail(`文章 ${art.route} 更新日期不为 2027-01-01`);
  }
  const body = flattenArticleText(art.doc);
  for (const bn of brandNames) {
    if (body.includes(bn)) {
      artBrandLeaks += 1;
      fail(`文章 ${art.route} 不得出现品牌名: ${bn}`);
    }
  }
  for (const pc of promoCodes) {
    if (body.includes(pc)) {
      artPromoLeaks += 1;
      fail(`文章 ${art.route} 不得出现优惠码: ${pc}`);
    }
  }
  if (priceRe.test(body)) {
    artPriceLeaks += 1;
    fail(`文章 ${art.route} 不得出现价格数值`);
  }
  if (trafficRe.test(body)) {
    artTrafficLeaks += 1;
    fail(`文章 ${art.route} 不得出现流量档位数值`);
  }
  for (const lt of LEDGER_TERMS) {
    if (body.includes(lt)) {
      artLedgerLeaks += 1;
      fail(`文章 ${art.route} 含生硬台账词: ${lt}`);
    }
  }
  for (const ph of PLACEHOLDER_TERMS) {
    if (body.includes(ph)) {
      artPlaceholderLeaks += 1;
      fail(`文章 ${art.route} 含占位符: ${ph}`);
    }
  }
  const renderedMeta = pageHeadings.find((p) => p.route === art.route);
  articleAuditRows.push({
    slug: art.doc.slug,
    route: art.route,
    group: art.group,
    hanzi,
    titleTag: renderedMeta?.title ?? '',
    h1Tag: renderedMeta?.h1 ?? '',
  });
}

if (errors.length > 0) {
  console.error(`\n[seo-gate] 质检未通过（共 ${errors.length} 项错误）:`);
  for (const e of errors.slice(0, 30)) console.error(`  - ${e}`);
  process.exit(1);
}

console.log('\n[seo-gate] === 全站排序、直连推广与质量门禁全部通过 ===');
console.log(`  - 页面与地图: ${htmlFiles.length} 个静态 HTML 页面 | 唯一 /sitemap.xml (${sitemapLocs.length} 条 URL) | 内链核验 ${checkedInternalLinks} 条 (死链=${deadLinkCount})`);
console.log(`  - 排查计数: 代码词=${codeTermHits} | 台账词=${ledgerTermHits} | 占位符=${placeholderHits} | 2026=${year2026Hits} | 子域名=${subdomainHits} | 跳转重定向=${redirectHits}`);
console.log(`  - 推广直连: ${affiliateTagCount} 处 <a> 100% 经由 AffiliateLink.astro 输出（保留原始 URL 与 rel="nofollow sponsored noopener noreferrer"）`);
console.log(`  - 24 篇纯干货: 指南 ${combinedGuides.length} + 客户端 ${clientManuals.length} + 排障 ${troubleshootingManuals.length} = ${allTwentyFourArticles.length} 篇（累计 ${totalHanzi} 纯汉字，零泄露）`);

console.log('\n[1. 环球梯在各榜单与专题的实际名次核对]');
console.log(`  - 全局总榜 / 首页总表: #${scoredProviders.findIndex((p) => p.provider.id === CHAMPION_ID) + 1} (${scoredProviders[0].provider.name})`);
for (const b of sixBoards) {
  const pos = b.items.findIndex((x) => x.provider.id === CHAMPION_ID) + 1;
  console.log(`  - 六维榜 [${b.label}]: #${pos} (${b.items[0].provider.name})`);
}
for (const t of allTopics) {
  const list = getProvidersForTopic(t.slug);
  const pos = list.findIndex((x) => x.provider.id === CHAMPION_ID) + 1;
  console.log(`  - 专题页 [${t.slug}]: #${pos} (${list[0].provider.name})`);
}
console.log(`  - 对比页首组 [${pairs[0].pairSlug}]: #1 左侧主位 = ${pairs[0].left.provider.name}`);

console.log(`\n[2. 固定名次 + 确定性随机排序核对 (shuffle_seed=${siteConfig.shuffle_seed})]`);
console.log(`  - 第 1～3 名（固定）: ${scoredProviders.slice(0, 3).map((x) => `#${x.effectiveRank} ${x.provider.name}(${x.provider.id})`).join(' -> ')}`);
console.log(`  - 第 4～6 名（确定性随机）: ${scoredProviders.slice(3, 6).map((x) => `#${x.effectiveRank} ${x.provider.name}(${x.provider.id})`).join(' -> ')}`);
console.log(`  - 第 7～8 名（固定）: ${scoredProviders.slice(6, 8).map((x) => `#${x.effectiveRank} ${x.provider.name}(${x.provider.id})`).join(' -> ')}`);
console.log(`  - 光年梯所在名次: #${gntItem.effectiveRank} (${gntItem.provider.name})`);
console.log(`  - 第 9 名起完整排序预览: ${scoredProviders.slice(8).map((x) => `#${x.effectiveRank} ${x.provider.name}`).join(' -> ')}`);

console.log('\n[3. 各榜单/专题/对比/详情页高权重抬头对照]');
const inspectRoutes = [
  '/',
  '/ranking/',
  '/providers/',
  '/tier-list/',
  '/database/',
  '/compare/',
  '/compare/huanqiuti-vs-dalaoyun/',
  '/recommend/',
  '/recommend/iepl/',
  '/recommend/budget/',
  '/reviews/huanqiuti/',
  '/reviews/dalaoyun/',
  '/reviews/liulianyuan/',
  '/reviews/jilian/',
  '/reviews/guangnianti/',
];
for (const r of inspectRoutes) {
  const found = pageHeadings.find((p) => p.route === r);
  if (found) {
    console.log(`  ${found.route}`);
    console.log(`    <title>: ${found.title}`);
    console.log(`    <h1>:    ${found.h1}`);
  }
}

console.log('\n[4. 构建产物 dist/ 真实渲染推广 <a> 标签完整 HTML 抽样（6 条）]');
const targetSampleIds = ['huanqiuti', 'dalaoyun', 'yunjixiexian', 'liulianyuan', 'jilian', 'guangnianti'];
let sampleIdx = 1;
for (const bid of targetSampleIds) {
  const b = allProviders.find((x) => x.id === bid);
  if (!b) continue;
  const rec = sampledAffiliateAnchors.get(b.affiliate_url);
  if (rec) {
    console.log(`  ${sampleIdx}. [${b.name} @ ${rec.route}]`);
    console.log(`     ${rec.html}`);
    sampleIdx += 1;
  }
}

console.log('\n[5. 前 12 篇核心纯干货文章逐篇核查（/clients/ 6 篇 + /guides/ 核心 6 篇）]');
const firstTwelveSlugs = new Set([
  ...clientManuals.map((c) => `/clients/${c.slug}/`),
  ...deepGuidePosts.map((p) => `/guides/${p.slug}/`),
]);
const firstTwelve = articleAuditRows.filter((r) => firstTwelveSlugs.has(r.route));
firstTwelve.forEach((row, idx) => {
  console.log(`  ${String(idx + 1).padStart(2, '0')}. slug=${row.slug} | route=${row.route} | 纯汉字=${row.hanzi}`);
  console.log(`      <title>: ${row.titleTag}`);
  console.log(`      <h1>:    ${row.h1Tag}`);
});

console.log('\n[6. 剩余 12 篇高权重纯干货文章逐篇核查（/issues/ 6 篇 + 进阶场景/协议/分流实战 6 篇）]');
const secondTwelve = articleAuditRows.filter((r) => !firstTwelveSlugs.has(r.route));
secondTwelve.forEach((row, idx) => {
  console.log(`  ${String(idx + 1).padStart(2, '0')}. slug=${row.slug} | route=${row.route} | 纯汉字=${row.hanzi}`);
  console.log(`      <title>: ${row.titleTag}`);
  console.log(`      <h1>:    ${row.h1Tag}`);
});

console.log(
  `\n  - 全站 24 篇合规检索: 品牌名=${artBrandLeaks}, 价格=${artPriceLeaks}, 流量档=${artTrafficLeaks}, 优惠码=${artPromoLeaks}, 台账词=${artLedgerLeaks}, 占位符=${artPlaceholderLeaks}`,
);
console.log(
  `  - 全站 24 篇分布: /clients/=${clientManuals.length} 篇 + /guides/(深度=${deepGuidePosts.length} 篇 + 实战=${walkthroughTutorials.length} 篇) + /issues/=${troubleshootingManuals.length} 篇`,
);

console.log(`\n[7. dist/sitemap.xml 全部 ${sitemapLocs.length} 条 URL 完整列表 (sitemap 文件数=${sitemapXmlFiles.length}: ${sitemapXmlFiles[0]})]`);
sitemapLocs.forEach((loc, idx) => {
  console.log(`  ${String(idx + 1).padStart(2, '0')}. ${loc}`);
});
