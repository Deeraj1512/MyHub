import type { MetadataRoute } from "next";

// PWA manifest so MyHub can be added to a phone/computer home screen with its own profile picture.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyHub — Your Personal App Host",
    short_name: "MyHub",
    description:
      "Your own mini hosting platform: upload a zip or sync from GitHub, and every app of yours lives under one roof.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e", // teal-700, matches the MyHub UI
    icons: [
      { src: "/hub-icon-default.png?v=m1", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/hub-icon-default.png?v=m1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
