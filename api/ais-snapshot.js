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

const EMPTY_SNAPSHOT = {
  sequence: 0,
  status: { connected: false, vessels: 0, messages: 0 },
  disruptions: [],
  density: [],
  candidateReports: [],
  configured: false,
};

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
    // 200 + empty snapshot is CDN-cacheable; 503 is not cached by Vercel.
    return jsonResponse(
      { ...EMPTY_SNAPSHOT, error: 'WS_RELAY_URL is not configured' },
      200,
      corsHeaders,
      CACHE_MISSING,
    );
  }

  try {
    const requestUrl = new URL(req.url);
    const relayUrl = `${relayBaseUrl}/ais/snapshot${requestUrl.search || ''}`;
    const response = await fetchWithTimeout(relayUrl, {
      headers: getRelayHeaders({ Accept: 'application/json' }),
    }, UPSTREAM_TIMEOUT_MS);

    const body = await response.text();
    const headers = withCache({
      'Content-Type': response.headers.get('content-type') || 'application/json',
      ...corsHeaders,
    }, response.ok ? CACHE_OK : CACHE_ERROR);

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
