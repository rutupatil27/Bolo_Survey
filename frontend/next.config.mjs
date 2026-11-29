/** @type {import('next').NextConfig} */
const nextConfig = {
  // Small self-contained server bundle for the Docker image
  output: "standalone",
  // A separate folder for check builds, so they don't clash with `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Let the dev server be opened through a Cloudflare quick tunnel (for sharing a review link).
  allowedDevOrigins: ["*.trycloudflare.com"],
  async headers() {
    return [
      {
        // Always check for a new service worker, so app updates reach phones.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          // Mic and location for this app only; camera for the house photo.
          { key: "Permissions-Policy", value: "microphone=(self), geolocation=(self), camera=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
