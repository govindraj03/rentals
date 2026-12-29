const listeners = new Set<() => void>();
let source: EventSource | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

/** A short random wait, so a hundred open pages don't all ask in the same instant. */
function tell() {
  timer ??= setTimeout(() => { timer = undefined; for (const l of listeners) l(); }, Math.random() * 300);
}
function sync() {
  const wanted = listeners.size > 0 && document.visibilityState === 'visible';
  if (wanted && !source && typeof EventSource !== 'undefined') {
    let opened = false;
    source = new EventSource('/api/live');
    source.addEventListener('change', tell);
    // After a dropped connection, something may have changed while we weren't listening.
    source.addEventListener('open', () => { if (opened) tell(); opened = true; });
    // The browser reconnects by itself after a drop, but not after a refusal. Then check every 30 seconds instead.
    source.addEventListener('error', () => {
      if (source?.readyState !== EventSource.CLOSED) return;
      source = undefined;
      clearTimeout(retry);
      retry = setTimeout(() => { if (listeners.size) { tell(); sync(); } }, 30_000);
    });
  } else if (!wanted) {
    clearTimeout(retry);
    source?.close();
    source = undefined;
  }
}
// Hidden tabs stop listening, then catch up when someone comes back to them.
document.addEventListener('visibilitychange', () => { sync(); if (document.visibilityState === 'visible') tell(); });

/** Calls back whenever beds, prices or visits may have changed. Returns a function that stops it. */
export function onChange(listener: () => void) {
  listeners.add(listener);
  sync();
  return () => { listeners.delete(listener); sync(); };
}

/** After logging in or out, so messages meant for one person reach the right one. */
export function reconnect() {
  source?.close();
  source = undefined;
  sync();
}
