import { Pool } from 'pg'
import type { PoolClient } from 'pg'

const runtime = globalThis as typeof globalThis & { commercePool?: Pool }
export class BusinessError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function pool() {
  if (!process.env.DATABASE_URL) throw new BusinessError(503, 'Configure the demo database before trying this workspace.')
  if (!runtime.commercePool) {
    runtime.commercePool = new Pool({
      connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 15000, allowExitOnIdle: true,
    })
    runtime.commercePool.on('error', (error: NodeJS.ErrnoException) => {
      console.error('Demo database background error:', error.code ?? 'unavailable')
    })
  }
  return runtime.commercePool
}

export async function transaction<T>(run: (db: PoolClient) => Promise<T>) {
  const db = await pool().connect()
  try {
    await db.query('BEGIN')
    await db.query("SET LOCAL statement_timeout = '8s'; SET LOCAL lock_timeout = '5s'")
    const value = await run(db)
    await db.query('COMMIT')
    return value
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally { db.release() }
}

function integerSetting(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback
}
export const settings = {
  reservationMinutes: () => integerSetting(process.env.RESERVATION_MINUTES, 30, 1, 120),
  sessionHours: () => integerSetting(process.env.DEMO_SESSION_HOURS, 24, 3, 168),
  maxSessions: () => integerSetting(process.env.DEMO_MAX_ACTIVE_SESSIONS, 200, 1, 1000),
}
