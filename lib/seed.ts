import type { PoolClient } from 'pg'
import type { Condition } from './contracts'
import { settings } from './db'

type Seed = {
  file: string; name: string; brand: string; family: string; description: string
  variants: [size: string, condition: Condition, price: number, stock: number][]
}
export const seedProducts: Seed[] = [
  { file: 'mango-aoud', name: 'Mango Aoud', brand: 'Gritti', family: 'Oud & Oriental', description: 'Juicy mango over smooth oud and warm woods.', variants: [['100ml', 'pre-loved', 150000, 1], ['5ml', 'decant', 18000, 8]] },
  { file: 'ani', name: 'Ani', brand: 'Nishane', family: 'Spicy', description: 'A full-bodied vanilla with bright spice and warm resin.', variants: [['100ml', 'pre-loved', 180000, 3], ['10ml', 'decant', 28000, 6]] },
  { file: 'gris-charnel', name: 'Gris Charnel', brand: 'BDK Parfums', family: 'Woody', description: 'Creamy fig, soft spice and sandalwood.', variants: [['100ml', 'new', 250000, 5], ['5ml', 'decant', 22000, 7]] },
  { file: 'tempt-me-not', name: 'Tempt Me Not', brand: 'Navitus Parfums', family: 'Floral', description: 'Velvety florals with a creamy sweetness and warm woods.', variants: [['100ml', 'pre-loved', 180000, 2]] },
  { file: 'vivamor', name: 'Vivamor', brand: 'Vivamor', family: 'Fresh & Citrus', description: 'A collector’s pre-loved bottle, shown here as a sample listing.', variants: [['100ml', 'pre-loved', 140000, 2]] },
  { file: 'bravi', name: 'Bravi', brand: 'Thameen London', family: 'Woody', description: 'A rich woody profile with an elegant character.', variants: [['100ml', 'pre-loved', 200000, 4], ['5ml', 'decant', 20000, 1]] },
  { file: 'lipstick-rose', name: 'Lipstick Rose', brand: 'Frédéric Malle', family: 'Floral', description: 'Vintage rose with a soft, powdery finish.', variants: [['50ml', 'new', 420000, 0]] },
  { file: 'blanche-bete', name: 'Blanche Bête', brand: 'Liquides Imaginaires', family: 'Musky', description: 'Milky vanilla and coconut wrapped in soft musk and floral notes.', variants: [['100ml', 'pre-loved', 145000, 3], ['5ml', 'decant', 19000, 6]] },
]

export async function seedWorkspace(db: PoolClient, workspace: string, code: () => string) {
  const samples = []
  for (const product of seedProducts) {
    const { rows: [p] } = await db.query<{ id: string }>(
      'INSERT INTO cm_products(workspace_id,name,brand,description,family,image) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
      [workspace, product.name, product.brand, product.description, product.family, '/bottles/' + product.file + '.svg'],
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
    ['paid', 'Demo Client A', samples.find((v) => v.file === 'gris-charnel' && v.condition === 'new')!, 4500],
    ['pending', 'Demo Client B', samples.find((v) => v.file === 'tempt-me-not')!, 0],
    ['fulfilled', 'Demo Client C', samples.find((v) => v.file === 'blanche-bete' && v.condition === 'pre-loved')!, 6000],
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
