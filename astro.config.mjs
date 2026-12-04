import { defineConfig } from "astro/config"
import tailwind from "@astrojs/tailwind"
import vercel from "@astrojs/vercel"

// https://astro.build/config
export default defineConfig({
  site: "https://sorteohuazihul.vercel.app",
  output: "server",
  adapter: vercel({
    imageService: true,
  }),
  prefetch: {
    defaultStrategy: "hover",
  },
  integrations: [tailwind()],
  server: {
    host: true,
    port: 3000,
  },
})
