import { useCallback, useEffect, useState } from 'react';

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined || form ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined || form ? body as undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'We couldn’t reach RentTent. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, res.status >= 500 ? 'Something went wrong on our side. Try again in a minute.' : data?.message ?? 'That didn’t work. Try again.', data?.fields);
  }
  return data as T;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'That didn’t work. Try again.');

/** Loads a page of data. Keeps showing the last answer while a new one loads. */
export function useGet<T>(path: string | null) {
  const [state, setState] = useState<{ path?: string; data?: T; error?: ApiError }>({});
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (path === null) return;
    let live = true;
    api<T>('GET', path).then(
      (data) => { if (live) setState({ path, data }); },
      (error) => { if (live) setState((old) => ({ path, error, data: old.path === path ? old.data : undefined })); },
    );
    return () => { live = false; };
  }, [path, turn]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  return { data: state.data, error: state.path === path ? state.error : undefined, loading: state.path !== path, reload };
}
