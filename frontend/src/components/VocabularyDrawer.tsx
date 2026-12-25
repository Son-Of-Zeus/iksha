import { useState } from 'react'

interface Props {
  open: boolean
  words: string[]
  onClose: () => void
  onChange: (words: string[]) => void
}

export function VocabularyDrawer({ open, words, onClose, onChange }: Props) {
  const [draft, setDraft] = useState('')
  if (!open) return null

  const add = () => {
    const word = draft.trim()
    if (!word) return
    if (!words.some((item) => item.toLowerCase() === word.toLowerCase())) {
      onChange([...words, word])
    }
    setDraft('')
  }

  return (
    <aside className="drawer" aria-label="Personal vocabulary">
      <div className="drawer-head">
        <h2>Personal vocabulary</h2>
        <button type="button" onClick={onClose}>Close</button>
      </div>
      <p>Names, places, and medicines are sent with every expansion.</p>
      <form
        className="drawer-form"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Amma, doctor, medicine…"
          aria-label="Add vocabulary word"
        />
        <button type="submit">Add</button>
      </form>
      <ul>
        {words.map((word) => (
          <li key={word}>
            <span>{word}</span>
            <button type="button" onClick={() => onChange(words.filter((item) => item !== word))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
