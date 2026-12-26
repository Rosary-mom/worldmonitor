import { isDesktopRuntime } from './runtime';

/**
 * Production browser build served by the hosted site.
 * The desktop app keeps its local sidecar and is unchanged.
 */
export function isHostedStaticSite(): boolean {
  return import.meta.env.PROD && !isDesktopRuntime();
}

function requestUrl(input: RequestInfo | URL): URL | null {
  try {
    const raw = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
    return new URL(raw, window.location.origin);
  } catch {
    return null;
  }
}

/** Same-origin paths that would invoke a hosted function or an edge rewrite. */
export function isHostedFunctionPath(pathname: string): boolean {
  return pathname === '/api'
    || pathname.startsWith('/api/')
    || pathname === '/ingest'
    || pathname.startsWith('/ingest/')
    || pathname === '/rss'
    || pathname.startsWith('/rss/');
}

/**
 * Answer /api, /ingest, and /rss in the page so the hosted build never
 * opens those paths. Static files such as /data and /rosary-atlas still load.
 */
export function installHostedStaticFetchGate(): void {
  if (!isHostedStaticSite() || typeof window === 'undefined') return;
  const flag = '__wmStaticFetchGate';
  const win = window as unknown as Record<string, unknown>;
  if (win[flag]) return;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = requestUrl(input);
    if (url && url.origin === window.location.origin && isHostedFunctionPath(url.pathname)) {
      return Promise.resolve(new Response(null, { status: 204, statusText: 'static' }));
    }
    return nativeFetch(input, init);
  };
  win[flag] = true;
}
