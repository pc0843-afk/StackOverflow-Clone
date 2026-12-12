const DEVICE_ID_KEY = 'so_community_device_id';

export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

let onSessionExpiredCallback: ((msg: string) => void) | null = null;

export function setSessionExpiredHandler(cb: (msg: string) => void) {
  onSessionExpiredCallback = cb;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('x-device-id', getDeviceId());

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    if (
      res.status === 401 &&
      (data?.code === 'SESSION_EXPIRED' || data?.code === 'SESSION_REVOKED') &&
      onSessionExpiredCallback
    ) {
      onSessionExpiredCallback(data?.error || 'Your session is no longer active.');
    }
    throw new ApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      data?.code,
      data || undefined
    );
  }

  return data as T;
}
