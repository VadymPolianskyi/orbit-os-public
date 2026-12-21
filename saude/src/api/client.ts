// Typed fetch to the Saúde server, always same-origin (/api is proxied by Vite).
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // non-JSON body (e.g. a proxy error page)
  }
  if (!res.ok) {
    const err = json as { error?: string; code?: string } | undefined;
    throw new ApiError(err?.error || `HTTP ${res.status}`, res.status, err?.code);
  }
  return json as T;
}

export const photoUrl = (id: string) => `/api/photos/${id}`;
export const documentFileUrl = (docId: string, n: number, download = false) => `/api/documents/${docId}/files/${n}${download ? '?download=1' : ''}`;
