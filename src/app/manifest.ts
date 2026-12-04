import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Connectify Chat",
    short_name: "Connectify",
    description: "Private, real-time conversations with Connectify.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5faf8",
    theme_color: "#078b70",
    icons: [
      {
        src: "/icons/connectify.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/connectify.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
