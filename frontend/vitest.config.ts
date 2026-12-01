import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// Same as the app config, plus: stylesheets read with ?raw keep their text (design-token guard test).
export default mergeConfig(viteConfig, defineConfig({
  test: { css: { include: [/\.css\?raw$/] } },
}))
