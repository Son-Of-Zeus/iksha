import type { LanguageMode, QuickPhrase } from './types'

export const LANGUAGES: { id: LanguageMode; label: string }[] = [
  { id: 'hindi', label: 'Hindi' },
  { id: 'tamil', label: 'Tamil' },
  { id: 'english', label: 'English' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'tanglish', label: 'Tanglish' },
]

export const QUICK_PHRASES: Record<LanguageMode, QuickPhrase[]> = {
  hindi: [
    { id: 'yes', native: 'हाँ', roman: 'haan' },
    { id: 'no', native: 'नहीं', roman: 'nahi' },
    { id: 'wait', native: 'रुको', roman: 'ruko' },
    { id: 'water', native: 'पानी', roman: 'paani' },
    { id: 'thanks', native: 'धन्यवाद', roman: 'dhanyavaad' },
  ],
  hinglish: [
    { id: 'yes', native: 'हाँ', roman: 'haan' },
    { id: 'no', native: 'नहीं', roman: 'nahi' },
    { id: 'wait', native: 'रुको', roman: 'ruko' },
    { id: 'water', native: 'पानी', roman: 'paani' },
    { id: 'thanks', native: 'थैंक यू', roman: 'thank you' },
  ],
  tamil: [
    { id: 'yes', native: 'ஆம்', roman: 'aam' },
    { id: 'no', native: 'இல்லை', roman: 'illai' },
    { id: 'wait', native: 'காத்திருங்கள்', roman: 'kaathirungal' },
    { id: 'water', native: 'தண்ணீர்', roman: 'thanneer' },
    { id: 'thanks', native: 'நன்றி', roman: 'nandri' },
  ],
  tanglish: [
    { id: 'yes', native: 'ஆமா', roman: 'aama' },
    { id: 'no', native: 'இல்ல', roman: 'illa' },
    { id: 'wait', native: 'இருங்க', roman: 'irunga' },
    { id: 'water', native: 'தண்ணி', roman: 'thanni' },
    { id: 'thanks', native: 'நன்றி', roman: 'nandri' },
  ],
  english: [
    { id: 'yes', native: 'Yes', roman: 'yes' },
    { id: 'no', native: 'No', roman: 'no' },
    { id: 'wait', native: 'Wait', roman: 'wait' },
    { id: 'water', native: 'Water', roman: 'water' },
    { id: 'thanks', native: 'Thank you', roman: 'thank you' },
  ],
}
