import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['test/_community/**/int.spec.ts', 'test/_community/**/*int.spec.ts'],
  },
})
