export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

type Options = { method?: string; body?: unknown; signal?: AbortSignal }
export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Commerce-Request': '1' },
    cache: 'no-store',
    signal: options.signal,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const json = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, json?.error ?? 'Something went wrong. Please try again.')
  return json as T
}

let creating: Promise<{ ready: boolean }> | undefined
export function ensureSession() {
  if (!creating) creating = api<{ ready: boolean }>('/api/session', { method: 'POST', body: {} })
    .finally(() => { creating = undefined })
  return creating
}
