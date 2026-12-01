import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts', '@supabase/supabase-js', 'qrcode'],
    serverActions: {
      bodySizeLimit: '4mb',
      allowedOrigins: [
        'localhost:3000',
        '127.0.0.1:3000',
        'localhost',
        '127.0.0.1',
        '*.vercel.app',
        '*.devtunnels.ms',
        '*.inc1.devtunnels.ms',
        'llgg7bq0-3000.inc1.devtunnels.ms',
      ],
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
