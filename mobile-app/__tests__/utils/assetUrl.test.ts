import { assetUrl } from '../../src/utils/assetUrl';
import { API_BASE_URL, API_ORIGIN, getOrigin } from '../../src/services/api';

describe('getOrigin / API_ORIGIN', () => {
  it('strips the /api/v1 path from the API base URL', () => {
    expect(getOrigin('https://host.example.com/api/v1')).toBe('https://host.example.com');
    expect(getOrigin('http://192.168.0.35:5000/api/v1')).toBe('http://192.168.0.35:5000');
    expect(getOrigin('https://host.example.com')).toBe('https://host.example.com');
    expect(getOrigin('/relative/only')).toBe('');
  });

  it('derives API_ORIGIN from API_BASE_URL', () => {
    expect(API_BASE_URL.startsWith(API_ORIGIN)).toBe(true);
    expect(API_ORIGIN).toMatch(/^https?:\/\/[^/]+$/);
    expect(API_BASE_URL.slice(API_ORIGIN.length)).toBe('/api/v1');
  });
});

describe('assetUrl', () => {
  const origin = 'https://church-connect-api.example.com';

  it('prefixes server paths with the API origin', () => {
    expect(assetUrl('/uploads/logos/x.png', origin)).toBe(`${origin}/uploads/logos/x.png`);
    expect(assetUrl('uploads/logos/x.png', origin)).toBe(`${origin}/uploads/logos/x.png`);
    expect(assetUrl('/uploads/logos/x.png', `${origin}/`)).toBe(`${origin}/uploads/logos/x.png`);
  });

  it('defaults to the origin of the configured API base URL', () => {
    expect(assetUrl('/uploads/logos/x.png')).toBe(`${API_ORIGIN}/uploads/logos/x.png`);
  });

  it.each([
    'https://cdn.example.com/logo.png',
    'http://cdn.example.com/logo.png',
    'file:///data/user/0/app/cache/ImagePicker/abc.jpg',
    'content://media/external/images/media/42',
  ])('passes %s through unchanged', (uri) => {
    expect(assetUrl(uri, origin)).toBe(uri);
  });

  it('borrows the API scheme for protocol-relative URLs', () => {
    expect(assetUrl('//cdn.example.com/logo.png', origin)).toBe('https://cdn.example.com/logo.png');
  });

  it.each([null, undefined, '', '   '])('returns null for %p', (value) => {
    expect(assetUrl(value as any, origin)).toBeNull();
  });
});
