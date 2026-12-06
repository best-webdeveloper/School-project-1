import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* LUMEN director AI parses PDF/DOCX on the server — keep these as
     external runtime requires instead of bundling them. */
  serverExternalPackages: ["pdf-parse", "mammoth"],
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
