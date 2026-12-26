export const groups = ['ABCDE', 'FGHIJ', 'KLMN', 'OPQR', 'STUV', 'WXYZ']
export const actions = ['Space', 'Delete', 'More'] as const
export const homeKeys = [...groups, ...actions]
// All letter pages use the same six slots. Use a full group to cover each slot.
export const letterKeys = [...groups[1], 'Back']
