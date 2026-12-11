import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import { BusinessError, settings, transaction } from './db'
import { seedWorkspace } from './seed'
import { productBrand } from './config'

export const workspaceCookie = 'orderfen_workspace'
export const merchantCookie = 'orderfen_merchant'
export const isToken = (token?: string): token is string => typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const newToken = () => randomBytes(32).toString('hex')
export const orderReference = () => productBrand.referencePrefix + '-' + randomBytes(7).toString('hex').toUpperCase()

export async function ensureWorkspace(token?: string) {
  return transaction(async (db) => {
    if (isToken(token)) {
      const existing = await db.query('SELECT 1 FROM cm_sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()', [hash(token)])
      if (existing.rowCount) return { token: null }
    }
    // The quota and seeding are one transaction, including concurrent requests.
    await db.query('SELECT pg_advisory_xact_lock(83691743)')
    await db.query('DELETE FROM cm_sessions WHERE expires_at<=clock_timestamp()')
    const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM cm_sessions')
    if (count >= settings.maxSessions()) throw new BusinessError(503, 'The demo is at capacity. Try again later.')
    const raw = newToken()
    const { rows: [row] } = await db.query<{ id: string }>(
      'INSERT INTO cm_sessions(token_hash,expires_at) VALUES($1,clock_timestamp()+make_interval(hours=>$2)) RETURNING id',
      [hash(raw), settings.sessionHours()],
    )
    await seedWorkspace(db, row.id, orderReference)
    return { token: raw }
  })
}

async function expireOrders(db: PoolClient, id: string) {
  await db.query(
    "WITH expired AS (UPDATE cm_orders SET status='cancelled',cancel_reason='expired' WHERE workspace_id=$1 AND status='pending' AND expires_at<=clock_timestamp() RETURNING reference) " +
    "INSERT INTO cm_history(workspace_id,kind,description,reference) SELECT $1,'expiry','Reservation expired; stock was released.',reference FROM expired",
    [id],
  )
}

export async function withWorkspace<T>(token: string | undefined, merchant: string | undefined,
  requireMerchant: boolean, use: (db: PoolClient, workspace: string) => Promise<T>) {
  if (!isToken(token)) throw new BusinessError(401, 'Open the demo workspace first.')
  return transaction(async (db) => {
    // One row lock serializes order + inventory transactions within this sandbox,
    // while unrelated sandboxes can operate concurrently.
    const { rows: [row] } = await db.query<{ id: string; merchant_hash: string | null; expires_at: Date }>(
      'SELECT id,merchant_hash,expires_at FROM cm_sessions WHERE token_hash=$1 FOR UPDATE', [hash(token)],
    )
    if (!row || row.expires_at.getTime() <= Date.now()) throw new BusinessError(401, 'This sample workspace expired. Reload to start fresh.')
    if (requireMerchant && (!row.merchant_hash || !isToken(merchant) ||
      !timingSafeEqual(Buffer.from(row.merchant_hash, 'hex'), Buffer.from(hash(merchant), 'hex')))) {
      throw new BusinessError(403, 'Enter your merchant sandbox first.')
    }
    await expireOrders(db, row.id)
    return use(db, row.id)
  })
}

export async function grantMerchant(token?: string, merchant?: string) {
  return withWorkspace(token, undefined, false, async (db, workspace) => {
    if (isToken(merchant)) {
      const r = await db.query('SELECT 1 FROM cm_sessions WHERE id=$1 AND merchant_hash=$2', [workspace, hash(merchant)])
      if (r.rowCount) return { token: null }
    }
    const raw = newToken()
    await db.query('UPDATE cm_sessions SET merchant_hash=$2 WHERE id=$1', [workspace, hash(raw)])
    return { token: raw }
  })
}
