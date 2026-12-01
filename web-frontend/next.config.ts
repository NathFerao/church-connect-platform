import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  async rewrites() {
    return [
      // Android App Links verification file (see src/lib/assetlinks.ts)
      { source: "/.well-known/assetlinks.json", destination: "/app-links/assetlinks" },
    ];
  },
};

export default nextConfig;
