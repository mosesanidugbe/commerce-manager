import type { PoolClient } from 'pg'
import { z } from 'zod'
import { brand, conditionLabels, money } from './config'
import { conditions } from './contracts'
import type { Catalog, Condition, Dashboard, History, Order, OrderLine, Product, Variant } from './contracts'
import { BusinessError, settings } from './db'
import { orderReference } from './session'

export const uuid = z.string().uuid()
const short = (max: number) => z.string().trim().min(1).max(max)
const price = z.number().int().min(1).max(100_000_000)
const stock = z.number().int().min(0).max(1_000_000)
const image = z.string().regex(/^\/products\/[a-z0-9-]+\.svg$/).nullable()
export const variantInput = z.object({ size: short(35), condition: z.enum(conditions), price, stock }).strict()
export const variantEdit = variantInput.extend({ active: z.boolean() }).partial().strict()
const productInfo = z.object({
  name: short(85), brand: short(75), description: z.string().trim().max(440),
  family: short(45), image: image.optional(),
}).strict()
export const productInput = productInfo.extend({ variants: z.array(variantInput).min(1).max(20) }).strict()
export const productEdit = productInfo.extend({ active: z.boolean() }).partial().strict()
export const restockInput = z.object({
  quantity: z.number().int().min(1).max(10000), note: z.string().trim().max(140).optional(),
}).strict()
const itemsInput = z.array(z.object({ variantId: uuid, quantity: z.number().int().min(1).max(99) }).strict())
  .min(1, 'Add at least one product.').max(24)
  .refine((list) => new Set(list.map((item) => item.variantId)).size === list.length, 'Combine duplicate lines into one quantity.')
export const publicOrderInput = z.object({
  items: itemsInput, customerName: z.string().trim().max(80).optional(),
}).strict()
export const merchantOrderInput = z.object({
  items: itemsInput, customerName: short(80), deliveryFee: z.number().int().min(0).max(10_000_000).default(0),
  notes: z.string().trim().max(400).default(''),
}).strict()
export const orderAction = z.object({ action: z.enum(['pay', 'fulfil', 'cancel']) }).strict()

type OrderData = z.output<typeof merchantOrderInput>
type ItemData = z.output<typeof itemsInput>
type ProductRow = Omit<Product, 'variants'>
type VariantRow = { id: string; productId: string; size: string; condition: Condition; price: number; stock: number; active: boolean; reserved: number }
type OrderRow = Omit<Order, 'lines' | 'subtotal' | 'total' | 'createdAt' | 'expiresAt' | 'paidAt' | 'fulfilledAt'> & {
  createdAt: Date; expiresAt: Date; paidAt: Date | null; fulfilledAt: Date | null
}
type LineRow = OrderLine & { orderId: string }
type HistoryRow = Omit<History, 'createdAt'> & { createdAt: Date }

function missing(msg: string): never { throw new BusinessError(404, msg) }
function conflict(msg: string): never { throw new BusinessError(409, msg) }

async function record(db: PoolClient, workspace: string, kind: string, description: string, ref?: string, delta?: number, resultingStock?: number) {
  await db.query('INSERT INTO cm_history(workspace_id,kind,description,reference,delta,resulting_stock) VALUES($1,$2,$3,$4,$5,$6)',
    [workspace, kind, description, ref ?? null, delta ?? null, resultingStock ?? null])
}

async function reservedMap(db: PoolClient, workspace: string, excludeOrder?: string) {
  const { rows } = await db.query<{ variant_id: string; reserved: number }>(
    "SELECT l.variant_id, sum(l.quantity)::int AS reserved FROM cm_order_lines l JOIN cm_orders o ON o.id=l.order_id AND o.workspace_id=l.workspace_id WHERE l.workspace_id=$1 AND o.status='pending' AND ($2::uuid IS NULL OR o.id<>$2) GROUP BY l.variant_id",
    [workspace, excludeOrder ?? null],
  )
  return new Map(rows.map((r) => [r.variant_id, r.reserved]))
}

