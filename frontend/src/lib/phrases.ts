import type { LanguageMode, LanguageOption, QuickPhrase } from './types'

// 10 Indian languages + English. Hinglish and Tanglish stay as code-mixed modes.
// Codes match Sarvam STT/TTS; Odia is "od-IN" in Sarvam's APIs.
export const LANGUAGES: LanguageOption[] = [
  { id: 'hindi', label: 'Hindi', native: 'हिन्दी', code: 'hi-IN', hint: 'Hinglish' },
  { id: 'hinglish', label: 'Hinglish', native: 'हिंग्लिश', code: 'hi-IN', hint: 'Hindi + English' },
  { id: 'tamil', label: 'Tamil', native: 'தமிழ்', code: 'ta-IN', hint: 'Tanglish' },
  { id: 'tanglish', label: 'Tanglish', native: 'தமிழ்', code: 'ta-IN', hint: 'Tamil + English' },
  { id: 'telugu', label: 'Telugu', native: 'తెలుగు', code: 'te-IN', hint: 'Tenglish' },
  { id: 'kannada', label: 'Kannada', native: 'ಕನ್ನಡ', code: 'kn-IN', hint: 'Kanglish' },
  { id: 'malayalam', label: 'Malayalam', native: 'മലയാളം', code: 'ml-IN', hint: 'Manglish' },
  { id: 'bengali', label: 'Bengali', native: 'বাংলা', code: 'bn-IN', hint: 'Bonglish' },
  { id: 'marathi', label: 'Marathi', native: 'मराठी', code: 'mr-IN', hint: 'Minglish' },
  { id: 'gujarati', label: 'Gujarati', native: 'ગુજરાતી', code: 'gu-IN', hint: 'Gujlish' },
  { id: 'punjabi', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', code: 'pa-IN', hint: 'Punglish' },
  { id: 'odia', label: 'Odia', native: 'ଓଡ଼ିଆ', code: 'od-IN' },
  { id: 'english', label: 'English', native: 'English', code: 'en-IN' },
]

export function languageOption(id: LanguageMode): LanguageOption {
  return LANGUAGES.find((item) => item.id === id) ?? LANGUAGES[0]
}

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
  telugu: [
    { id: 'yes', native: 'అవును', roman: 'avunu' },
    { id: 'no', native: 'కాదు', roman: 'kaadu' },
    { id: 'wait', native: 'ఆగండి', roman: 'aagandi' },
    { id: 'water', native: 'నీళ్లు', roman: 'neellu' },
    { id: 'thanks', native: 'ధన్యవాదాలు', roman: 'dhanyavaadaalu' },
  ],
  kannada: [
    { id: 'yes', native: 'ಹೌದು', roman: 'haudu' },
    { id: 'no', native: 'ಇಲ್ಲ', roman: 'illa' },
    { id: 'wait', native: 'ನಿಲ್ಲಿ', roman: 'nilli' },
    { id: 'water', native: 'ನೀರು', roman: 'neeru' },
    { id: 'thanks', native: 'ಧನ್ಯವಾದ', roman: 'dhanyavaada' },
  ],
  malayalam: [
    { id: 'yes', native: 'അതെ', roman: 'athe' },
    { id: 'no', native: 'ഇല്ല', roman: 'illa' },
    { id: 'wait', native: 'കാത്തിരിക്കൂ', roman: 'kaathirikkoo' },
    { id: 'water', native: 'വെള്ളം', roman: 'vellam' },
    { id: 'thanks', native: 'നന്ദി', roman: 'nandi' },
  ],
  bengali: [
    { id: 'yes', native: 'হ্যাঁ', roman: 'hyan' },
    { id: 'no', native: 'না', roman: 'na' },
    { id: 'wait', native: 'অপেক্ষা করুন', roman: 'opekkha korun' },
    { id: 'water', native: 'জল', roman: 'jol' },
    { id: 'thanks', native: 'ধন্যবাদ', roman: 'dhonnobad' },
  ],
  marathi: [
    { id: 'yes', native: 'होय', roman: 'hoy' },
    { id: 'no', native: 'नाही', roman: 'naahi' },
    { id: 'wait', native: 'थांबा', roman: 'thamba' },
    { id: 'water', native: 'पाणी', roman: 'paani' },
    { id: 'thanks', native: 'धन्यवाद', roman: 'dhanyavaad' },
  ],
  gujarati: [
    { id: 'yes', native: 'હા', roman: 'haa' },
    { id: 'no', native: 'ના', roman: 'naa' },
    { id: 'wait', native: 'રાહ જુઓ', roman: 'raah juo' },
    { id: 'water', native: 'પાણી', roman: 'paani' },
    { id: 'thanks', native: 'આભાર', roman: 'aabhaar' },
  ],
  punjabi: [
    { id: 'yes', native: 'ਹਾਂ', roman: 'haan' },
    { id: 'no', native: 'ਨਹੀਂ', roman: 'nahin' },
    { id: 'wait', native: 'ਉਡੀਕੋ', roman: 'udeeko' },
    { id: 'water', native: 'ਪਾਣੀ', roman: 'paani' },
    { id: 'thanks', native: 'ਧੰਨਵਾਦ', roman: 'dhannvaad' },
  ],
  odia: [
    { id: 'yes', native: 'ହଁ', roman: 'han' },
    { id: 'no', native: 'ନା', roman: 'na' },
    { id: 'wait', native: 'ଅପେକ୍ଷା କରନ୍ତୁ', roman: 'apekhya karantu' },
    { id: 'water', native: 'ପାଣି', roman: 'paani' },
    { id: 'thanks', native: 'ଧନ୍ୟବାଦ', roman: 'dhanyabaad' },
  ],
  english: [
    { id: 'yes', native: 'Yes', roman: 'yes' },
    { id: 'no', native: 'No', roman: 'no' },
    { id: 'wait', native: 'Wait', roman: 'wait' },
    { id: 'water', native: 'Water', roman: 'water' },
    { id: 'thanks', native: 'Thank you', roman: 'thank you' },
  ],
}
