import type { MetadataRoute } from "next";

// Aplicativo instalável (Adicionar à tela de início): abre a Central em tela cheia e recebe os avisos.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Central LZ7",
    short_name: "Central LZ7",
    description: "Central empresarial da LZ7 Energia",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    background_color: "#f4f6f5",
    theme_color: "#124735",
    lang: "pt-BR",
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
