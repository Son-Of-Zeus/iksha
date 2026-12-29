export function parseLocalKeys(keys: string): string[] {
  const tokens = keys.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) throw Error('Enter letters before you expand.')
  if (!tokens.every((token) => /^[a-z]$/.test(token) || /^[a-z]+(?:'[a-z]+)?$/.test(token))) {
    throw Error('The local model accepts English initials or spelled words.')
  }
  return tokens
}

function letters(token: string): string {
  return token
    .split('')
    .map((ch) => (ch === "'" ? `"'"` : `[${ch}${ch.toUpperCase()}]`))
    .join(' ')
}

export function grammarFor(tokens: string[]): string {
  const rules = tokens.map((token) =>
    /^[a-z]$/.test(token) ? `[${token}${token.toUpperCase()}] tail` : `${letters(token)} punct`,
  )
  return (
    'root ::= " "? ' +
    rules.join(' " " ') +
    '\ntail ::= [a-zA-Z0-9]* ("\'" [a-zA-Z0-9]+)* [.,!?;:-]?\npunct ::= [.,!?;:-]?\n'
  )
}

export function promptFor(input: {
  partner: string
  alreadySaid: string[]
  keys: string[]
  vocabulary: string[]
}): string {
  const said = input.alreadySaid.filter((item) => item.trim()).join(' · ')
  const vocab = input.vocabulary.filter((item) => item.trim()).join(', ')
  return `You expand abbreviated typing for an eye-gaze keyboard.

Rules:
- Each key represents exactly one word.
- Each word must start with its corresponding initial.
- Preserve fully spelled words in their original positions.
- Use the conversation to infer the intended sentence.
- Return only the completed sentence.

Partner: ${input.partner.trim()}${said ? '\nAlready said: ' + said : ''}${vocab ? '\nVocabulary: ' + vocab : ''}
Keys: ${input.keys.join(' ')}
Word count: ${input.keys.length}
Answer:`
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+(?:['’][a-z0-9]+)*/g) || []
}

export function matchesKeys(text: string, tokens: string[]): boolean {
  const words = wordsOf(text)
  return (
    words.length === tokens.length &&
    words.every((word, index) => {
      const token = tokens[index]
      return token.length === 1 ? word[0] === token : word === token
    })
  )
}
