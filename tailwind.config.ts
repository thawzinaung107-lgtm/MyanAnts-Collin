import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#29b672',
          hover: '#34c47e',
          light: '#e8f5ee',
          subtle: '#f0faf4',
          dark: '#1e8a55',
          900: '#145c38',
        },
      },
    },
  },
  plugins: [],
}
export default config
