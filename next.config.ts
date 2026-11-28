import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: { "/*": ["./data/generated/history-runtime/**/*"] },
  outputFileTracingExcludes: { "/*": [
    "./data/generated/price-history*.json*", "./data/generated/itad-full-history*.json*", "./data/generated/itad-history*.json*"
  ] },
  async headers() {
    return [{ source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  }
};

export default nextConfig;
