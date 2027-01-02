const c = (v) => `hsl(var(--${v}) / <alpha-value>)`;

export default {
  // The app is always white: dark: styles never follow the device setting.
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Manrope", "system-ui", "sans-serif"],
        heading: ["Manrope", "system-ui", "sans-serif"],
        display: ["'Instrument Serif'", "Georgia", "serif"],
      },
      colors: {
        background: c("background"),
        foreground: c("foreground"),
        card: c("card"),
        popover: c("popover"),
        dialog: c("dialog"),
        muted: { DEFAULT: c("muted"), foreground: c("muted-foreground") },
        border: c("border"),
        input: c("input"),
        ring: c("ring"),
        primary: { DEFAULT: c("primary"), foreground: c("primary-foreground") },
        destructive: { DEFAULT: c("destructive"), foreground: c("destructive-foreground") },
        ink: c("ink"),
        paper: c("paper"),
        clay: c("clay"),
      },
    },
  },
  plugins: [],
};
