import { useCallback, useEffect, useState } from 'react';
import { onChange } from './live';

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

/** Loads a page of data. Keeps showing the last answer while a new one loads. With `live`, it updates by itself when something changes. */
export function useGet<T>(path: string | null, live = false) {
  const [state, setState] = useState<{ path?: string; data?: T; error?: ApiError }>({});
  const [turn, setTurn] = useState({ quiet: false });
  useEffect(() => {
    if (path === null) return;
    let current = true;
    api<T>('GET', path).then(
      (data) => { if (current) setState({ path, data }); },
      (error: ApiError) => {
        if (!current) return;
        setState((old) => {
          const had = old.path === path && old.data !== undefined;
          // A background update that fails shouldn't take away what someone is reading, unless it's no longer theirs to see.
          return turn.quiet && had && error.status !== 401 && error.status !== 404 ? old : { path, error, data: had ? old.data : undefined };
        });
      },
    );
    return () => { current = false; };
  }, [path, turn]);
  const reload = useCallback(() => setTurn({ quiet: false }), []);
  useEffect(() => (live ? onChange(() => setTurn({ quiet: true })) : undefined), [live]);
  return { data: state.data, error: state.path === path ? state.error : undefined, loading: state.path !== path, reload };
}
