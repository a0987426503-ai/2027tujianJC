import { buildRootUrl } from '../lib/xml-builders.ts';

export function GET() {
  const lines = [
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${buildRootUrl('/sitemap.xml')}`,
    '',
  ].join('\n');

  return new Response(lines, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
