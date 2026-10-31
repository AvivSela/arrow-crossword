export const blankCells = (rows, cols, old = []) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => old[r]?.[c] ?? { role: 'open' }))
