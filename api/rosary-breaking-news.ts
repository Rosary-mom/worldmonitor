// api/rosary-breaking-news.ts
export const config = { runtime: 'edge', maxDuration: 10 };

const CACHE_OK = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
const CACHE_ERROR = 'public, max-age=15, s-maxage=60, stale-while-revalidate=120';

export default async function handler(_req: Request) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET',
    'Content-Type': 'application/json',
  };

  try {
    const res = await fetch(
      'https://raw.githubusercontent.com/Rosary-mom/worldmonitor/main/data/breaking-news.json',
      { signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
    const data = await res.json();

    return new Response(JSON.stringify(data), { 
      status: 200, 
      headers: {
        ...corsHeaders,
        'Cache-Control': CACHE_OK,
        'CDN-Cache-Control': CACHE_OK,
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Feed temporär nicht verfügbar' }), { 
      status: 200, 
      headers: {
        ...corsHeaders,
        'Cache-Control': CACHE_ERROR,
        'CDN-Cache-Control': CACHE_ERROR,
      },
    });
  }
}
