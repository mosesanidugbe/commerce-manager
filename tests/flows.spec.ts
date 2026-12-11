import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Catalog, Dashboard } from '../lib/contracts'

const requestHeaders = { 'Content-Type': 'application/json', 'X-Commerce-Request': '1' }
const merchantNav = (page: Page) => page.getByRole('navigation', { name: 'Merchant workspace' })
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
const getCatalog = async (page: Page) => await (await page.request.get('/api/catalog')).json() as Catalog
const getDashboard = async (page: Page) => await (await page.request.get('/api/merchant')).json() as Dashboard

async function enter(page: Page) {
  await page.goto('/merchant')
  await page.getByRole('button', { name: 'Enter merchant sandbox' }).click()
  await expect(page.getByRole('heading', { name: 'Commerce overview' })).toBeVisible()
}

test('multiline customer order reaches dashboard and can be paid and fulfilled', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Weft Starter Kit' })).toBeVisible()
  const catalog = await getCatalog(page)
  const kit = catalog.products.find((p) => p.name === 'Weft Starter Kit')!.variants[0]
  await page.getByRole('searchbox', { name: 'Search products' }).fill('weft')
  await expect(page.getByRole('heading', { name: 'Field Shears' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Add Weft Starter Kit to bag' }).click()
  await page.getByRole('searchbox', { name: 'Search products' }).fill('')
  await page.getByRole('button', { name: 'Add Field Shears to bag' }).click()
  await page.getByRole('button', { name: /Bag 2 items/ }).click()
  await expect(page.getByRole('button', { name: 'Increase Weft Starter Kit quantity' })).toBeDisabled()
  await page.getByRole('textbox', { name: /Sample customer name/ }).fill('Demo Sam')
  await page.getByRole('button', { name: 'Reserve demo order' }).click()
  await expect(page.getByRole('heading', { name: 'Demo order reserved' })).toBeVisible()
  const draft = page.getByRole('link', { name: /Open WhatsApp draft/ })
  const url = new URL((await draft.getAttribute('href'))!)
  const rawRecipient = process.env.TEST_DEMO_WHATSAPP_NUMBER ?? '08000000000'
  expect(url.hostname).toBe('wa.me')
  expect(url.pathname === '/234' + rawRecipient.slice(1)).toBe(true)
  const text = url.searchParams.get('text')!
  expect(text).toContain('DEMO ONLY · Koru & Spool')
  expect(text).toContain('Weft Starter Kit')
  expect(text).toContain('Field Shears')
  const reference = text.match(/OFN-[A-F0-9]{14}/)![0]
  let sandboxed = false
  await context.route('https://wa.me/**', async (route) => {
    sandboxed = route.request().url() === url.href
    await route.fulfill({ contentType: 'text/plain', body: 'Intercepted demo draft' })
  })
  const [popup] = await Promise.all([context.waitForEvent('page'), draft.click()])
  await expect(popup.getByText('Intercepted demo draft')).toBeVisible()
  expect(sandboxed).toBe(true)
  await popup.close()
  await page.getByRole('button', { name: 'Close bag' }).click()
  await expect(page.getByRole('button', { name: 'Add Weft Starter Kit to bag' })).toBeDisabled()
  const stockAfterReserve = (await getCatalog(page)).products.flatMap((p) => p.variants).find((v) => v.id === kit.id)
  expect(stockAfterReserve?.available).toBe(0)

  const beforeGrant = await page.request.get('/api/merchant')
  expect(beforeGrant.status()).toBe(403)
  await enter(page)
  await merchantNav(page).getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByRole('button', { name: 'View order ' + reference }).click()
  await expect(page.getByRole('heading', { name: 'Demo Sam' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit order' }).click()
  await page.getByLabel('Agreed delivery charge (₦)').fill('4500')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(async () => (await getDashboard(page)).orders.find((o) => o.reference === reference)?.deliveryFee).toBe(4500)
  await page.getByRole('button', { name: 'Mark as paid' }).click()
  await page.getByRole('checkbox', { name: /I verified the bank transfer/ }).check()
  await page.getByRole('button', { name: 'Confirm payment' }).click()
  await expect.poll(async () => (await getDashboard(page)).orders.find((o) => o.reference === reference)?.status).toBe('paid')
  await page.getByRole('button', { name: 'Mark fulfilled' }).click()
  await page.getByRole('button', { name: 'Confirm fulfilment' }).click()
  await expect.poll(async () => (await getDashboard(page)).orders.find((o) => o.reference === reference)?.status).toBe('fulfilled')
  const result = await getDashboard(page)
  expect(result.orders.find((o) => o.reference === reference)?.status).toBe('fulfilled')
  const merchantKit = result.products.flatMap((p) => p.variants).find((v) => v.id === kit.id)
  expect([merchantKit?.stock, merchantKit?.reserved, merchantKit?.available]).toEqual([0, 0, 0])
})

test('restock, create product, reserve manually and cancel with reflected stock', async ({ page, context }) => {
  await enter(page)
  const storefront = await context.newPage()
  await storefront.goto('/')
  await expect(storefront.getByRole('heading', { name: 'Moss Ribbon' })).toBeVisible()
  const ribbonAdd = storefront.getByRole('button', { name: 'Add Moss Ribbon to bag' })
  await expect(ribbonAdd).toBeDisabled()
  await merchantNav(page).getByRole('button', { name: 'Inventory', exact: true }).click()
  await page.getByRole('button', { name: 'Manage Moss Ribbon' }).click()
  await page.getByRole('button', { name: 'Restock 3 metre roll' }).click()
  await page.getByLabel('Units to add').fill('2')
  await page.getByRole('button', { name: 'Add stock' }).click()
  await expect(ribbonAdd).toBeEnabled()
  await page.getByRole('button', { name: 'Add product' }).click()
  await page.getByLabel('Product name').fill('Sample Stitch Kit')
  await page.getByLabel('Brand').fill('Demo Supply')
  await page.getByLabel('Collection').fill('Kits')
  await page.getByLabel('Description').fill('A test listing for the demonstration.')
  await page.getByLabel('Variant', { exact: true }).fill('Small')
  await page.getByLabel('Unit price (₦)').fill('12000')
  await page.getByLabel('On-hand stock').fill('1')
  await page.getByRole('button', { name: 'Create product' }).click()
  await expect(storefront.getByRole('heading', { name: 'Sample Stitch Kit' })).toBeVisible()
  await merchantNav(page).getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByRole('button', { name: 'New manual order' }).click()
  await page.getByLabel('Customer name').fill('Demo Manual')
  const v = (await getCatalog(storefront)).products.find((p) => p.name === 'Sample Stitch Kit')!.variants[0]
  await page.getByLabel('Product 1').selectOption(v.id)
  await page.getByRole('button', { name: 'Create pending order' }).click()
  await expect.poll(async () => (await getDashboard(page)).orders.find((o) => o.customerName === 'Demo Manual')?.status).toBe('pending')
  const order = (await getDashboard(page)).orders.find((o) => o.customerName === 'Demo Manual')!
  await expect(storefront.getByRole('button', { name: 'Add Sample Stitch Kit to bag' })).toBeDisabled()
  await page.getByRole('button', { name: 'View order ' + order.reference }).click()
  await page.getByRole('button', { name: 'Cancel order' }).click()
  await page.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(storefront.getByRole('button', { name: 'Add Sample Stitch Kit to bag' })).toBeEnabled()
  expect((await getDashboard(page)).orders.find((o) => o.id === order.id)?.status).toBe('cancelled')
})

test('sample data is sandboxed and both interfaces fit the viewport', async ({ page, browser }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Weft Starter Kit' })).toBeVisible()
  expect(await overflow(page)).toBe(false)
  const forbidden = await page.request.post('/api/merchant/access', { headers: { ...requestHeaders, Origin: 'https://example.org' }, data: {} })
  expect(forbidden.status()).toBe(403)
  expect((await page.request.get('/api/merchant')).status()).toBe(403)
  const first = await getCatalog(page)
  if (process.env.CAPTURE_SCREENSHOTS === '1') {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: page.viewportSize()!.width < 700 ? 1240 : 1390 })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'docs/orderfen-storefront-' + (page.viewportSize()!.width < 700 ? 'mobile' : 'desktop') + '.png' })
  }
  await enter(page)
  expect(await overflow(page)).toBe(false)
  if (process.env.CAPTURE_SCREENSHOTS === '1') {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: page.viewportSize()!.width < 700 ? 1110 : 1000 })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'docs/orderfen-merchant-' + (page.viewportSize()!.width < 700 ? 'mobile' : 'desktop') + '.png' })
  }
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 980 })
    await expect.poll(() => overflow(page)).toBe(false)
  }
  const fresh = await browser.newContext()
  const outsider = await fresh.newPage()
  await outsider.goto('/')
  await expect(outsider.getByRole('heading', { name: 'Weft Starter Kit' })).toBeVisible()
  const other = await getCatalog(outsider)
  expect(other.products[0].id).not.toBe(first.products[0].id)
  expect((await outsider.request.get('/api/merchant')).status()).toBe(403)
  await fresh.close()
})

