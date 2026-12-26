import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
const path = process.env.SCREEN_DIR || 'test-results/captures'
await mkdir(path, { recursive: true })
const screens = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', err => console.log('ERROR', err.message))
page.on('console', m => {
  if (['warning', 'error'].includes(m.type())) console.log('CONSOLE', m.text().slice(0, 450))
})
await page.goto(process.env.APP_URL || 'http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
if (process.env.VIEW)
  await page.getByRole('navigation').getByText(process.env.VIEW, { exact: true }).click()
if (process.env.PLAY) await page.getByLabel('Play (Space)', { exact: true }).click()
if (process.env.CLICK)
  for (const name of process.env.CLICK.split('>'))
    await page.getByRole('button', { name, exact: true }).first().click()
for (const item of screens.length ? screens : ['1440x900', '1280x720', '390x844']) {
  const [width, height] = item.split('x').map(Number)
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(350)
  const stats = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    boxes: [...document.querySelectorAll('main,.inset-section,.modules,.key-zone,.piano,.nav-bar')].map(
      e => e.className + ' ' + e.offsetWidth + 'x' + e.offsetHeight
    ),
  }))
  console.log(item, JSON.stringify(stats))
  await page.screenshot({
    path: path + '/' + (process.env.SHOT || 'synth') + '-' + item + '.png',
    fullPage: true,
  })
}
await browser.close()
