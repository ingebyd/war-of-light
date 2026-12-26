// Short battle names are read aloud and retyped, so letters that look like digits are left out.
export const codeAlphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

export function battleCode(value: string) {
  const code = value.trim().toUpperCase()
  return code.length === 6 && [...code].every((c) => codeAlphabet.includes(c)) ? code : undefined
}

// A spectator link names a battle without the right to take a seat. It is longer
// than a battle code and lower case, so the two never collide.
export const watchLength = 12
export function watchToken(value: string) {
  const token = value.trim()
  const alphabet = codeAlphabet.toLowerCase()
  return token.length === watchLength && [...token].every((c) => alphabet.includes(c)) ? token : undefined
}
