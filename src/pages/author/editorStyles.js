// Shared look of the board editor pieces (grid, clue form, size inputs).

export const BORDER = '1px solid #1a1a1a'
export const COLORS = {
  path: '#FFF3B0',
  active: '#FFD54F',
  clue: '#E4EDF2',
  clueActive: '#C3D9E6',
  pending: '#F6D6A8',
  outline: '#1565C0',
  divider: '#9AA7B0',
  placeholder: '#6B7780',
  slot: '#EEF4F7',
  slotText: '#4A5A66',
  needsPath: '#8A5A00',
}
// Cells narrower than this (px, at the 560px grid width) are too small to tap an in-cell "+ clue" slot.
export const MIN_SLOT_CELL = 40
export const GRID_WIDTH = 560
export const BUTTON = {
  fontSize: 14,
  padding: '4px 10px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  cursor: 'pointer',
  color: '#1a1a1a',
  background: '#fff',
}
export const INPUT = {
  fontSize: 16,
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  boxSizing: 'border-box',
}
