import { splitFilePath } from '@/shared/lib/files'

export const UNDETERMINED_LANGUAGE = 'und'
export const FALLBACK_ASIDE_FOLDER = 'orig'

const LANGUAGE_ALIASES: Record<string, string> = {
  // two-letter codes (only matched as a trailing tag token)
  en: 'en',
  ru: 'ru',
  uk: 'uk',
  ja: 'ja',
  jp: 'ja',
  de: 'de',
  fr: 'fr',
  es: 'es',
  it: 'it',
  pt: 'pt',
  pl: 'pl',
  zh: 'zh',
  ko: 'ko',
  cs: 'cs',
  hu: 'hu',
  tr: 'tr',
  ar: 'ar',
  he: 'he',
  nl: 'nl',
  sv: 'sv',
  ro: 'ro',
  el: 'el',
  fi: 'fi',
  da: 'da',
  no: 'no',
  bg: 'bg',
  sr: 'sr',
  hr: 'hr',
  sk: 'sk',
  vi: 'vi',
  th: 'th',
  // full names and three-letter codes
  eng: 'en',
  english: 'en',
  английский: 'en',
  англ: 'en',
  rus: 'ru',
  russian: 'ru',
  русский: 'ru',
  русские: 'ru',
  русских: 'ru',
  рус: 'ru',
  русск: 'ru',
  ukr: 'uk',
  ukrainian: 'uk',
  українська: 'uk',
  украинский: 'uk',
  укр: 'uk',
  jpn: 'ja',
  japanese: 'ja',
  японский: 'ja',
  яп: 'ja',
  ger: 'de',
  deu: 'de',
  german: 'de',
  немецкий: 'de',
  нем: 'de',
  fre: 'fr',
  fra: 'fr',
  french: 'fr',
  французский: 'fr',
  фр: 'fr',
  spa: 'es',
  spanish: 'es',
  испанский: 'es',
  исп: 'es',
  ita: 'it',
  italian: 'it',
  итальянский: 'it',
  por: 'pt',
  portuguese: 'pt',
  португальский: 'pt',
  pol: 'pl',
  polish: 'pl',
  польский: 'pl',
  chi: 'zh',
  zho: 'zh',
  chinese: 'zh',
  китайский: 'zh',
  kor: 'ko',
  korean: 'ko',
  корейский: 'ko',
  cze: 'cs',
  ces: 'cs',
  czech: 'cs',
  чешский: 'cs',
  hun: 'hu',
  hungarian: 'hu',
  венгерский: 'hu',
  tur: 'tr',
  turkish: 'tr',
  турецкий: 'tr',
  ara: 'ar',
  arabic: 'ar',
  арабский: 'ar',
  heb: 'he',
  hebrew: 'he',
  иврит: 'he',
  dut: 'nl',
  nld: 'nl',
  dutch: 'nl',
  нидерландский: 'nl',
  swe: 'sv',
  swedish: 'sv',
  шведский: 'sv',
  rum: 'ro',
  ron: 'ro',
  romanian: 'ro',
  румынский: 'ro',
  gre: 'el',
  ell: 'el',
  greek: 'el',
  греческий: 'el',
  fin: 'fi',
  finnish: 'fi',
  финский: 'fi',
  dan: 'da',
  danish: 'da',
  датский: 'da',
  nor: 'no',
  norwegian: 'no',
  норвежский: 'no',
  bul: 'bg',
  bulgarian: 'bg',
  болгарский: 'bg',
  srp: 'sr',
  serbian: 'sr',
  сербский: 'sr',
  hrv: 'hr',
  croatian: 'hr',
  хорватский: 'hr',
  slk: 'sk',
  slovak: 'sk',
  словацкий: 'sk',
  vie: 'vi',
  vietnamese: 'vi',
  вьетнамский: 'vi',
  tha: 'th',
  thai: 'th',
  тайский: 'th',
}

const TWO_LETTER_CODE = /^[a-z]{2}$/
const INVALID_NAME_CHARS = /[<>:"/\\|?*\p{Cc}]/u
const SUBTITLE_AFFIXES = ['subtitles', 'subtitle', 'captions', 'caption', 'subs', 'sub']

const lookupCompoundLanguage = (token: string) => {
  for (const affix of SUBTITLE_AFFIXES) {
    if (token.length <= affix.length) {
      continue
    }

    if (token.endsWith(affix)) {
      const code = LANGUAGE_ALIASES[token.slice(0, -affix.length)]
      if (code) {
        return code
      }
    }

    if (token.startsWith(affix)) {
      const code = LANGUAGE_ALIASES[token.slice(affix.length)]
      if (code) {
        return code
      }
    }
  }

  return null
}

const lookupLanguage = (token: string, isLastToken: boolean) => {
  const code = LANGUAGE_ALIASES[token]

  if (code) {
    if (TWO_LETTER_CODE.test(token) && !isLastToken) {
      return null
    }

    return code
  }

  return lookupCompoundLanguage(token)
}

const tokenizeSegment = (segment: string) =>
  segment
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

const detectLanguageInSegment = (segment: string) => {
  const tokens = tokenizeSegment(segment)

  for (let index = tokens.length - 1; index >= 0; index--) {
    const code = lookupLanguage(tokens[index], index === tokens.length - 1)

    if (code) {
      return code
    }
  }

  return null
}

export const detectLanguageFromFilename = (path: string) => detectLanguageInSegment(splitFilePath(path).stem)

export const detectLanguageFromFolder = (dir: string) => {
  const segments = dir.split('/').filter(Boolean)

  for (let index = segments.length - 1; index >= 0; index--) {
    const code = detectLanguageInSegment(segments[index])

    if (code) {
      return code
    }
  }

  return null
}

export const validateLanguage = (value: string) => {
  const trimmed = value.trim()

  if (!trimmed) {
    return 'Language is required'
  }

  if (INVALID_NAME_CHARS.test(trimmed)) {
    return 'Language contains invalid characters'
  }

  return null
}

export const validateFolderName = (value: string) => {
  const trimmed = value.trim()

  if (!trimmed) {
    return 'Folder name is required'
  }

  if (trimmed === '.' || trimmed === '..' || trimmed.endsWith('.')) {
    return 'Folder name is invalid'
  }

  if (INVALID_NAME_CHARS.test(trimmed)) {
    return 'Folder name contains invalid characters'
  }

  return null
}
