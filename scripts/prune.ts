import pg from 'pg'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd(), true)
const connectionString = process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL
if (!connectionString) throw new Error('Set DATABASE_URL to your demo database.')
const client = new pg.Client({ connectionString })
await client.connect()
try {
  const result = await client.query('DELETE FROM cm_sessions WHERE expires_at <= clock_timestamp()')
  console.log('Expired workspaces removed: ' + result.rowCount)
} finally { await client.end() }
