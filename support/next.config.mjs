import { fileURLToPath } from "node:url";
/** @type {import('next').NextConfig} */
const config = {
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
  ...(process.env.DOCKER_BUILD ? { output: "standalone" } : {}),
  ...(process.env.CODEX_PREVIEW_HOST
    ? { allowedDevOrigins: [process.env.CODEX_PREVIEW_HOST] }
    : {}),
  // Keep guide images on the access-controlled route, including after withdrawal.
  images: { unoptimized: true, localPatterns: [] },
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["postgres"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          {
            key: "Content-Security-Policy",
            value:
              "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; font-src 'self' data:",
          },
        ],
      },
    ];
  },
};
export default config;
