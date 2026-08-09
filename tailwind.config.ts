import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cosmic: {
          bg: "#f4f6fb",
          card: "#ffffff",
          border: "#e4e7f2",
          purple: "#7c3aed",
          "purple-light": "#a78bfa",
          gold: "#f59e0b",
          "gold-light": "#fcd34d",
          silver: "#475569",
          muted: "#64748b",
        },
      },
      fontFamily: {
        display: ["Georgia", "serif"],
      },
      backgroundImage: {
        "cosmic-gradient": "radial-gradient(ellipse at top, #efeafe 0%, #f4f6fb 55%)",
        "card-gradient": "linear-gradient(135deg, #ffffff 0%, #f7f8fd 100%)",
        "gold-gradient": "linear-gradient(135deg, #f59e0b 0%, #fcd34d 100%)",
        "purple-gradient": "linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%)",
      },
      boxShadow: {
        "cosmic": "0 0 40px rgba(124, 58, 237, 0.15)",
        "gold": "0 0 20px rgba(245, 158, 11, 0.3)",
      },
    },
  },
  plugins: [],
};
export default config;