async function listProducts(db: PoolClient, workspace: string, merchant: boolean): Promise<Product[]> {
  const { rows: products } = await db.query<ProductRow>(
    'SELECT id,name,brand,description,family,image,active FROM cm_products WHERE workspace_id=$1' + (merchant ? '' : ' AND active') +
    ' ORDER BY created_at, ctid', [workspace],
  )
  const { rows } = await db.query<Omit<VariantRow, 'reserved'>>(
    'SELECT id,product_id AS "productId",size,condition,price,stock,active FROM cm_variants WHERE workspace_id=$1' +
    (merchant ? '' : ' AND active') + ' ORDER BY created_at, ctid', [workspace],
  )
  const reserved = await reservedMap(db, workspace)
  const variants = new Map<string, Variant[]>()
  for (const { productId, ...row } of rows) {
    const held = reserved.get(row.id) ?? 0
    // Purchasers see availability only, not gross stock or other guests' holds.
    const available = Math.max(0, row.stock - held)
    const item = { ...row, stock: merchant ? row.stock : available, reserved: merchant ? held : 0, available }
    const productVariants = variants.get(productId) ?? []
    productVariants.push(item)
    variants.set(productId, productVariants)
  }
  return products.map((p) => ({ ...p, variants: variants.get(p.id) ?? [] }))
    .filter((p) => merchant || p.variants.length > 0)
}

export async function catalog(db: PoolClient, workspace: string): Promise<Catalog> {
  return { products: await listProducts(db, workspace, false), reservationMinutes: settings.reservationMinutes() }
}

const orderColumns = 'id,reference,status,source,customer_name as "customerName",delivery_fee as "deliveryFee",notes,created_at as "createdAt",expires_at as "expiresAt",paid_at as "paidAt",fulfilled_at as "fulfilledAt",cancel_reason as "cancelReason"'
const lineColumns = 'variant_id as "variantId",product_name as "productName",brand,size,condition,quantity,unit_price as "unitPrice"'

function presentOrder(row: OrderRow, lines: OrderLine[]): Order {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
  return {
    ...row, lines, subtotal, total: subtotal + row.deliveryFee,
    createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null, fulfilledAt: row.fulfilledAt?.toISOString() ?? null,
  }
}

async function readOrder(db: PoolClient, workspace: string, id: string): Promise<Order> {
  const { rows: [row] } = await db.query<OrderRow>('SELECT ' + orderColumns + ' FROM cm_orders WHERE workspace_id=$1 AND id=$2', [workspace, id])
  if (!row) missing('Order not found in this workspace.')
  const { rows } = await db.query<OrderLine>('SELECT ' + lineColumns + ' FROM cm_order_lines WHERE workspace_id=$1 AND order_id=$2 ORDER BY ctid', [workspace, id])
  return presentOrder(row, rows)
}

export async function dashboard(db: PoolClient, workspace: string): Promise<Dashboard> {
  const products = await listProducts(db, workspace, true)
  const { rows: orderRows } = await db.query<OrderRow>(
    'SELECT ' + orderColumns + ' FROM cm_orders WHERE workspace_id=$1 ORDER BY created_at DESC, reference DESC LIMIT 200', [workspace],
  )
  const { rows: lineRows } = await db.query<LineRow>(
    'SELECT order_id as "orderId",' + lineColumns + ' FROM cm_order_lines WHERE workspace_id=$1 ORDER BY ctid', [workspace],
  )
  const byOrder = new Map<string, OrderLine[]>()
  for (const { orderId, ...line } of lineRows) {
    const list = byOrder.get(orderId) ?? []
    list.push(line)
    byOrder.set(orderId, list)
  }
  const orders = orderRows.map((order) => presentOrder(order, byOrder.get(order.id) ?? []))
  const { rows: history } = await db.query<HistoryRow>(
    'SELECT id,kind,description,reference,delta,resulting_stock AS "resultingStock",created_at AS "createdAt" FROM cm_history WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 200', [workspace],
  )
  const active = products.filter((p) => p.active).flatMap((p) => p.variants.filter((v) => v.active))
  const completedSales = orders.filter((o) => o.status === 'paid' || o.status === 'fulfilled')
  return {
    products, orders, history: history.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() })),
    metrics: {
      revenue: completedSales.reduce((sum, order) => sum + order.total, 0),
      pending: orders.filter((o) => o.status === 'pending').length,
      paid: completedSales.length, available: active.reduce((sum, v) => sum + v.available, 0),
      lowStock: active.filter((v) => v.available <= brand.lowStock).length,
    },
    reservationMinutes: settings.reservationMinutes(),
  }
}

