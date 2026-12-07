import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { getPrimaryOrigin } from './src/lib/site-origin.ts';

export default defineConfig({
  site: getPrimaryOrigin(),
  output: 'static',
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()],
  },
});
