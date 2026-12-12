import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Native builds talk to the deployed API; the web build uses its own origin.
  const api = env.VITE_API_URL ? new URL(env.VITE_API_URL).origin : ''
  return {
    server: { proxy: { '/api': 'http://localhost:3000' } },
    build: { outDir: 'dist', emptyOutDir: true, target: ['es2022', 'safari15.4', 'chrome105'] },
    plugins: [{
      name: 'csp-api-origin',
      transformIndexHtml: html => html.replace('__API_ORIGIN__', api)
    }]
  }
})
