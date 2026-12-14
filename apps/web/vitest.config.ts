import { defineProject, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineProject({
    test: {
      name: 'web',
      environment: 'happy-dom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test/setup.ts'],
      // Vitest turns every .css into an empty module, `?raw` included. The design system page and
      // the token tests read the text of tokens.css, so a CSS imported with `?raw` stays real.
      css: { include: [/\.css\?raw$/] },
    },
  }),
);
