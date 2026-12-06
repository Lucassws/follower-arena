import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Um único .env na raiz do monorepo serve painel, scripts e workers.
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  transpilePackages: ["@follower-arena/shared", "@follower-arena/database", "@follower-arena/instagram"],
  poweredByHeader: false,
};

export default nextConfig;
