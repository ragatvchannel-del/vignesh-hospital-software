import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vignesh Hospital",
    short_name: "Vignesh Hospital",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f4f6f5",
    theme_color: "#0f6653",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
