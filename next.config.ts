import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Las fotos se achican en el navegador (~300 KB) antes de subirse; 3 MB deja margen.
    serverActions: { bodySizeLimit: '3mb' },
  },
};

export default nextConfig;
