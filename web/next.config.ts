import type { NextConfig } from "next";
import { apiUrl } from "./lib/apiUrl";

// Browser requests to /api/* are passed through to the Python API, so the
// frontend never needs CORS and the API address stays in one place.
const API_URL = apiUrl();

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
