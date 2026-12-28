/** Shared CDN cache headers and runtime limits for Vercel API routes. */

export const FUNCTION_MAX_DURATION = 10;
export const UPSTREAM_TIMEOUT_MS = 8000;

/** Default for cacheable GET API responses: 5 min CDN freshness. */
export const CACHE_OK =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=600';

/** Slightly longer cache for slow-changing feeds. */
export const CACHE_LONG =
  'public, max-age=120, s-maxage=600, stale-while-revalidate=600';

/** Missing configuration stays cacheable so polls do not stampede origin. */
export const CACHE_MISSING =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=3600';

/** Short cache for transient upstream failures. */
export const CACHE_ERROR =
  'public, max-age=15, s-maxage=60, stale-while-revalidate=120';

export const CACHE_NONE = 'private, no-store';

export function withCache(headers, cacheControl = CACHE_OK) {
  return {
    ...headers,
    'Cache-Control': cacheControl,
    'CDN-Cache-Control': cacheControl,
  };
}

export function jsonResponse(body, status, headers, cacheControl = CACHE_OK) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: withCache(
      { 'Content-Type': 'application/json', ...headers },
      cacheControl,
    ),
  });
}