type Matched = {
  id: string; size: string; condition: Condition; price: number; stock: number; active: boolean
  productName: string; brand: string; productActive: boolean
}

async function matchLines(db: PoolClient, workspace: string, items: ItemData, old?: Order) {
  const { rows } = await db.query<Matched>(
    'SELECT v.id,v.size,v.condition,v.price,v.stock,v.active,p.name AS "productName",p.brand,p.active AS "productActive" ' +
    'FROM cm_variants v JOIN cm_products p ON p.id=v.product_id AND p.workspace_id=v.workspace_id WHERE v.workspace_id=$1 AND v.id=ANY($2::uuid[])',
    [workspace, items.map((i) => i.variantId)],
  )
  const variants = new Map(rows.map((r) => [r.id, r]))
  const reserved = await reservedMap(db, workspace, old?.id)
  const previous = new Map(old?.lines.map((line) => [line.variantId, line]))
  return items.map((item): OrderLine => {
    const variant = variants.get(item.variantId)
    if (!variant || !variant.active || !variant.productActive) conflict('A selected product is no longer available. Refresh the catalogue.')
    const available = Math.max(0, variant.stock - (reserved.get(variant.id) ?? 0))
    if (item.quantity > available) conflict(variant.productName + ' (' + variant.size + '): only ' + available + ' available now.')
    const before = previous.get(item.variantId)
    if (before) return { ...before, quantity: item.quantity }
    return {
      variantId: variant.id, quantity: item.quantity, unitPrice: variant.price,
      productName: variant.productName, brand: variant.brand, size: variant.size, condition: variant.condition,
    }
  })
}

async function replaceLines(db: PoolClient, workspace: string, order: string, lines: OrderLine[]) {
  await db.query('DELETE FROM cm_order_lines WHERE workspace_id=$1 AND order_id=$2', [workspace, order])
  for (const line of lines) {
    await db.query(
      'INSERT INTO cm_order_lines(workspace_id,order_id,variant_id,product_name,brand,size,condition,quantity,unit_price) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [workspace, order, line.variantId, line.productName, line.brand, line.size, line.condition, line.quantity, line.unitPrice],
    )
  }
}

export async function createOrder(db: PoolClient, workspace: string, data: OrderData, source: Order['source']) {
  const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM cm_orders WHERE workspace_id=$1', [workspace])
  if (count >= 200) throw new BusinessError(429, 'This sample workspace reached its 200-order limit.')
  const lines = await matchLines(db, workspace, data.items)
  const ref = orderReference()
  const { rows: [row] } = await db.query<OrderRow>(
    'INSERT INTO cm_orders(workspace_id,reference,source,customer_name,delivery_fee,notes,expires_at) ' +
    'VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()+make_interval(mins=>$7)) RETURNING ' + orderColumns,
    [workspace, ref, source, data.customerName, data.deliveryFee, data.notes, settings.reservationMinutes()],
  )
  await replaceLines(db, workspace, row.id, lines)
  await record(db, workspace, 'reservation', 'Order created; stock reserved until the hold expires.', ref)
  return presentOrder(row, lines)
}

export async function editOrder(db: PoolClient, workspace: string, id: string, data: OrderData) {
  const before = await readOrder(db, workspace, id)
  if (before.status !== 'pending') conflict('Only pending orders can be edited.')
  const lines = await matchLines(db, workspace, data.items, before)
  const { rows: [row] } = await db.query<OrderRow>(
    'UPDATE cm_orders SET customer_name=$3,delivery_fee=$4,notes=$5 WHERE workspace_id=$1 AND id=$2 RETURNING ' + orderColumns,
    [workspace, id, data.customerName, data.deliveryFee, data.notes],
  )
  await replaceLines(db, workspace, id, lines)
  await record(db, workspace, 'edit', 'Pending order and its reservation updated.', before.reference)
  return presentOrder(row, lines)
}

