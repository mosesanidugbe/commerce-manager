import assert from 'node:assert/strict'
import { test } from 'node:test'
import pg from 'pg'
import { addProduct, addVariant, catalog, productInput, createOrder, dashboard, editOrder, editProduct, editVariant, restock, transitionOrder, whatsappDraft } from '../lib/commerce'
import { BusinessError } from '../lib/db'
import { ensureWorkspace, grantMerchant, withWorkspace } from '../lib/session'

const url = process.env.DATABASE_URL
const required = { skip: !url && 'Set DATABASE_URL to an isolated, migrated PostgreSQL demo database.', timeout: 30000 }
const isStatus = (status: number) => (e: unknown) => e instanceof BusinessError && e.status === status
const book = (variantId: string, quantity = 1) => ({
  customerName: 'Example', items: [{ variantId, quantity }], deliveryFee: 0, notes: '',
})

test('unique scoped demo capabilities; a merchant cannot see another workspace’s order', required, async () => {
  const a = (await ensureWorkspace()).token!
  const b = (await ensureWorkspace()).token!
  assert.equal((await ensureWorkspace(a)).token, null)
  const ma = (await grantMerchant(a)).token!
  const mb = (await grantMerchant(b)).token!
  const aRows = await withWorkspace(a, ma, true, dashboard)
  assert.equal(aRows.products.length, 8)
  assert.ok(aRows.metrics.revenue)
  await assert.rejects(withWorkspace(a, undefined, true, dashboard), isStatus(403))
  await assert.rejects(withWorkspace(a, mb, true, dashboard), isStatus(403))
  await assert.rejects(withWorkspace(undefined, ma, true, dashboard), isStatus(401))
  await assert.rejects(withWorkspace(b, mb, true, (db, id) => transitionOrder(db, id, aRows.orders[0].id, 'cancel')), isStatus(404))
})

test('simultaneous orders for the last unit cannot oversell; cancel releases the hold', required, async () => {
  const token = (await ensureWorkspace()).token!
  const merchant = (await grantMerchant(token)).token!
  const initial = await withWorkspace(token, undefined, false, catalog)
  const variant = initial.products.find((p) => p.name === 'Weft Starter Kit')!.variants.find((v) => v.size === 'Mini')!
  assert.equal(variant.available, 1)
  const input = book(variant.id)
  const results = await Promise.allSettled([
    withWorkspace(token, undefined, false, (db, ws) => createOrder(db, ws, input, 'storefront')),
    withWorkspace(token, undefined, false, (db, ws) => createOrder(db, ws, input, 'storefront')),
  ])
  const [placed] = results.filter((r) => r.status === 'fulfilled')
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(results.filter((r) => r.status === 'rejected' && isStatus(409)(r.reason)).length, 1)
  assert.equal(placed.value.status, 'pending')
  let state = await withWorkspace(token, merchant, true, dashboard)
  const read = () => state.products.flatMap((p) => p.variants).find((v) => v.id === variant.id)!
  assert.deepEqual([read().stock, read().reserved, read().available], [1, 1, 0])
  await assert.rejects(withWorkspace(token, merchant, true, (db, ws) => editVariant(db, ws, variant.id, { stock: 0 })), isStatus(409))
  await withWorkspace(token, merchant, true, (db, ws) => transitionOrder(db, ws, placed.value.id, 'cancel'))
  state = await withWorkspace(token, merchant, true, dashboard)
  assert.deepEqual([read().stock, read().reserved, read().available], [1, 0, 1])
})

test('price snapshot survives editing; simultaneous payment confirmation deducts once and keeps history', required, async () => {
  const token = (await ensureWorkspace()).token!
  const merchant = (await grantMerchant(token)).token!
  const initial = await withWorkspace(token, undefined, false, catalog)
  const variant = initial.products.find((p) => p.name === 'Field Shears')!.variants[0]
  const guest = await withWorkspace(token, undefined, false, (db, ws) => createOrder(db, ws, book(variant.id, 2), 'storefront'))
  await withWorkspace(token, merchant, true, (db, ws) => editVariant(db, ws, variant.id, { price: 999999 }))
  const edited = await withWorkspace(token, merchant, true, (db, ws) =>
    editOrder(db, ws, guest.id, { ...book(variant.id, 2), deliveryFee: 6000, notes: 'Agreed' }))
  assert.equal(edited.total, variant.price * 2 + 6000)
  assert.equal(edited.expiresAt, guest.expiresAt)
  const results = await Promise.all([1, 2].map(() =>
    withWorkspace(token, merchant, true, (db, ws) => transitionOrder(db, ws, guest.id, 'pay'))))
  assert.deepEqual(results.map((order) => order.status), ['paid', 'paid'])
  await withWorkspace(token, merchant, true, (db, ws) => transitionOrder(db, ws, guest.id, 'fulfil'))
  await assert.rejects(withWorkspace(token, merchant, true, (db, ws) => transitionOrder(db, ws, guest.id, 'cancel')), isStatus(409))
  const state = await withWorkspace(token, merchant, true, dashboard)
  const v = state.products.flatMap((p) => p.variants).find((v) => v.id === variant.id)!
  assert.deepEqual([v.stock, v.reserved, v.available], [variant.available - 2, 0, variant.available - 2])
  assert.equal(state.orders.find((order) => order.id === guest.id)!.status, 'fulfilled')
  const logs = state.history.filter((h) => h.kind === 'payment' && h.reference === guest.reference)
  assert.equal(logs.length, 1)
  assert.equal(logs[0].delta, -2)
})

