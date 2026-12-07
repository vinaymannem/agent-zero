import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The prediction tab moved from /nba/:id/value to the game's main page.
  async redirects() {
    return [
      {
        source: "/nba/:gameId/value",
        destination: "/nba/:gameId",
        permanent: true,
      },
    ];
  },
  images: {
    remotePatterns: [new URL("https://a.espncdn.com/i/teamlogos/**")],
  },
  partialPrefetching: true,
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