export async function transitionOrder(db: PoolClient, workspace: string, id: string, action: z.output<typeof orderAction>['action']) {
  const before = await readOrder(db, workspace, id)
  if (action === 'pay') {
    if (before.status === 'paid' || before.status === 'fulfilled') return before
    if (before.status !== 'pending') conflict('Only a pending, unexpired order can be marked paid.')
    for (const line of before.lines) {
      const { rows: [variant] } = await db.query<{ stock: number }>(
        'UPDATE cm_variants SET stock=stock-$3 WHERE workspace_id=$1 AND id=$2 AND stock>=$3 RETURNING stock',
        [workspace, line.variantId, line.quantity],
      )
      if (!variant) conflict('Stock changed unexpectedly. No payment or deduction was recorded.')
      await record(db, workspace, 'payment', line.productName + ' · ' + line.size + ' marked paid.',
        before.reference, -line.quantity, variant.stock)
    }
    await db.query("UPDATE cm_orders SET status='paid',paid_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2", [workspace, id])
  } else if (action === 'cancel') {
    if (before.status === 'cancelled') return before
    if (before.status !== 'pending') conflict('Only unpaid, pending orders can be cancelled.')
    await db.query("UPDATE cm_orders SET status='cancelled',cancel_reason='merchant' WHERE workspace_id=$1 AND id=$2", [workspace, id])
    await record(db, workspace, 'cancel', 'Unpaid order cancelled; stock was released.', before.reference)
  } else if (action === 'fulfil') {
    if (before.status === 'fulfilled') return before
    if (before.status !== 'paid') conflict('Mark the order paid before fulfilling it.')
    await db.query("UPDATE cm_orders SET status='fulfilled',fulfilled_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2", [workspace, id])
    await record(db, workspace, 'fulfilment', 'Order marked fulfilled.', before.reference)
  }
  return readOrder(db, workspace, id)
}

export async function addProduct(db: PoolClient, workspace: string, data: z.output<typeof productInput>) {
  const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM cm_products WHERE workspace_id=$1', [workspace])
  if (count >= 100) throw new BusinessError(429, 'This workspace allows up to 100 products.')
  const { rows: [p] } = await db.query<{ id: string }>(
    'INSERT INTO cm_products(workspace_id,name,brand,description,family,image) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [workspace, data.name, data.brand, data.description, data.family, data.image ?? null],
  )
  await record(db, workspace, 'product', 'Product added · ' + data.name)
  for (const variant of data.variants) await addVariant(db, workspace, p.id, variant)
  return p
}

export async function editProduct(db: PoolClient, workspace: string, id: string, data: z.output<typeof productEdit>) {
  const { rows: [p] } = await db.query<ProductRow>(
    'SELECT id,name,brand,description,family,image,active FROM cm_products WHERE workspace_id=$1 AND id=$2', [workspace, id],
  )
  if (!p) missing('Product not found.')
  if (data.active === false && p.active) {
    const reserved = await reservedMap(db, workspace)
    const { rows } = await db.query<{ id: string }>('SELECT id FROM cm_variants WHERE workspace_id=$1 AND product_id=$2', [workspace, id])
    if (rows.some((v) => (reserved.get(v.id) ?? 0) > 0)) conflict('This product has an active reservation. Resolve it before archiving.')
  }
  const v = { ...p, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) }
  await db.query('UPDATE cm_products SET name=$3,brand=$4,description=$5,family=$6,image=$7,active=$8 WHERE workspace_id=$1 AND id=$2',
    [workspace, id, v.name, v.brand, v.description, v.family, v.image, v.active])
  await record(db, workspace, 'product', (v.active !== p.active ? (v.active ? 'Product restored · ' : 'Product archived · ') : 'Product updated · ') + v.name)
  return { id }
}

