export type LineCategory = 'dedicated' | 'dedicated_bgp' | 'live_dedicated';
export type PlanPeriod = 'month' | 'quarter' | 'half_year' | 'year' | 'one_time';
export type DataResetType = 'monthly_reset' | 'lifetime_quota' | 'annual_total';

export interface SiteConfig {
  site_id: string;
  site_name: string;
  site_tagline: string;
  domain: string;
  base_url: string;
  language: string;
  default_year: number;
  data_updated_at: string;
  shuffle_seed: number;
  atlas_meta: {
    edition_badge: string;
    nav_home_label: string;
    nav_ranking_label: string;
    hero_badge: string;
    champion_heading: string;
    champion_subheading: string;
    disclosure_heading: string;
  };
  disclosure: {
    neutrality_statement: string;
    affiliate_disclosure: string;
    methodology_note: string;
    no_fabrication_policy: string;
    footer_disclaimer: string;
  };
}

export interface ProviderRecord {
  id: string;
  slug: string;
  rank: number;
  name: string;
  featured: boolean;
  featured_order?: number;
  affiliate_url: string;
  promo_code: string;
  launched_year: number;
  min_monthly_price: number;
  plans_summary: string;
  line_type_raw: string;
  line_category: LineCategory;
  protocols_raw: string;
  protocols: string[];
  device_limit_type: string;
  client_support: string;
  refund_policy: string;
  data_updated_at: string;
  highlight_summary: string;
}

export interface PlanRecord {
  id: string;
  brand_id: string;
  name: string;
  period: PlanPeriod;
  price: number;
  currency: string;
  data_gb: number;
  data_period: DataResetType;
  is_primary_monthly: boolean;
  note: string;
}

export interface ScenarioTopic {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  target_keywords: string[];
  summary: string;
  updated_at: string;
}

export interface ArticleSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    caption?: string;
    headers: string[];
    rows: string[][];
  };
}

export interface ArticleFaq {
  q: string;
  a: string;
}

export interface TechnicalArticle {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  category: string;
  target_keywords: string[];
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ArticleSection[];
  faq?: ArticleFaq[];
  updated_at: string;
}

export interface ScoredProvider {
  provider: ProviderRecord;
  effectiveRank: number;
  plans: PlanRecord[];
  primaryMonthlyPlan?: PlanRecord;
  annualPlan?: PlanRecord;
  oncePlan?: PlanRecord;
  effectiveMonthlyPrice: number | null;
  effectiveUnitCostPerGb: number | null;
  scoreTotal: number;
  scoreBreakdown: {
    lineScore: number;
    protocolScore: number;
    longevityScore: number;
    transparencyScore: number;
  };
  tierKey: 'tier1' | 'tier2' | 'tier3';
  tierLabel: string;
  lineLabel: string;
  deviceLabel: string;
  refundLabel: string;
}

export interface LeaderboardDimension {
  key: string;
  label: string;
  caption: string;
  items: ScoredProvider[];
}

export interface BreadcrumbNode {
  label: string;
  href?: string;
}

export type JsonLdNode = Record<string, unknown>;
