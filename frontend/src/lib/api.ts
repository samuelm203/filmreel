export class ApiError extends Error {
  readonly status: number
  /** Seconds to wait before trying again, if the server asked for that. */
  readonly retryAfter: number | null

  constructor(response: Response) {
    super(`Request failed with status ${response.status}`)
    this.status = response.status
    this.retryAfter = Number(response.headers.get('Retry-After')) || null
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(response)
  return response
}

function withJson(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export const getSession = async (): Promise<{ owner: boolean }> => (await request('/session')).json()

export const login = (password: string) => request('/login', withJson('POST', { password }))

export const logout = () => request('/logout', { method: 'POST' })
