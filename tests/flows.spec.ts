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
  await expect(page.getByRole('heading', { name: 'Inventory, in order.' })).toBeVisible()
}

test('multiline customer order reaches dashboard and can be paid and fulfilled', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Mango Aoud' })).toBeVisible()
  const catalog = await getCatalog(page)
  const mango = catalog.products.find((p) => p.name === 'Mango Aoud')!.variants[0]
  await page.getByRole('searchbox', { name: 'Search fragrances' }).fill('mango')
  await expect(page.getByRole('heading', { name: 'Gris Charnel' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Add Mango Aoud to bag' }).click()
  await page.getByRole('searchbox', { name: 'Search fragrances' }).fill('')
  await page.getByRole('button', { name: 'Add Gris Charnel to bag' }).click()
  await page.getByRole('button', { name: /Open bag, 2 items/ }).click()
  await expect(page.getByRole('button', { name: 'Increase Mango Aoud quantity' })).toBeDisabled()
  await page.getByRole('textbox', { name: /Sample customer name/ }).fill('Demo Sam')
  await page.getByRole('button', { name: 'Reserve demo order' }).click()
  await expect(page.getByRole('heading', { name: 'Demo order reserved' })).toBeVisible()
  const draft = page.getByRole('link', { name: /Open WhatsApp draft/ })
  const url = new URL((await draft.getAttribute('href'))!)
  const rawRecipient = process.env.TEST_DEMO_WHATSAPP_NUMBER ?? '08000000000'
  expect(url.hostname).toBe('wa.me')
  expect(url.pathname === '/234' + rawRecipient.slice(1)).toBe(true)
  const text = url.searchParams.get('text')!
  expect(text).toContain('DEMO ONLY')
  expect(text).toContain('Mango Aoud')
  expect(text).toContain('Gris Charnel')
  const reference = text.match(/BRV-[A-F0-9]{14}/)![0]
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
  await expect(page.getByRole('button', { name: 'Add Mango Aoud to bag' })).toBeDisabled()
  const stockAfterReserve = (await getCatalog(page)).products.flatMap((p) => p.variants).find((v) => v.id === mango.id)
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
  const merchantMango = result.products.flatMap((p) => p.variants).find((v) => v.id === mango.id)
  expect([merchantMango?.stock, merchantMango?.reserved, merchantMango?.available]).toEqual([0, 0, 0])
})

test('restock, create product, reserve manually and cancel with reflected stock', async ({ page, context }) => {
  await enter(page)
  const storefront = await context.newPage()
  await storefront.goto('/')
  await expect(storefront.getByRole('heading', { name: 'Lipstick Rose' })).toBeVisible()
  const lipAdd = storefront.getByRole('button', { name: 'Add Lipstick Rose to bag' })
  await expect(lipAdd).toBeDisabled()
  await merchantNav(page).getByRole('button', { name: 'Inventory', exact: true }).click()
  await page.getByRole('button', { name: 'Manage Lipstick Rose' }).click()
  await page.getByRole('button', { name: 'Restock 50ml' }).click()
  await page.getByLabel('Units to add').fill('2')
  await page.getByRole('button', { name: 'Add stock' }).click()
  await expect(lipAdd).toBeEnabled()
  await page.getByRole('button', { name: 'Add product' }).click()
  await page.getByLabel('Product name').fill('Sample Iris Mist')
  await page.getByLabel('Fragrance house').fill('Demo House')
  await page.getByLabel('Scent family').fill('Floral')
  await page.getByLabel('Description').fill('A test listing for the demonstration.')
  await page.getByLabel('Size', { exact: true }).fill('8ml')
  await page.getByLabel('Unit price (₦)').fill('12000')
  await page.getByLabel('On-hand stock').fill('1')
  await page.getByRole('button', { name: 'Create product' }).click()
  await expect(storefront.getByRole('heading', { name: 'Sample Iris Mist' })).toBeVisible()
  await merchantNav(page).getByRole('button', { name: 'Orders', exact: true }).click()
  await page.getByRole('button', { name: 'New manual order' }).click()
  await page.getByLabel('Customer name').fill('Demo Manual')
  const v = (await getCatalog(storefront)).products.find((p) => p.name === 'Sample Iris Mist')!.variants[0]
  await page.getByLabel('Fragrance 1').selectOption(v.id)
  await page.getByRole('button', { name: 'Create pending order' }).click()
  await expect.poll(async () => (await getDashboard(page)).orders.find((o) => o.customerName === 'Demo Manual')?.status).toBe('pending')
  const order = (await getDashboard(page)).orders.find((o) => o.customerName === 'Demo Manual')!
  await expect(storefront.getByRole('button', { name: 'Add Sample Iris Mist to bag' })).toBeDisabled()
  await page.getByRole('button', { name: 'View order ' + order.reference }).click()
  await page.getByRole('button', { name: 'Cancel order' }).click()
  await page.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(storefront.getByRole('button', { name: 'Add Sample Iris Mist to bag' })).toBeEnabled()
  expect((await getDashboard(page)).orders.find((o) => o.id === order.id)?.status).toBe('cancelled')
})

test('sample data is sandboxed and both interfaces fit the viewport', async ({ page, browser }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Mango Aoud' })).toBeVisible()
  expect(await overflow(page)).toBe(false)
  const forbidden = await page.request.post('/api/merchant/access', { headers: { ...requestHeaders, Origin: 'https://example.org' }, data: {} })
  expect(forbidden.status()).toBe(403)
  expect((await page.request.get('/api/merchant')).status()).toBe(403)
  const first = await getCatalog(page)
  if (process.env.CAPTURE_SCREENSHOTS === '1') {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: page.viewportSize()!.width < 700 ? 1130 : 1200 })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'docs/bravion-storefront-' + (page.viewportSize()!.width < 700 ? 'mobile' : 'desktop') + '.png' })
  }
  await enter(page)
  expect(await overflow(page)).toBe(false)
  if (process.env.CAPTURE_SCREENSHOTS === '1') {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: page.viewportSize()!.width < 700 ? 1110 : 1000 })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'docs/bravion-merchant-' + (page.viewportSize()!.width < 700 ? 'mobile' : 'desktop') + '.png' })
  }
  const fresh = await browser.newContext()
  const outsider = await fresh.newPage()
  await outsider.goto('/')
  await expect(outsider.getByRole('heading', { name: 'Mango Aoud' })).toBeVisible()
  const other = await getCatalog(outsider)
  expect(other.products[0].id).not.toBe(first.products[0].id)
  expect((await outsider.request.get('/api/merchant')).status()).toBe(403)
  await fresh.close()
})