test('branded metadata, local illustrations, and catalogue controls', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => consoleErrors.push(error.message))
  await page.goto('/')
  await expect(page).toHaveTitle(/^Orderfen/)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  const collection = page.getByRole('region', { name: 'Shop the collection' })
  await expect(collection.getByRole('article')).toHaveCount(8)
  await expect(page.locator('img[src="/products/hero.svg"]')).toHaveCount(1)
  const imageUrls = await collection.locator('img').evaluateAll((items) => items.map((item) => item.getAttribute('src')))
  expect(imageUrls).toHaveLength(8)
  expect(new Set(imageUrls).size).toBe(8)
  for (const url of [...imageUrls, '/products/hero.svg', '/orderfen-mark.svg']) {
    expect(url).toMatch(/^\/(products\/|orderfen-mark)/)
    const response = await page.request.get(url!)
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain('image/svg+xml')
  }

  await page.getByRole('button', { name: 'Sample pack', exact: true }).click()
  await expect(collection.getByRole('article')).toHaveCount(1)
  await expect(collection.getByRole('heading', { name: 'Thread Sampler' })).toBeVisible()
  await page.getByRole('button', { name: 'All products', exact: true }).click()
  await page.getByLabel('Product category', { exact: true }).selectOption('Tools')
  await page.getByLabel('Sort products', { exact: true }).selectOption('low')
  await expect(collection.getByRole('article')).toHaveCount(3)
  await expect(collection.getByRole('article').first()).toHaveAccessibleName('Loop Hoop')
  await page.getByLabel('Product category', { exact: true }).selectOption('all')
  await page.getByRole('checkbox', { name: 'In stock only' }).check()
  await expect(collection.getByRole('article')).toHaveCount(7)
  await expect(collection.getByRole('heading', { name: 'Moss Ribbon' })).toHaveCount(0)
  expect(consoleErrors).toEqual([])
})
