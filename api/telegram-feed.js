// Telegram feed proxy (web)
// Fetches Telegram Early Signals from the Railway relay (stateful MTProto lives there).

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
  const cors = getCorsHeaders(req, 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  if (isDisallowedOrigin(req)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, cors, CACHE_ERROR);
  }

  let relay = process.env.WS_RELAY_URL;
  if (!relay) {
    return jsonResponse({
      items: [],
      messages: [],
      configured: false,
      error: 'WS_RELAY_URL not configured',
    }, 200, cors, CACHE_MISSING);
  }

  // Guard: WS_RELAY_URL should be HTTP(S) for server-side fetches.
  // If someone accidentally sets a ws:// or wss:// URL, normalize it.
  if (relay.startsWith('wss://')) relay = relay.replace('wss://', 'https://');
  if (relay.startsWith('ws://')) relay = relay.replace('ws://', 'http://');

  const url = new URL(req.url);
  const limit = Math.max(1, Math.min(200, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
  const topic = (url.searchParams.get('topic') || '').trim();
  const channel = (url.searchParams.get('channel') || '').trim();

  const relayUrl = new URL('/telegram/feed', relay);
  relayUrl.searchParams.set('limit', String(limit));
  if (topic) relayUrl.searchParams.set('topic', topic);
  if (channel) relayUrl.searchParams.set('channel', channel);

  try {
    const res = await fetchWithTimeout(relayUrl.toString(), {
      headers: { 'Accept': 'application/json' },
    }, UPSTREAM_TIMEOUT_MS);

    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: withCache({
        'Content-Type': res.headers.get('content-type') || 'application/json',
        ...cors,
      }, res.ok ? CACHE_OK : CACHE_ERROR),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isAbort = err && (err.name === 'AbortError' || /aborted/i.test(msg));
    return jsonResponse({
      error: isAbort ? 'Telegram relay request timed out' : 'Telegram relay fetch failed',
    }, isAbort ? 504 : 502, cors, CACHE_ERROR);
  }
}
