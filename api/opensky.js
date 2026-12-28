import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';
import {
  CACHE_ERROR,
  CACHE_MISSING,
  CACHE_OK,
  UPSTREAM_TIMEOUT_MS,
  jsonResponse,
  withCache,
} from './_cache.js';

export const config = { runtime: 'edge', maxDuration: 10 };

function getRelayBaseUrl() {
  const relayUrl = process.env.WS_RELAY_URL;
  if (!relayUrl) return null;
  return relayUrl.replace('wss://', 'https://').replace('ws://', 'http://').replace(/\/$/, '');
}

function getRelayHeaders(baseHeaders = {}) {
  const headers = { ...baseHeaders };
  const relaySecret = process.env.RELAY_SHARED_SECRET || '';
  if (relaySecret) {
    const relayHeader = (process.env.RELAY_AUTH_HEADER || 'x-relay-key').toLowerCase();
    headers[relayHeader] = relaySecret;
    headers.Authorization = `Bearer ${relaySecret}`;
  }
  return headers;
}

async function fetchWithTimeout(url, options, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req) {
  const corsHeaders = getCorsHeaders(req, 'GET, OPTIONS');

  if (isDisallowedOrigin(req)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, corsHeaders, CACHE_ERROR);
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders, CACHE_ERROR);
  }

  const relayBaseUrl = getRelayBaseUrl();
  if (!relayBaseUrl) {
    return jsonResponse({
      time: Math.floor(Date.now() / 1000),
      states: [],
      configured: false,
      error: 'WS_RELAY_URL is not configured',
    }, 200, corsHeaders, CACHE_MISSING);
  }

  try {
    const requestUrl = new URL(req.url);
    const relayUrl = `${relayBaseUrl}/opensky${requestUrl.search || ''}`;
    const response = await fetchWithTimeout(relayUrl, {
      headers: getRelayHeaders({ Accept: 'application/json' }),
    });

    const body = await response.text();
    const headers = withCache({
      'Content-Type': response.headers.get('content-type') || 'application/json',
      ...corsHeaders,
    }, response.ok ? CACHE_OK : CACHE_ERROR);
    const xCache = response.headers.get('x-cache');
    if (xCache) headers['X-Cache'] = xCache;

    return new Response(body, {
      status: response.status,
      headers,
    });
  } catch (error) {
    const isTimeout = error?.name === 'AbortError';
    return jsonResponse({
      error: isTimeout ? 'Relay timeout' : 'Relay request failed',
      details: error?.message || String(error),
    }, isTimeout ? 504 : 502, corsHeaders, CACHE_ERROR);
  }
}
