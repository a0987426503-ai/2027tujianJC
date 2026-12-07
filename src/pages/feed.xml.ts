import { buildRssFeedResponse } from '../lib/xml-builders.ts';

export function GET() {
  return buildRssFeedResponse();
}
