/**
 * Builds the Digital Asset Links statement Android reads from
 * https://<site>/.well-known/assetlinks.json to verify that the Church Connect
 * app may open this site's links (used for password-reset links).
 *
 * Configured with server-side env vars (no rebuild of the app needed):
 *   ANDROID_APP_PACKAGE      the app's package name (default com.yourcompany.churchconnect)
 *   ANDROID_CERT_SHA256      comma-separated SHA-256 signing-certificate fingerprints,
 *                            e.g. "AB:CD:...:EF". Get them with `npx eas-cli credentials`.
 *
 * With no fingerprints set it returns [], so links simply open in the browser.
 */
export const DEFAULT_ANDROID_PACKAGE = 'com.yourcompany.churchconnect';

export interface AssetLinkStatement {
  relation: string[];
  target: { namespace: 'android_app'; package_name: string; sha256_cert_fingerprints: string[] };
}

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function buildAssetLinks(env: {
  ANDROID_APP_PACKAGE?: string;
  ANDROID_CERT_SHA256?: string;
}): AssetLinkStatement[] {
  const fingerprints = (env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((f) => f.trim().toUpperCase())
    .filter((f) => FINGERPRINT.test(f));

  if (fingerprints.length === 0) return [];

  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: env.ANDROID_APP_PACKAGE?.trim() || DEFAULT_ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
