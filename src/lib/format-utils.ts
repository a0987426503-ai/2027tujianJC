import type { DataResetType, PlanPeriod, TechnicalArticle } from '../types/atlas.ts';

export function formatPriceCny(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '以官网最新标价为准';
  }
  const clean = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.00$/, '');
  return `${clean} 元`;
}

export function formatUnitCost(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '官网实时核对';
  }
  return `${value.toFixed(2)} 元/GB`;
}

export function flattenArticleText(doc: TechnicalArticle): string {
  const buf: string[] = [doc.title, doc.summary, doc.core_takeaway];
  for (const sec of doc.sections) {
    buf.push(sec.heading, ...sec.paragraphs, ...(sec.bullets ?? []));
    if (sec.table) {
      if (sec.table.caption) buf.push(sec.table.caption);
      buf.push(...sec.table.headers, ...sec.table.rows.flat());
    }
  }
  for (const item of doc.faq ?? []) {
    buf.push(item.q, item.a);
  }
  return buf.join('\n');
}

export function countHanzi(doc: TechnicalArticle): number {
  const text = flattenArticleText(doc);
  return (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
}

export function estimateReadMinutes(hanziCount: number): number {
  return Math.max(3, Math.ceil(hanziCount / 420));
}

export function formatPeriodLabel(period: PlanPeriod): string {
  const table: Record<PlanPeriod, string> = {
    month: '月付',
    quarter: '季付',
    half_year: '半年付',
    year: '年付',
    one_time: '不限时流量包',
  };
  return table[period] ?? '标准周期';
}

export function formatResetLabel(reset: DataResetType): string {
  if (reset === 'monthly_reset') return '按月重置配额';
  if (reset === 'annual_total') return '整年共享配额';
  return '一次性不限时总额';
}
