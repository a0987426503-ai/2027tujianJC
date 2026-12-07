import {
  allTopics,
  clientManuals,
  combinedGuides,
  troubleshootingManuals,
} from '../lib/atlas-store.ts';
import { formatPriceCny, formatUnitCost } from '../lib/format-utils.ts';
import { scoredProviders } from '../lib/ranking-engine.ts';

export function GET() {
  const docs = [
    ...scoredProviders.map((item) => ({
      kind: '机场评测',
      title: `#${item.effectiveRank} ${item.provider.name}（${item.lineLabel}）`,
      url: `/reviews/${item.provider.slug}/`,
      summary: `${item.provider.plans_summary} · 月付 ${formatPriceCny(item.effectiveMonthlyPrice)} · 单价 ${formatUnitCost(item.effectiveUnitCostPerGb)} · 优惠码 ${item.provider.promo_code || '官网直享'}`,
      keywords: [
        item.provider.name,
        item.provider.slug,
        item.provider.promo_code,
        item.lineLabel,
        ...item.provider.protocols,
      ]
        .filter(Boolean)
        .join(' '),
    })),
    ...allTopics.map((topic) => ({
      kind: '场景专题',
      title: topic.title,
      url: `/recommend/${topic.slug}/`,
      summary: topic.summary,
      keywords: topic.target_keywords.join(' '),
    })),
    ...combinedGuides.map((entry) => ({
      kind: '选型指南',
      title: entry.doc.title,
      url: `/guides/${entry.slug}/`,
      summary: entry.doc.summary,
      keywords: entry.doc.target_keywords.join(' '),
    })),
    ...clientManuals.map((c) => ({
      kind: '客户端图鉴',
      title: c.title,
      url: `/clients/${c.slug}/`,
      summary: c.summary,
      keywords: c.target_keywords.join(' '),
    })),
    ...troubleshootingManuals.map((i) => ({
      kind: '排障手册',
      title: i.title,
      url: `/issues/${i.slug}/`,
      summary: i.summary,
      keywords: i.target_keywords.join(' '),
    })),
  ];

  return new Response(JSON.stringify(docs), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
