import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@cullinos/sync': path.resolve(__dirname, 'packages/sync/src/index.ts'),
      '@cullinos/tax-engine': path.resolve(__dirname, 'packages/tax-engine/src/index.ts'),
      '@cullinos/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
      '@cullinos/menu-catalog': path.resolve(__dirname, 'packages/menu-catalog/src/index.ts'),
      '@cullinos/auth': path.resolve(__dirname, 'packages/auth/src/index.ts'),
      '@cullinos/integrations': path.resolve(__dirname, 'packages/integrations/src/index.ts'),
      '@cullinos/ui': path.resolve(__dirname, 'packages/ui/src/index.ts'),
    },
  },
  test: {
    include: [
      'apps/api/src/**/*.test.ts',
      'packages/sync/src/**/*.test.ts',
      'packages/tax-engine/src/**/*.test.ts',
      'packages/shared/src/**/*.test.ts',
      'packages/menu-catalog/src/**/*.test.ts',
      'apps/admin/src/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
      'apps/pos/src/**/*.test.ts',
      'apps/super-admin/src/lib/**/*.test.ts',
      'apps/pos-desktop/electron/**/*.test.ts',
    ],
    // Reads apps/web/content from process.cwd(); runs in the web workspace's own `vitest run`.
    exclude: ['**/node_modules/**', 'apps/web/src/lib/seo-drafts.test.ts'],
  },
});
