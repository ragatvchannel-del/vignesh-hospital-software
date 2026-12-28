import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: { position: "bottom-right" },
  // The booking page was at /book before; old emails, printed links and Cashfree still use it.
  redirects: async () => [
    { source: "/book", destination: "/customer-booking", permanent: false },
    { source: "/book/:path*", destination: "/customer-booking/:path*", permanent: false },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
