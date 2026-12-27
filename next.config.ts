import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only the Docker image wants a standalone server; `npm start` does not work with one.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
};

export default nextConfig;
