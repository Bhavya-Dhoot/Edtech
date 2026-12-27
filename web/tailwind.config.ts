import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.tsx", "./components/**/*.tsx"],
  theme: {
    extend: {
      colors: {
        paper: "#F6EFDD", card: "#FFFAEE", ink: "#1F2A37", tile: "#2F7A6B", sign: "#1F5FA8",
        tamarind: "#C8642B", alert: "#D6382D", river: "#A9CFD3", sand: "#E9DDBF",
      },
      fontFamily: { sans: ["Be Vietnam Pro", "system-ui", "sans-serif"] },
      boxShadow: { print: "4px 4px 0 0 #1F2A37", printsm: "2px 2px 0 0 #1F2A37" },
    },
  },
} satisfies Config;
