import { describe, expect, it } from 'vitest'
import { detectLanguageFromFilename, detectLanguageFromFolder, validateFolderName, validateLanguage } from './language'

describe('detectLanguageFromFolder', () => {
  it('detects languages from Russian and English subtitle folders', () => {
    // act & assert
    expect(detectLanguageFromFolder('Show/Русские субтитры [Dreamers Team]')).toBe('ru')
    expect(detectLanguageFromFolder('Show/Subs/English')).toBe('en')
  })

  it('detects languages from compound and camel-cased folder names', () => {
    // act & assert
    expect(detectLanguageFromFolder('Show/RusSubs/translator-name')).toBe('ru')
    expect(detectLanguageFromFolder('Show/rusubs/translator-name')).toBe('ru')
    expect(detectLanguageFromFolder('Show/EngSubs/translator-name')).toBe('en')
    expect(detectLanguageFromFolder('Show/RussianSubtitles')).toBe('ru')
  })

  it('returns null when the folder has no language token', () => {
    // act & assert
    expect(detectLanguageFromFolder('Show/Subs/Dreamers Team')).toBeNull()
  })
})

describe('detectLanguageFromFilename', () => {
  it('detects language suffixes from the filename stem', () => {
    // act & assert
    expect(detectLanguageFromFilename('Show/Show - 01.en.ass')).toBe('en')
    expect(detectLanguageFromFilename('Show/Show.01.rus.srt')).toBe('ru')
  })

  it('does not mistake title words such as "no" for a language code', () => {
    // arrange
    const path = 'Show/Danshi Koukousei no Nichijou - 01 (BD 1280x720 10-bit x264 AAC) [E732FC8F].ass'

    // act & assert
    expect(detectLanguageFromFilename(path)).toBeNull()
  })
})

describe('validateLanguage', () => {
  it('requires a non-empty tag without separators or illegal characters', () => {
    // act & assert
    expect(validateLanguage('en')).toBeNull()
    expect(validateLanguage(' pt-BR ')).toBeNull()
    expect(validateLanguage('')).toBe('Language is required')
    expect(validateLanguage('en/ru')).toBe('Language contains invalid characters')
    expect(validateLanguage('en:ru')).toBe('Language contains invalid characters')
  })
})

describe('validateFolderName', () => {
  it('requires a single safe path segment', () => {
    // act & assert
    expect(validateFolderName('orig')).toBeNull()
    expect(validateFolderName('My Subs')).toBeNull()
    expect(validateFolderName('')).toBe('Folder name is required')
    expect(validateFolderName('..')).toBe('Folder name is invalid')
    expect(validateFolderName('a/b')).toBe('Folder name contains invalid characters')
    expect(validateFolderName('orig.')).toBe('Folder name is invalid')
  })
})