export async function addVariant(db: PoolClient, workspace: string, product: string, data: z.output<typeof variantInput>) {
  const { rows: [p] } = await db.query<{ name: string }>('SELECT name FROM cm_products WHERE workspace_id=$1 AND id=$2', [workspace, product])
  if (!p) missing('Product not found.')
  const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM cm_variants WHERE workspace_id=$1 AND product_id=$2', [workspace, product])
  if (count >= 20) throw new BusinessError(429, 'Each product allows up to 20 variants.')
  const { rows: [v] } = await db.query<{ id: string }>(
    'INSERT INTO cm_variants(workspace_id,product_id,size,condition,price,stock) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [workspace, product, data.size, data.condition, data.price, data.stock],
  )
  await record(db, workspace, 'variant', p.name + ' · ' + data.size + ' added.', undefined, data.stock, data.stock)
  return v
}

async function readVariant(db: PoolClient, workspace: string, id: string) {
  const { rows: [v] } = await db.query<Matched>(
    'SELECT v.id,v.size,v.condition,v.price,v.stock,v.active,p.name AS "productName",p.brand,p.active AS "productActive" ' +
    'FROM cm_variants v JOIN cm_products p ON p.id=v.product_id AND p.workspace_id=v.workspace_id WHERE v.workspace_id=$1 AND v.id=$2',
    [workspace, id],
  )
  if (!v) missing('Variant not found.')
  return v
}

export async function editVariant(db: PoolClient, workspace: string, id: string, data: z.output<typeof variantEdit>) {
  const before = await readVariant(db, workspace, id)
  const v = { ...before, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) }
  const reserved = (await reservedMap(db, workspace)).get(id) ?? 0
  if (v.stock < reserved) conflict('At least ' + reserved + ' units must remain for current reservations.')
  if (reserved && (!v.active || v.size !== before.size || v.condition !== before.condition)) conflict('Resolve active reservations before changing size, type or archive state.')
  await db.query('UPDATE cm_variants SET size=$3,condition=$4,price=$5,stock=$6,active=$7 WHERE workspace_id=$1 AND id=$2',
    [workspace, id, v.size, v.condition, v.price, v.stock, v.active])
  const delta = v.stock - before.stock
  await record(db, workspace, delta ? 'adjustment' : 'variant', before.productName + ' · ' + v.size + ' updated.', undefined, delta || undefined, delta ? v.stock : undefined)
  return { id }
}

export async function restock(db: PoolClient, workspace: string, id: string, data: z.output<typeof restockInput>) {
  const v = await readVariant(db, workspace, id)
  if (v.stock + data.quantity > 1_000_000) conflict('That amount exceeds the sample stock limit.')
  await db.query('UPDATE cm_variants SET stock=stock+$3 WHERE workspace_id=$1 AND id=$2', [workspace, id, data.quantity])
  await record(db, workspace, 'restock', v.productName + ' · ' + v.size + (data.note ? ' · ' + data.note : ''),
    undefined, data.quantity, v.stock + data.quantity)
  return { id }
}

function demoRecipient() {
  const raw = process.env.DEMO_WHATSAPP_NUMBER?.trim().replace(/[\s()-]/g, '').replace(/^\+/, '') ?? ''
  const number = /^0[789]\d{9}$/.test(raw) ? '234' + raw.slice(1) : raw
  return /^234[789]\d{9}$/.test(number) ? number : null
}

export function whatsappDraft(order: Order) {
  const recipient = demoRecipient()
  if (!recipient) return null
  const oneLine = (text: string) => text.replace(/[\r\n\t]+/g, ' ')
  const expires = new Intl.DateTimeFormat(brand.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: brand.timeZone })
    .format(new Date(order.expiresAt))
  const text = [
    '*DEMO ONLY · ' + brand.name + '*', 'This is a sample order. Please do not send any payment.',
    '', '*Order reference:* ' + order.reference, '*Customer label:* ' + oneLine(order.customerName), '',
    ...order.lines.map((line) => '• ' + oneLine(line.productName) + ' (' + oneLine(line.size) + ', ' + conditionLabels[line.condition] + ') ×' + line.quantity + ' — ' + money(line.unitPrice * line.quantity)),
    '', '*Items subtotal:* ' + money(order.subtotal), 'Delivery charge to be agreed separately.',
    'Sample hold expires: ' + expires + ' (' + brand.timeZone + ').',
  ].join('\n')
  return 'https://wa.me/' + recipient + '?text=' + encodeURIComponent(text.toWellFormed())
}
