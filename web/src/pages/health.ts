import type { APIRoute } from 'astro';

// Health-Check für Sliplane
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ status: 'ok' }), { headers: { 'content-type': 'application/json' } });
