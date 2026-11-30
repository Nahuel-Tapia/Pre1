/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#111113",
          light: "#1E1E24",
          dark: "#09090B",
        },
        brand: {
          DEFAULT: "#DC1A0F",
          light: "#EF4444",
          dark: "#A81008",
        },
        ink: "#111113",
        cloud: "#F7F7F8",
        gold: "#F59E0B",
        electric: {
          DEFAULT: "#FF3B30",
          dim: "#DC1A0F",
        },
        showroom: {
          bg: "#09090B",
          surface: "#141418",
          border: "rgba(255,255,255,0.08)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Sora", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 20px 45px -20px rgba(17, 17, 19, 0.35)",
        glow: "0 0 30px rgba(220, 26, 15, 0.38)",
        "glow-sm": "0 0 16px rgba(220, 26, 15, 0.25)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 rgba(220, 26, 15, 0.5)" },
          "70%": { boxShadow: "0 0 0 14px rgba(220, 26, 15, 0)" },
          "100%": { boxShadow: "0 0 0 0 rgba(220, 26, 15, 0)" },
        },
        "hotspot-ping": {
          "0%": { transform: "scale(1)", opacity: "1" },
          "75%": { transform: "scale(2.5)", opacity: "0" },
          "100%": { transform: "scale(1)", opacity: "0" },
        },
        "float": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.6s ease-out both",
        "pulse-ring": "pulse-ring 2s infinite",
        "hotspot-ping": "hotspot-ping 2s cubic-bezier(0,0,0.2,1) infinite",
        "float": "float 3s ease-in-out infinite",
        "shimmer": "shimmer 2s linear infinite",
      },
    },
  },
  plugins: [],
}
