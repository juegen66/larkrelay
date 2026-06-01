import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js 16 blocks cross-origin dev assets by default. Without these,
  // visiting http://127.0.0.1:3000 breaks client hydration (Clerk SignIn stays blank).
  allowedDevOrigins: ["localhost", "127.0.0.1", "*.trycloudflare.com"],
};

export default nextConfig;
