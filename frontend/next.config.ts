import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Any device on the home LAN (phone, other PC) — the server's DHCP IP can change
  allowedDevOrigins: ["192.168.1.*"],
};

export default nextConfig;
