import { buildSingleSitemapResponse } from '../lib/xml-builders.ts';

export function GET() {
  return buildSingleSitemapResponse();
}
