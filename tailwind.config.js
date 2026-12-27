/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bengaluru: {
          green: '#15803d',
          emerald: '#16a34a',
          metro: '#7c3aed',
          navy: '#0f172a',
          accent: '#2563eb',
          amber: '#d97706',
          sand: '#f8fafc'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        kannada: ['"Noto Sans Kannada"', 'sans-serif']
      }
    },
  },
  plugins: [],
}
