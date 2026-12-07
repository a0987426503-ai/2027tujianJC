import siteMeta from '../data/site.json' with { type: 'json' };

/**
 * 全站单处主域名解析中枢（严格零子域名）：
 * 1) 优先读取构建环境变量 SITE_URL / SITE_DOMAIN；
 * 2) 次级读取 src/data/site.json 的 base_url / domain；
 * 3) 无正式域名环境变量时安全回落至 FALLBACK_PRIMARY_ORIGIN，确保构建零报错。
 */
export const FALLBACK_PRIMARY_ORIGIN = 'https://2027jichangtujian.vip';

const DISALLOWED_SUBDOMAIN_RE = /^(?:www|blog|go|m|cdn)\./i;

export function normalizePrimaryOrigin(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (DISALLOWED_SUBDOMAIN_RE.test(u.hostname)) {
      throw new Error(`全站禁用子域名，仅允许根主域名: ${u.hostname}`);
    }
    return u.origin;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('全站禁用子域名')) {
      throw err;
    }
    return null;
  }
}

export function getPrimaryOrigin(): string {
  const fromEnv =
    normalizePrimaryOrigin(process.env.SITE_URL) ??
    normalizePrimaryOrigin(process.env.SITE_DOMAIN);
  if (fromEnv) return fromEnv;

  const cfg = siteMeta as { base_url?: string; domain?: string };
  return (
    normalizePrimaryOrigin(cfg.base_url) ??
    normalizePrimaryOrigin(cfg.domain) ??
    FALLBACK_PRIMARY_ORIGIN
  );
}

export function getPrimaryHost(): string {
  return new URL(getPrimaryOrigin()).host;
}
