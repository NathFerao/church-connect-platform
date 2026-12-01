import { buildAssetLinks } from '@/lib/assetlinks';

// Served at /.well-known/assetlinks.json through the rewrite in next.config.ts.
// Read env at request time so changing the Vercel env vars takes effect on redeploy.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    buildAssetLinks({
      ANDROID_APP_PACKAGE: process.env.ANDROID_APP_PACKAGE,
      ANDROID_CERT_SHA256: process.env.ANDROID_CERT_SHA256,
    })
  );
}
