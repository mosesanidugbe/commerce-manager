import type { PoolClient } from 'pg'
import type { Condition } from './contracts'
import { settings } from './db'
import { brand } from './config'

type Seed = {
  file: string; name: string; brand: string; family: string; description: string
  variants: [size: string, condition: Condition, price: number, stock: number][]
}
export const seedProducts: Seed[] = [
  { file: 'weft-starter-kit', name: 'Weft Starter Kit', brand: brand.name, family: 'Kits', description: 'A small loom, a wooden comb and yarn for a first woven piece.', variants: [['Mini', 'new', 14500, 1], ['Standard', 'new', 24000, 6]] },
  { file: 'field-shears', name: 'Field Shears', brand: brand.name, family: 'Tools', description: 'Precise, weighty scissors with an easy-grip finish for cutting thread or fabric.', variants: [['5 inch', 'new', 14500, 7], ['8 inch', 'new', 20500, 4]] },
  { file: 'clay-thread-set', name: 'Clay Thread Set', brand: brand.name, family: 'Materials', description: 'Soft cotton thread in terracotta, sand and smoky rose.', variants: [['Set of 3', 'new', 8500, 9], ['Set of 6', 'new', 14500, 5]] },
  { file: 'loop-hoop', name: 'Loop Hoop', brand: brand.name, family: 'Tools', description: 'A smooth wooden embroidery hoop with an adjustable screw.', variants: [['15 cm', 'new', 6600, 4], ['20 cm', 'new', 9800, 2]] },
  { file: 'thread-sampler', name: 'Thread Sampler', brand: brand.name, family: 'Materials', description: 'A pocket-sized card of cotton colour samples to try before choosing a full spool.', variants: [['Warm edit', 'decant', 3500, 12], ['Cool edit', 'decant', 3500, 6]] },
  { file: 'reclaimed-shuttle', name: 'Reclaimed Shuttle', brand: brand.name, family: 'Tools', description: 'A polished shuttle cut from reclaimed hardwood for small weaving projects.', variants: [['24 cm', 'pre-loved', 9200, 3]] },
  { file: 'moss-ribbon', name: 'Moss Ribbon', brand: brand.name, family: 'Materials', description: 'Soft woven ribbon in a deep moss shade with a neatly finished edge.', variants: [['3 metre roll', 'new', 4500, 0]] },
  { file: 'stitch-notebook', name: 'Stitch Notebook', brand: brand.name, family: 'Studio', description: 'A lay-flat grid notebook for stitch counts, sketches and experiments.', variants: [['A5', 'new', 7700, 8], ['A6', 'new', 5400, 3]] },
]

export async function seedWorkspace(db: PoolClient, workspace: string, code: () => string) {
  const samples = []
  for (const product of seedProducts) {
    const { rows: [p] } = await db.query<{ id: string }>(
      'INSERT INTO cm_products(workspace_id,name,brand,description,family,image) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
      [workspace, product.name, product.brand, product.description, product.family, '/products/' + product.file + '.svg'],
    )
    for (const [size, condition, price, stock] of product.variants) {
      const { rows: [v] } = await db.query<{ id: string }>(
        'INSERT INTO cm_variants(workspace_id,product_id,size,condition,price,stock) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
        [workspace, p.id, size, condition, price, stock],
      )
      samples.push({ ...product, id: v.id, size, condition, price, stock })
    }
  }
  for (const [status, name, variant, fee] of [
    ['paid', 'Demo Client A', samples.find((v) => v.file === 'field-shears' && v.condition === 'new')!, 4500],
    ['pending', 'Demo Client B', samples.find((v) => v.file === 'loop-hoop')!, 0],
    ['fulfilled', 'Demo Client C', samples.find((v) => v.file === 'reclaimed-shuttle' && v.condition === 'pre-loved')!, 6000],
  ] as const) {
    const ref = code()
    const { rows: [order] } = await db.query<{ id: string }>(
      "INSERT INTO cm_orders(workspace_id,reference,status,source,customer_name,delivery_fee,expires_at,paid_at,fulfilled_at) VALUES($1,$2,$3,'merchant',$4,$5,clock_timestamp()+make_interval(mins=>$6),CASE WHEN $3 IN ('paid','fulfilled') THEN now() ELSE NULL END,CASE WHEN $3='fulfilled' THEN now() ELSE NULL END) RETURNING id",
      [workspace, ref, status, name, fee, settings.reservationMinutes()],
    )
    await db.query(
      'INSERT INTO cm_order_lines(workspace_id,order_id,variant_id,product_name,brand,size,condition,quantity,unit_price) VALUES($1,$2,$3,$4,$5,$6,$7,1,$8)',
      [workspace, order.id, variant.id, variant.name, variant.brand, variant.size, variant.condition, variant.price],
    )
    if (status !== 'pending') {
      await db.query(
        "INSERT INTO cm_history(workspace_id,kind,description,reference,delta,resulting_stock) VALUES($1,'payment',$2,$3,-1,$4)",
        [workspace, 'Sample sale · ' + variant.name + ' ' + variant.size, ref, variant.stock],
      )
    }
  }
  await db.query("INSERT INTO cm_history(workspace_id,kind,description) VALUES($1,'setup','Private workspace opened with sample inventory.')", [workspace])
}
