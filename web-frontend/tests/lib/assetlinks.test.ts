import { describe, expect, it } from 'vitest';
import { buildAssetLinks, DEFAULT_ANDROID_PACKAGE } from '@/lib/assetlinks';
import { GET } from '@/app/app-links/assetlinks/route';

const FP1 = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase().padStart(2, '0')).join(':');
const FP2 = Array.from({ length: 32 }, () => 'AB').join(':');

describe('buildAssetLinks', () => {
  it('returns [] when no fingerprint is configured, so links fall back to the browser', () => {
    expect(buildAssetLinks({})).toEqual([]);
    expect(buildAssetLinks({ ANDROID_CERT_SHA256: '' })).toEqual([]);
  });

  it('builds a handle_all_urls statement for the default package', () => {
    expect(buildAssetLinks({ ANDROID_CERT_SHA256: FP1 })).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: DEFAULT_ANDROID_PACKAGE, sha256_cert_fingerprints: [FP1] },
      },
    ]);
  });

  it('accepts several comma-separated fingerprints, trims and upper-cases them', () => {
    const [stmt] = buildAssetLinks({ ANDROID_CERT_SHA256: ` ${FP1.toLowerCase()} , ${FP2}` });
    expect(stmt.target.sha256_cert_fingerprints).toEqual([FP1, FP2]);
  });

  it('drops values that are not SHA-256 fingerprints', () => {
    const [stmt] = buildAssetLinks({ ANDROID_CERT_SHA256: `nope,${FP2},AB:CD` });
    expect(stmt.target.sha256_cert_fingerprints).toEqual([FP2]);
  });

  it('uses ANDROID_APP_PACKAGE when set', () => {
    const [stmt] = buildAssetLinks({ ANDROID_APP_PACKAGE: 'org.example.app', ANDROID_CERT_SHA256: FP1 });
    expect(stmt.target.package_name).toBe('org.example.app');
  });
});

describe('GET /.well-known/assetlinks.json (route handler)', () => {
  it('serves JSON built from the env vars', async () => {
    process.env.ANDROID_CERT_SHA256 = FP2;
    try {
      const res = GET();
      expect(res.headers.get('content-type')).toContain('application/json');
      const body = await res.json();
      expect(body[0].target.sha256_cert_fingerprints).toEqual([FP2]);
    } finally {
      delete process.env.ANDROID_CERT_SHA256;
    }
  });
});
