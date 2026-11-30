import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const repoBase = process.env.VITE_BASE_PATH || '/pkuxkx-collab/'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? repoBase : '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
}))
