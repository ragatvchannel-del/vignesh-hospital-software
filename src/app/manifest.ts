import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vignesh Hospital",
    short_name: "Vignesh Hospital",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f4f6f5",
    theme_color: "#0f6653",
    icons: [{ src: "/app-icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
