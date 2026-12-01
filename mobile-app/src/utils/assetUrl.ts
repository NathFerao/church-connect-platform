import { API_ORIGIN } from '../services/api';

/**
 * Turns an asset reference from the API into something `<Image source={{ uri }}>` can load.
 *
 * The backend returns uploads as server paths such as `/uploads/logos/x.png`, which have no
 * host. Those are resolved against the API's origin (`https://host` for `https://host/api/v1`).
 * Anything that already carries a scheme (http/https, or a local `file://` / `content://` URI
 * such as a freshly picked image) is passed through unchanged. Empty values become null.
 */
export function assetUrl(path: string | null | undefined, origin: string = API_ORIGIN): string | null {
  const value = path?.trim();
  if (!value) return null;
  // Already absolute: http(s)://, file://, content://, data:, etc.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  // Protocol-relative (//host/x.png): borrow the API's scheme.
  if (value.startsWith('//')) {
    const scheme = origin.match(/^[a-z][a-z0-9+.-]*:/i)?.[0] ?? 'https:';
    return `${scheme}${value}`;
  }
  const base = origin.replace(/\/+$/, '');
  return `${base}${value.startsWith('/') ? '' : '/'}${value}`;
}
