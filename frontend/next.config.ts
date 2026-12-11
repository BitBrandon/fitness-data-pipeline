import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // hides the round "N" button of the dev server
  // Dev server reachable from the home LAN and over Tailscale (100.x addresses and
  // MagicDNS names like "pc.tailnet.ts.net")
  async rewrites() {
    return [{ source: "/backend/:path*", destination: "http://127.0.0.1:8001/:path*" }];
  },
  allowedDevOrigins: ["192.168.1.*", "100.*.*.*", "*.ts.net", "*.*.ts.net"],
};

export default nextConfig;
