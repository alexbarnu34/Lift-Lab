import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg is a native-ish Node module; keep it out of the bundle.
  serverExternalPackages: ["pg"],
  // Job 1: the showcase is a static page built with the design kit in public/assets.
  async rewrites() {
    return [{ source: "/", destination: "/showcase.html" }];
  },
};

export default nextConfig;
