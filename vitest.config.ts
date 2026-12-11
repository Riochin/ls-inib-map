import { configDefaults, defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: false,
    // .claude/worktrees/ 配下の別作業ツリーにあるテストまで拾わないようにする
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
