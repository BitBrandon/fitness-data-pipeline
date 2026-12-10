import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // hides the round "N" button of the dev server
  // Dev server reachable from the home LAN and over Tailscale (100.x addresses and
  // MagicDNS names like "pc.tailnet.ts.net")
  allowedDevOrigins: ["192.168.1.*", "100.*.*.*", "*.ts.net"],
};

export default nextConfig;
