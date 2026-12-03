import type { NextConfig } from "next";

// Every page is per-user and must show live EET status, so pages render dynamically
// (no Cache Components / prefetched shells).
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
};

export default nextConfig;
