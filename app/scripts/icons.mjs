// Renders the brand mark into the PNGs used by the PWA and by
// `npx capacitor-assets generate` (iOS / Android icons and splash screens).
import { createRequire } from 'node:module'
// Uses playwright (npx playwright or NODE_PATH pointing at a global install).
const { chromium } = createRequire(import.meta.url)('playwright')
import { writeFileSync } from 'node:fs'

const mark = (s, x, y) => `<g transform="translate(${x} ${y}) scale(${s})"><path fill="#6145ed" d="M1 11q9 0 17 7v19Q10 31 3 31Q1 31 1 29ZM39 11q-9 0-17 7v19q8-6 15-6 2 0 2-2Z"/><path fill="#a993ff" d="M7 4q7 2 11 10L7 9Z"/><path fill="#ffaf34" d="M26 0q1 7 8 8-7 1-8 8-2-7-8-8 6-1 8-8"/></g>`
const svg = (w, h, body, bg = 'none') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`
const word = (x, y, size, fill) => `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-weight="700" font-size="${size}" letter-spacing="-4" fill="${fill}" text-anchor="middle">Madrasti</text>`

const out = {
  'assets/icon-only.png': [1024, 1024, svg(1024, 1024, mark(16, 192, 208), '#f1eeff')],
  'assets/icon-background.png': [1024, 1024, svg(1024, 1024, '', '#f1eeff')],
  'assets/icon-foreground.png': [1024, 1024, svg(1024, 1024, mark(11, 292, 302))],
  'assets/splash.png': [2732, 2732, svg(2732, 2732, mark(16, 1046, 1050) + word(1366, 1780, 150, '#192044'), '#f6f7fc')],
  'assets/splash-dark.png': [2732, 2732, svg(2732, 2732, mark(16, 1046, 1050) + word(1366, 1780, 150, '#ffffff'), '#16173d')],
  'public/icon-192.png': [192, 192, svg(192, 192, mark(3, 36, 39), '#f1eeff')],
  'public/icon-512.png': [512, 512, svg(512, 512, mark(8, 96, 104), '#f1eeff')],
  'public/icon-maskable.png': [512, 512, svg(512, 512, mark(6, 136, 144), '#f1eeff')]
}
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, [w, h, s]] of Object.entries(out)) {
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<html><body style="margin:0">${s}</body></html>`)
  writeFileSync(file, await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } }))
  console.log(file)
}
await browser.close()
