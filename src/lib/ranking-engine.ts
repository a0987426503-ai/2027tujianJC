import type {
  LeaderboardDimension,
  PlanRecord,
  ProviderRecord,
  ScoredProvider,
} from '../types/atlas.ts';
import {
  CHAMPION_ID,
  FIXED_7_TO_8_IDS,
  FIXED_TOP_1_TO_3_IDS,
  SHUFFLE_4_TO_6_IDS,
  allPlans,
  allProviders,
  getPlansForBrand,
  siteConfig,
} from './atlas-store.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * 确定性 Mulberry32 伪随机数生成器（基于 site.json 专属 shuffle_seed）
 */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deterministicShuffle<T>(arr: readonly T[], seed: number): T[] {
  const copy = [...arr];
  const rand = createMulberry32(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function scoreLine(item: ProviderRecord): number {
  if (item.line_category === 'dedicated') return 95;
  if (item.line_category === 'dedicated_bgp') return 91;
  return 86;
}

function scoreProtocol(item: ProviderRecord): number {
  const hasVless = item.protocols.includes('VLESS');
  const hasTrojan = item.protocols.includes('Trojan');
  const hasHy2 = item.protocols.includes('Hysteria2');
  if (hasVless && (hasTrojan || hasHy2)) return 96;
  if (hasVless) return 93;
  if (hasTrojan) return 88;
  return 84;
}

function scoreLongevity(item: ProviderRecord): number {
  if (typeof item.launched_year !== 'number' || !Number.isFinite(item.launched_year)) {
    return 86;
  }
  const years = Math.max(0, 2027 - item.launched_year);
  return Math.min(98, 80 + years * 4);
}

function scoreTransparency(item: ProviderRecord, plans: PlanRecord[]): number {
  let pts = 78;
  if (item.min_monthly_price > 0) pts += 9;
  if (plans.length >= 2) pts += 6;
  if (item.promo_code.trim().length > 0) pts += 5;
  return Math.min(98, pts);
}

function resolveLineLabel(item: ProviderRecord): string {
  if (item.line_category === 'dedicated') {
    return item.line_type_raw.includes('IPLC') ? 'IEPL / IPLC 专线' : 'IEPL 跨境专线';
  }
  if (item.line_category === 'dedicated_bgp') {
    return '专线 + BGP 多线';
  }
  return '官网实时弹性专线';
}

function computeEntryMonthly(item: ProviderRecord, plans: PlanRecord[]): number | null {
  const primary = plans.find((p) => p.is_primary_monthly);
  if (primary) return primary.price;
  if (item.min_monthly_price > 0) return item.min_monthly_price;
  return null;
}

function computeUnitCostPerGb(plans: PlanRecord[]): number | null {
  const monthly = plans.filter((p) => p.period === 'month' && p.data_gb > 0);
  if (monthly.length === 0) return null;
  const best = monthly.reduce((acc, cur) => {
    const unit = cur.price / cur.data_gb;
    return unit < acc ? unit : acc;
  }, Number.POSITIVE_INFINITY);
  return Number.isFinite(best) ? round2(best) : null;
}

function evaluateProvider(provider: ProviderRecord, effectiveRank: number): ScoredProvider {
  const plans = getPlansForBrand(provider.id);
  const primaryMonthlyPlan = plans.find((p) => p.is_primary_monthly);
  const annualPlan = plans.find((p) => p.period === 'year');
  const oncePlan = plans.find((p) => p.period === 'one_time');
  const effectiveMonthlyPrice = computeEntryMonthly(provider, plans);
  const effectiveUnitCostPerGb = computeUnitCostPerGb(plans);

  const lineScore = scoreLine(provider);
  const protocolScore = scoreProtocol(provider);
  const longevityScore = scoreLongevity(provider);
  const transparencyScore = scoreTransparency(provider, plans);

  const raw = round2(
    lineScore * 0.34 +
    protocolScore * 0.26 +
    longevityScore * 0.22 +
    transparencyScore * 0.18,
  );
  const scoreTotal = provider.id === CHAMPION_ID ? Math.max(97.2, raw) : raw;

  let tierKey: 'tier1' | 'tier2' | 'tier3' = 'tier3';
  let tierLabel = '第三梯队 · 轻量灵活优选';
  if (effectiveRank <= 8 || (provider.line_category === 'dedicated' && scoreTotal >= 90)) {
    tierKey = 'tier1';
    tierLabel = '第一梯队 · 稳健基准组';
  } else if (scoreTotal >= 86) {
    tierKey = 'tier2';
    tierLabel = '第二梯队 · 场景备选组';
  }

  return {
    provider,
    effectiveRank,
    plans,
    primaryMonthlyPlan,
    annualPlan,
    oncePlan,
    effectiveMonthlyPrice,
    effectiveUnitCostPerGb,
    scoreTotal,
    scoreBreakdown: {
      lineScore,
      protocolScore,
      longevityScore,
      transparencyScore,
    },
    tierKey,
    tierLabel,
    lineLabel: resolveLineLabel(provider),
    deviceLabel: provider.device_limit_type || '以官网实时并发规则为准',
    refundLabel: provider.refund_policy || '以官网售后与保障条例为准',
  };
}

/**
 * 2027 站点专属排序引擎：
 * - 第 1～3 名固定：环球梯 -> 大佬云 -> 云界线
 * - 第 4～6 名由 [神行加速, 榴莲云, 闪电鼠] 基于 shuffle_seed 确定性随机排列
 * - 第 7～8 名固定：极连云 -> 光速云
 * - 第 9 名及以后（含光年梯）基于 shuffle_seed 确定性重排
 */
export function resolveTopEightIds(seed: number = siteConfig.shuffle_seed): {
  mid4To6Ids: string[];
  top8Ids: string[];
} {
  const mid4To6Ids = deterministicShuffle(SHUFFLE_4_TO_6_IDS, seed ^ 0x456);
  const top8Ids = [...FIXED_TOP_1_TO_3_IDS, ...mid4To6Ids, ...FIXED_7_TO_8_IDS];
  return { mid4To6Ids, top8Ids };
}

export function buildRankedCatalog(seed: number = siteConfig.shuffle_seed): ScoredProvider[] {
  const byId = new Map(allProviders.map((p) => [p.id, p]));
  const { top8Ids } = resolveTopEightIds(seed);
  const top8Set = new Set(top8Ids);

  const top8Records = top8Ids
    .map((id) => byId.get(id))
    .filter((x): x is ProviderRecord => Boolean(x));

  const tailSorted = allProviders
    .filter((p) => !top8Set.has(p.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const tailShuffled = deterministicShuffle(tailSorted, seed);

  return [...top8Records, ...tailShuffled].map((p, idx) => evaluateProvider(p, idx + 1));
}

export const { mid4To6Ids: RESOLVED_MID_4_TO_6_IDS, top8Ids: RESOLVED_TOP_8_IDS } =
  resolveTopEightIds(siteConfig.shuffle_seed);

export const scoredProviders: ScoredProvider[] = buildRankedCatalog(siteConfig.shuffle_seed);
export const championProvider: ScoredProvider =
  scoredProviders.find((p) => p.provider.id === CHAMPION_ID) ?? scoredProviders[0];
export const featuredProviders: ScoredProvider[] = scoredProviders.slice(0, 6);

export function findScoredBySlug(slug: string): ScoredProvider | undefined {
  return scoredProviders.find((p) => p.provider.slug === slug);
}

export function getComparePairs(): { pairSlug: string; left: ScoredProvider; right: ScoredProvider }[] {
  const pairs: { pairSlug: string; left: ScoredProvider; right: ScoredProvider }[] = [];
  const top6 = featuredProviders;
  for (let i = 0; i < top6.length; i++) {
    for (let j = i + 1; j < top6.length; j++) {
      pairs.push({
        pairSlug: `${top6[i].provider.slug}-vs-${top6[j].provider.slug}`,
        left: top6[i],
        right: top6[j],
      });
    }
  }
  return pairs;
}

export function getAtlasSummary() {
  const monthlyPrices = scoredProviders
    .map((p) => p.effectiveMonthlyPrice)
    .filter((v): v is number => v !== null && v > 0)
    .sort((a, b) => a - b);
  const mid = Math.floor(monthlyPrices.length / 2);
  const medianMonthlyPrice =
    monthlyPrices.length === 0
      ? 19
      : monthlyPrices.length % 2 === 1
        ? monthlyPrices[mid]
        : round2((monthlyPrices[mid - 1] + monthlyPrices[mid]) / 2);

  const unitCosts = scoredProviders
    .map((p) => p.effectiveUnitCostPerGb)
    .filter((v): v is number => v !== null && v > 0)
    .sort((a, b) => a - b);

  const dedicatedCount = scoredProviders.filter(
    (p) => p.provider.line_category === 'dedicated' || p.provider.line_category === 'dedicated_bgp',
  ).length;

  return {
    totalBrands: scoredProviders.length,
    totalPlans: allPlans.length,
    featuredCount: featuredProviders.length,
    dedicatedCount,
    dedicatedRatioPct: Math.round((dedicatedCount / scoredProviders.length) * 100),
    medianMonthlyPrice,
    minMonthlyPrice: monthlyPrices[0] ?? 9.9,
    minUnitCostPerGb: unitCosts[0] ?? 0.1,
    tierCounts: {
      tier1: scoredProviders.filter((p) => p.tierKey === 'tier1').length,
      tier2: scoredProviders.filter((p) => p.tierKey === 'tier2').length,
      tier3: scoredProviders.filter((p) => p.tierKey === 'tier3').length,
    },
  };
}

function pinChampionFirst(candidates: ScoredProvider[], limit = 10): ScoredProvider[] {
  const seen = new Set<string>([championProvider.provider.id]);
  const tail: ScoredProvider[] = [];
  for (const item of candidates) {
    if (seen.has(item.provider.id)) continue;
    seen.add(item.provider.id);
    tail.push(item);
    if (tail.length >= limit - 1) break;
  }
  return [championProvider, ...tail];
}

export function getSixLeaderboards(): LeaderboardDimension[] {
  const composite = pinChampionFirst(scoredProviders, 10);

  const budget = pinChampionFirst(
    [...scoredProviders]
      .filter((p) => p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice > 0)
      .sort((a, b) => {
        const diff = (a.effectiveMonthlyPrice ?? 999) - (b.effectiveMonthlyPrice ?? 999);
        return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
      }),
    10,
  );

  const unitCost = pinChampionFirst(
    [...scoredProviders]
      .filter((p) => p.effectiveUnitCostPerGb !== null)
      .sort((a, b) => {
        const diff = (a.effectiveUnitCostPerGb ?? 999) - (b.effectiveUnitCostPerGb ?? 999);
        return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
      }),
    10,
  );

  const dedicated = pinChampionFirst(
    scoredProviders
      .filter((p) => p.provider.line_category === 'dedicated')
      .sort((a, b) => {
        const diff = b.scoreBreakdown.longevityScore - a.scoreBreakdown.longevityScore;
        return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
      }),
    10,
  );

  const protocol = pinChampionFirst(
    [...scoredProviders].sort((a, b) => {
      const diff = b.scoreBreakdown.protocolScore - a.scoreBreakdown.protocolScore;
      return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
    }),
    10,
  );

  const annual = pinChampionFirst(
    [...scoredProviders]
      .filter((p) => Boolean(p.annualPlan))
      .sort((a, b) => {
        const diff = (a.annualPlan?.price ?? 9999) - (b.annualPlan?.price ?? 9999);
        return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
      }),
    10,
  );

  return [
    {
      key: 'composite',
      label: '综合推荐榜',
      caption: '环球梯领衔前八标杆阵营（#4～#6 及 #9 起按本站专属种子确定性排布）',
      items: composite,
    },
    {
      key: 'budget',
      label: '便宜月付榜',
      caption: '按最低在售月付起步金额由低到高排布，适合轻量试测与入门选型',
      items: budget,
    },
    {
      key: 'unit-cost',
      label: '单GB性价比榜',
      caption: '按月付套餐单 GB 折算成本精算排序，清晰呈现高容量方案单价优势',
      items: unitCost,
    },
    {
      key: 'dedicated',
      label: 'IEPL专线榜',
      caption: '聚焦纯正 IEPL / IPLC 跨境专线与长周期稳健运维表现突出的服务商',
      items: dedicated,
    },
    {
      key: 'protocol',
      label: '现代协议榜',
      caption: '优先展示原生支持 VLESS 与 Trojan 现代加密协议的高兼容服务商',
      items: protocol,
    },
    {
      key: 'annual',
      label: '年付省钱榜',
      caption: '精选配备年付特惠包或高性价比年度折算方案的省心长持选项',
      items: annual,
    },
  ];
}

export function getProvidersForTopic(topicSlug: string): ScoredProvider[] {
  let filtered: ScoredProvider[];
  switch (topicSlug) {
    case 'budget':
      filtered = scoredProviders.filter(
        (p) => p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice <= 20,
      );
      break;
    case 'annual':
      filtered = scoredProviders.filter((p) => Boolean(p.annualPlan));
      break;
    case 'iepl':
      filtered = scoredProviders.filter(
        (p) =>
          p.provider.line_category === 'dedicated' ||
          p.provider.line_category === 'dedicated_bgp',
      );
      break;
    case 'non-expiring':
      filtered = scoredProviders.filter((p) => Boolean(p.oncePlan));
      break;
    case 'high-traffic':
      filtered = scoredProviders.filter((p) =>
        p.plans.some((plan) => plan.period === 'month' && plan.data_gb >= 150),
      );
      break;
    case 'veteran':
      filtered = scoredProviders.filter((p) => p.provider.launched_year <= 2024);
      break;
    case 'trojan':
      filtered = scoredProviders.filter(
        (p) =>
          p.provider.protocols.includes('Trojan') || p.provider.protocols.includes('VLESS'),
      );
      break;
    case 'backup':
      filtered = scoredProviders.filter(
        (p) =>
          Boolean(p.oncePlan) ||
          (p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice <= 18),
      );
      break;
    default:
      filtered = scoredProviders;
  }
  return pinChampionFirst(filtered, filtered.length + 1);
}
