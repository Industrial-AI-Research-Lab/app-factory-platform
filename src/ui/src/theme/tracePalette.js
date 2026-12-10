const traceColors = {
  gray:    ['#374151', '#f9fafb', '#c5c9d2', '#292c34'],
  slate:   ['#334155', '#f8fafc', '#aebfd4', '#252e3c'],
  blue:    ['#1d4ed8', '#eff6ff', '#93c5fd', '#1d2c46'],
  emerald: ['#047857', '#ecfdf5', '#6ee7b7', '#1b382e'],
  violet:  ['#6d28d9', '#f5f3ff', '#c4b5fd', '#30274c'],
  amber:   ['#92500d', '#fffbeb', '#fcd34d', '#3b2d1b'],
  sky:     ['#0369a1', '#f0f9ff', '#7dd3fc', '#203546'],
  orange:  ['#ae3c0b', '#fff7ed', '#fdba74', '#3c2a24'],
  rose:    ['#be123c', '#fff1f2', '#fda4af', '#40242d'],
  cyan:    ['#0e697e', '#ecfeff', '#a5f3fc', '#19363c'],
  fuchsia: ['#a21caf', '#fdf4ff', '#f0abfc', '#402448'],
  purple:  ['#7e22ce', '#faf5ff', '#d8b4fe', '#352344'],
  teal:    ['#0f766e', '#f0fdfa', '#5eead4', '#193832'],
  pink:    ['#be185d', '#fdf2f8', '#f9a8d4', '#3e2636'],
  indigo:  ['#4338ca', '#eef2ff', '#a5b4fc', '#292d4d'],
  yellow:  ['#854d0e', '#fefce8', '#fef08a', '#39351e'],
  lime:    ['#426511', '#f7fee7', '#bef264', '#29371f'],
  stone:   ['#44403c', '#fafaf9', '#d6cbbf', '#332f2b'],
  red:     ['#b91c1c', '#fef2f2', '#fca5a5', '#3f2527'],
  green:   ['#15733a', '#f0fdf4', '#86efac', '#203827'],
  zinc:    ['#3f3f46', '#fafafa', '#e4e4e7', '#323236'],
}

function tracePalette(colorIndex, fillIndex) {
  return Object.fromEntries(Object.entries(traceColors).flatMap(([category, colors]) => [
    [`trace-${category}`, colors[colorIndex]],
    [`trace-${category}-fill`, colors[fillIndex]],
  ]))
}

export const lightTracePalette = tracePalette(0, 1)
export const darkTracePalette = tracePalette(2, 3)
