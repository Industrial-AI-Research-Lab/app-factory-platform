import defaultTheme from 'tailwindcss/defaultTheme.js'
import { darkPalette, palette, warmPalette } from './src/theme/palette.js'

function channels(hex) {
  const [r, g, b, alpha] = [1, 3, 5, 7].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const rgb = `${r} ${g} ${b}`
  return Number.isNaN(alpha) ? rgb : `${rgb} / ${Math.round((alpha / 255) * 100) / 100}`
}

function color(name) {
  const hasOwnAlpha = palette[name].length > 7
  return hasOwnAlpha ? `rgb(var(--color-${name}))` : `rgb(var(--color-${name}) / <alpha-value>)`
}

function colorVariables(values) {
  return Object.fromEntries(Object.entries(values).map(([name, hex]) => [`--color-${name}`, channels(hex)]))
}

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Wrapped in DEFAULT so `violet` joins Tailwind's violet scale instead of replacing it.
      colors: Object.fromEntries(Object.keys(palette).map((name) => [name, { DEFAULT: color(name) }])),
      boxShadow: Object.fromEntries(Object.entries(defaultTheme.boxShadow).map(([size, value]) => [
        size, value.replaceAll('rgb(0 0 0 /', 'rgb(var(--color-shadow) /'),
      ])),
      fontFamily: {
        sans: ['"Manrope Variable"', 'Manrope', '"Microsoft YaHei"', '"PingFang SC"', '"Noto Sans CJK SC"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        'band-in': {
          from: { opacity: '0', transform: 'translateY(2px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        'band-in': 'band-in 150ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [
    ({ addBase }) => {
      addBase({
        ':root': colorVariables(palette),
        ':root[data-theme="dark"]': colorVariables(darkPalette),
        ':root[data-theme="warm"]': colorVariables(warmPalette),
      })
    },
  ],
}
