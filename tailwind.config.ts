import type { Config } from "tailwindcss";

const c = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["var(--font-inter)", "system-ui", "sans-serif"], arabic: ["var(--font-arabic)", "var(--font-inter)", "system-ui", "sans-serif"] },
      colors: {
        // Brand colours come from Admin → Settings (see src/lib/theme.ts); the defaults live in globals.css.
        brand: { 50: c("brand-50"), 100: c("brand-100"), 500: c("brand-500"), 600: c("brand-600"), 700: c("brand-700") },
        ink: { 900: c("ink-900"), 800: c("ink-800"), 700: c("ink-700") },
        accent: c("accent"),
      },
    },
  },
  plugins: [],
} satisfies Config;
