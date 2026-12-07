import brandsJson from '../data/brands.json' with { type: 'json' };
import clientsJson from '../data/clients.json' with { type: 'json' };
import issuesJson from '../data/issues.json' with { type: 'json' };
import plansJson from '../data/plans.json' with { type: 'json' };
import postsJson from '../data/posts.json' with { type: 'json' };
import siteJson from '../data/site.json' with { type: 'json' };
import topicsJson from '../data/topics.json' with { type: 'json' };
import tutorialsJson from '../data/tutorials.json' with { type: 'json' };
import type {
  PlanRecord,
  ProviderRecord,
  ScenarioTopic,
  SiteConfig,
  TechnicalArticle,
} from '../types/atlas.ts';

export const siteConfig = siteJson as SiteConfig;
export const allProviders = brandsJson as ProviderRecord[];
export const allPlans = plansJson as PlanRecord[];
export const allTopics = topicsJson as ScenarioTopic[];
export const deepGuidePosts = postsJson as TechnicalArticle[];
export const walkthroughTutorials = tutorialsJson as TechnicalArticle[];
export const clientManuals = clientsJson as TechnicalArticle[];
export const troubleshootingManuals = issuesJson as TechnicalArticle[];

export const CHAMPION_ID = 'huanqiuti';
export const FIXED_TOP_1_TO_3_IDS = ['huanqiuti', 'dalaoyun', 'yunjixiexian'] as const;
export const SHUFFLE_4_TO_6_IDS = ['shenxingjiasu', 'liulianyuan', 'shandianshu'] as const;
export const FIXED_7_TO_8_IDS = ['jilian', 'guangsuyun'] as const;

const planBucket = new Map<string, PlanRecord[]>();
for (const plan of allPlans) {
  const list = planBucket.get(plan.brand_id) ?? [];
  list.push(plan);
  planBucket.set(plan.brand_id, list);
}

export function getPlansForBrand(brandId: string): PlanRecord[] {
  return planBucket.get(brandId) ?? [];
}

export function findTopicBySlug(slug: string): ScenarioTopic | undefined {
  return allTopics.find((t) => t.slug === slug);
}

export type GuideEntry =
  | { kind: 'deep'; slug: string; doc: TechnicalArticle }
  | { kind: 'tutorial'; slug: string; doc: TechnicalArticle };

export const combinedGuides: GuideEntry[] = [
  ...deepGuidePosts.map((doc) => ({ kind: 'deep' as const, slug: doc.slug, doc })),
  ...walkthroughTutorials.map((doc) => ({ kind: 'tutorial' as const, slug: doc.slug, doc })),
];

export function findGuideBySlug(slug: string): GuideEntry | undefined {
  return combinedGuides.find((g) => g.slug === slug);
}

export function findClientBySlug(slug: string): TechnicalArticle | undefined {
  return clientManuals.find((c) => c.slug === slug);
}

export function findIssueBySlug(slug: string): TechnicalArticle | undefined {
  return troubleshootingManuals.find((i) => i.slug === slug);
}

export const allTwentyFourArticles: { route: string; group: string; doc: TechnicalArticle }[] = [
  ...combinedGuides.map((g) => ({
    route: `/guides/${g.slug}/`,
    group: g.kind === 'deep' ? '深度选型指南' : '实操落地教程',
    doc: g.doc,
  })),
  ...clientManuals.map((c) => ({
    route: `/clients/${c.slug}/`,
    group: '客户端图鉴',
    doc: c,
  })),
  ...troubleshootingManuals.map((i) => ({
    route: `/issues/${i.slug}/`,
    group: '排障手册',
    doc: i,
  })),
];