test('orders expire, and restocking plus product/variant administration reaches the storefront', required, async () => {
  const token = (await ensureWorkspace()).token!
  const merchant = (await grantMerchant(token)).token!
  const create = { name: 'Sample Ribbon', brand: 'Demo', family: 'Materials', description: 'Example.', variants: [{ size: '2 metres', condition: 'decant' as const, price: 9000, stock: 2 }] }
  const p = await withWorkspace(token, merchant, true, (db, ws) => addProduct(db, ws, create))
  const guestOne = await withWorkspace(token, undefined, false, catalog)
  const v = guestOne.products.find((x) => x.id === p.id)!.variants[0]
  const pending = await withWorkspace(token, merchant, true, (db, ws) => createOrder(db, ws, book(v.id, 2), 'merchant'))
  await assert.rejects(withWorkspace(token, merchant, true, (db, ws) => editProduct(db, ws, p.id, { active: false })), isStatus(409))
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    await c.query("UPDATE cm_orders SET expires_at=now()-interval '1 second' WHERE id=$1", [pending.id])
  } finally { await c.end() }
  const afterExpiry = await withWorkspace(token, merchant, true, dashboard)
  assert.equal(afterExpiry.orders.find((o) => o.id === pending.id)?.cancelReason, 'expired')
  assert.equal(afterExpiry.history.filter((h) => h.reference === pending.reference && h.kind === 'expiry').length, 1)
  await assert.rejects(withWorkspace(token, merchant, true, (db, ws) => transitionOrder(db, ws, pending.id, 'pay')), isStatus(409))
  await withWorkspace(token, merchant, true, (db, ws) => restock(db, ws, v.id, { quantity: 5, note: 'Sample refill' }))
  await withWorkspace(token, merchant, true, (db, ws) => addVariant(db, ws, p.id, { size: '4 metres', condition: 'decant', price: 15000, stock: 1 }))
  const guestTwo = await withWorkspace(token, undefined, false, catalog)
  assert.equal(guestTwo.products.find((x) => x.id === p.id)?.variants.length, 2)
  assert.equal(guestTwo.products.find((x) => x.id === p.id)?.variants.find((x) => x.id === v.id)?.available, 7)
  await withWorkspace(token, merchant, true, (db, ws) => editVariant(db, ws, v.id, { active: false }))
  await withWorkspace(token, merchant, true, (db, ws) => editProduct(db, ws, p.id, { active: false }))
  assert.equal((await withWorkspace(token, undefined, false, catalog)).products.some((x) => x.id === p.id), false)
})

test('WhatsApp draft fails closed and formats the quoted NGN numbers for the configured test recipient', required, async () => {
  const token = (await ensureWorkspace()).token!
  const initial = await withWorkspace(token, undefined, false, catalog)
  const order = await withWorkspace(token, undefined, false, (db, ws) => createOrder(db, ws, book(initial.products[0].variants[0].id), 'storefront'))
  const saved = process.env.DEMO_WHATSAPP_NUMBER
  try {
    delete process.env.DEMO_WHATSAPP_NUMBER
    assert.equal(whatsappDraft(order), null)
    process.env.DEMO_WHATSAPP_NUMBER = 'https://example.com'
    assert.equal(whatsappDraft(order), null)
    process.env.DEMO_WHATSAPP_NUMBER = '0800 000 0000'
    const draft = new URL(whatsappDraft(order)!)
    assert.equal(draft.origin, 'https://wa.me')
    assert.equal(draft.pathname, '/2348000000000')
    assert.match(draft.searchParams.get('text')!, /DEMO ONLY · Koru & Spool/)
    assert.ok(draft.searchParams.get('text')!.includes(order.reference))
    assert.ok(draft.searchParams.get('text')!.includes('₦14,500'))
  } finally {
    if (saved === undefined) delete process.env.DEMO_WHATSAPP_NUMBER
    else process.env.DEMO_WHATSAPP_NUMBER = saved
  }
})

test('product image validation keeps the local illustration boundary', () => {
  const product = { name: 'Sample kit', brand: 'Demo', family: 'Kits', description: '',
    variants: [{ size: 'Small', condition: 'new', price: 5000, stock: 1 }] }
  assert.equal(productInput.safeParse({ ...product, image: '/products/weft-starter-kit.svg' }).success, true)
  assert.equal(productInput.safeParse({ ...product, image: 'https://example.test/picture.svg' }).success, false)
  assert.equal(productInput.safeParse({ ...product, image: '/products/../example.svg' }).success, false)
})
