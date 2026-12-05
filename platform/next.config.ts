import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Monorepo root, so imports from ../contracts, ../ai and ../data resolve.
  turbopack: { root: path.join(__dirname, "..") },
};

export default nextConfig;
