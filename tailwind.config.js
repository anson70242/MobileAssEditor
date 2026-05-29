/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      aspectRatio: {
        "9/16": "9 / 16",
        "3/4": "3 / 4",
      },
    },
  },
  plugins: [],
};
