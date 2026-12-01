/**
 * Turns a path the API returns for an uploaded file (e.g. "/uploads/logos/x.png")
 * into a full URL on the API's host. Absolute URLs are returned unchanged.
 *
 * The host comes from NEXT_PUBLIC_API_BASE (which ends in /api/v1), so it
 * follows whichever backend the app is talking to.
 */
export function assetUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;

  const apiBase = process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:5000/api/v1';
  const origin = new URL(apiBase).origin;
  return `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
}
