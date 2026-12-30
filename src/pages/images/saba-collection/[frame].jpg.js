import { stillPreviews } from '../../../lib/saba-collection.mjs';

export function getStaticPaths() {
  return [...stillPreviews.keys()].map(name => ({ params: { frame: name.slice(0, -4) } }));
}

export function GET({ params }) {
  const body = stillPreviews.get(`${params.frame}.jpg`);
  if (!body) throw new Error(`Missing still: ${params.frame}`);
  return new Response(body, { headers: { 'Content-Type': 'image/jpeg' } });
}