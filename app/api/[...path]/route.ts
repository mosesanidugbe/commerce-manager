import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import {
  addProduct, addVariant, catalog, createOrder, dashboard, editOrder, editProduct,
  editVariant, merchantOrderInput, orderAction, productEdit, productInput, publicOrderInput,
  restock, restockInput, transitionOrder, uuid, variantEdit, variantInput, whatsappDraft,
} from '@/lib/commerce'
import { BusinessError, settings } from '@/lib/db'
import { ensureWorkspace, grantMerchant, merchantCookie, withWorkspace, workspaceCookie } from '@/lib/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ path: string[] }> }
const noStore = { 'Cache-Control': 'no-store, max-age=0' }
const ok = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore })

function setToken(response: NextResponse, request: NextRequest, name: string, value: string) {
  const secure = request.nextUrl.protocol === 'https:' ||
    (process.env.NODE_ENV === 'production' && !['localhost', '127.0.0.1', '::1', '[::1]'].includes(request.nextUrl.hostname))
  response.cookies.set(name, value, {
    httpOnly: true, sameSite: 'strict', secure,
    maxAge: settings.sessionHours() * 3600, path: '/',
  })
}

async function data(request: NextRequest) {
  const origin = request.headers.get('origin')
  const expected = process.env.APP_ORIGIN || request.nextUrl.origin
  if (request.headers.get('x-commerce-request') !== '1' || (origin !== null && origin !== expected) ||
    request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new BusinessError(403, 'Use this demo’s own form to make changes.')
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))
    throw new BusinessError(415, 'Send JSON for this request.')
  const reader = request.body?.getReader()
  if (!reader) return {}
  let size = 0
  let raw = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > 32_768) {
        await reader.cancel()
        throw new BusinessError(413, 'This request is too large.')
      }
      raw += decoder.decode(value, { stream: true })
    }
    return raw ? JSON.parse(raw + decoder.decode()) as unknown : {}
  } catch (error) {
    if (error instanceof BusinessError) throw error
    throw new BusinessError(400, 'This request does not contain valid JSON.')
  }
}

async function handle(request: NextRequest, context: Context) {
  try {
    const { path } = await context.params
    const key = path.join('/')
    const method = request.method
    const workspace = request.cookies.get(workspaceCookie)?.value
    const merchant = request.cookies.get(merchantCookie)?.value

    if (method === 'GET') {
      if (key === 'catalog') return ok(await withWorkspace(workspace, merchant, false, catalog))
      if (key === 'merchant') return ok(await withWorkspace(workspace, merchant, true, dashboard))
      return ok({ error: 'Not found.' }, 404)
    }

    const body = await data(request)
    if (method === 'POST' && key === 'session') {
      const result = await ensureWorkspace(workspace)
      const response = ok({ ready: true })
      if (result.token) setToken(response, request, workspaceCookie, result.token)
      return response
    }
    if (method === 'POST' && key === 'merchant/access') {
      const result = await grantMerchant(workspace, merchant)
      const response = ok({ ready: true })
      if (result.token) setToken(response, request, merchantCookie, result.token)
      return response
    }
    if (method === 'POST' && key === 'orders') {
      const input = publicOrderInput.parse(body)
      const order = await withWorkspace(workspace, merchant, false, (db, id) =>
        createOrder(db, id, { ...input, customerName: input.customerName || 'Demo guest', deliveryFee: 0, notes: '' }, 'storefront'))
      return ok({ order, whatsappUrl: whatsappDraft(order) }, 201)
    }
    if (path[0] !== 'merchant') return ok({ error: 'Not found.' }, 404)
    return await withWorkspace(workspace, merchant, true, async (db, ws) => {
      if (method === 'POST' && key === 'merchant/orders') {
        return ok({ order: await createOrder(db, ws, merchantOrderInput.parse(body), 'merchant') }, 201)
      }
      if (method === 'PATCH' && path[1] === 'orders' && path.length === 3) {
        return ok({ order: await editOrder(db, ws, uuid.parse(path[2]), merchantOrderInput.parse(body)) })
      }
      if (method === 'POST' && path[1] === 'orders' && path[3] === 'action' && path.length === 4) {
        return ok({ order: await transitionOrder(db, ws, uuid.parse(path[2]), orderAction.parse(body).action) })
      }
      if (method === 'POST' && key === 'merchant/products') {
        return ok(await addProduct(db, ws, productInput.parse(body)), 201)
      }
      if (method === 'PATCH' && path[1] === 'products' && path.length === 3) {
        return ok(await editProduct(db, ws, uuid.parse(path[2]), productEdit.parse(body)))
      }
      if (method === 'POST' && path[1] === 'products' && path[3] === 'variants' && path.length === 4) {
        return ok(await addVariant(db, ws, uuid.parse(path[2]), variantInput.parse(body)), 201)
      }
      if (method === 'PATCH' && path[1] === 'variants' && path.length === 3) {
        return ok(await editVariant(db, ws, uuid.parse(path[2]), variantEdit.parse(body)))
      }
      if (method === 'POST' && path[1] === 'variants' && path[3] === 'restock' && path.length === 4) {
        return ok(await restock(db, ws, uuid.parse(path[2]), restockInput.parse(body)))
      }
      return ok({ error: 'Not found.' }, 404)
    })
  } catch (error) {
    if (error instanceof BusinessError) return ok({ error: error.message }, error.status)
    if (error instanceof ZodError) {
      const issue = error.issues[0]
      const hint = issue.path.join('.')
      return ok({ error: (hint ? hint + ': ' : '') + issue.message }, 400)
    }
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : 'unknown'
    console.error('Demo API request failed:', code)
    if (code === '55P03' || code === '57014') return ok({ error: 'The demo is busy. Please retry in a moment.' }, 503)
    return ok({ error: 'The demo database is unavailable. Check its setup and try again.' }, 503)
  }
}

export const GET = handle
export const POST = handle
export const PATCH = handle
