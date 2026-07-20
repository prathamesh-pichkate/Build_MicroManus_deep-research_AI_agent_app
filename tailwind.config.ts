import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f2f1ff",
          100: "#e6e3ff",
          200: "#cdc7ff",
          300: "#ab9bff",
          400: "#8a6dff",
          500: "#6d3fff",
          600: "#5a22f0",
          700: "#4b19c9",
          800: "#3d17a1",
          900: "#331781",
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
export default config;
