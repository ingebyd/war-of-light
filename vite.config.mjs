import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'

const host = existsSync('/.dockerenv') ? 'laserchess-api' : '127.0.0.1'
export default defineConfig({
  server: {
    proxy: {
      '/api': process.env.ARENA_API || 'http://' + host + ':8080',
    },
  },
})
