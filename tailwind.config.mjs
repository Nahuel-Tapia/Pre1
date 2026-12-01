/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Deep refined slate-charcoal (replaces harsh pitch black)
        navy: {
          DEFAULT: "#1E2532",
          light: "#2D3647",
          dark: "#141A24",
        },
        // Muted garnet / terracotta-crimson (respects Huazihul identity without visual aggression)
        brand: {
          DEFAULT: "#AE3B3B",
          light: "#D16B6B",
          dark: "#8F2D2D",
          soft: "#FAF0F0",
        },
        // Warm neutral surfaces & readable ink
        ink: "#1E2532",
        muted: "#5A6577",
        cloud: "#F7F6F2",
        mist: "#EFEDE7",
        gold: "#C68B2C",
        // Calm sage-teal accent for electric mobility & positive states
        electric: {
          DEFAULT: "#2B7A6F",
          light: "#3D9B8E",
          dim: "#216158",
        },
        showroom: {
          bg: "#171C26",
          surface: "#222938",
          border: "rgba(255,255,255,0.09)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        display: ["Plus Jakarta Sans", "Sora", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(20, 26, 36, 0.04), 0 8px 24px -8px rgba(20, 26, 36, 0.08)",
        "card-hover": "0 4px 12px rgba(20, 26, 36, 0.06), 0 16px 32px -12px rgba(20, 26, 36, 0.12)",
        soft: "0 2px 10px -2px rgba(20, 26, 36, 0.06)",
        glow: "0 8px 24px -6px rgba(174, 59, 59, 0.28)",
        "glow-sm": "0 4px 14px -4px rgba(174, 59, 59, 0.22)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 rgba(174, 59, 59, 0.35)" },
          "70%": { boxShadow: "0 0 0 12px rgba(174, 59, 59, 0)" },
          "100%": { boxShadow: "0 0 0 0 rgba(174, 59, 59, 0)" },
        },
        "hotspot-ping": {
          "0%": { transform: "scale(1)", opacity: "1" },
          "75%": { transform: "scale(2.2)", opacity: "0" },
          "100%": { transform: "scale(1)", opacity: "0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.55s cubic-bezier(0.16, 1, 0.3, 1) both",
        "pulse-ring": "pulse-ring 2.2s infinite",
        "hotspot-ping": "hotspot-ping 2s cubic-bezier(0,0,0.2,1) infinite",
        float: "float 3.5s ease-in-out infinite",
        shimmer: "shimmer 2s linear infinite",
      },
    },
  },
  plugins: [],
}
