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
    background_color: "#f3f1ff",
    theme_color: "#5b43f5",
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
