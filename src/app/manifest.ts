import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "कर्म थलो",
    short_name: "कर्म थलो",
    description: "Projects, people, clients and emergencies for the studio, in one place.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f2ea",
    theme_color: "#1b1f4b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My Work", url: "/my-work" },
      { name: "Inbox", url: "/inbox" },
      { name: "Raise emergency", url: "/chat/incident-room" },
    ],
  };
}
