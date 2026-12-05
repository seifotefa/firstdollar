import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A second dev server in the same checkout needs its own build folder (NEXT_DIST_DIR=.next-alt).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Monorepo root, so imports from ../contracts, ../ai and ../data resolve.
  turbopack: { root: path.join(__dirname, "..") },
  // The repo's AGENTS.md is the team coordination file; don't let Next generate its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
