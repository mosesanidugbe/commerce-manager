import { readFile } from 'node:fs/promises'
import pg from 'pg'
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd(), true)
const connectionString = process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL
if (!connectionString) throw new Error('Set DATABASE_URL (or DATABASE_DIRECT_URL) to your disposable demo database.')
const client = new pg.Client({ connectionString })
await client.connect()
try {
  await client.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'))
  console.log('Demo database schema is ready.')
} finally { await client.end() }
