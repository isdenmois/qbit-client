import { describe, expect, it } from 'vitest'
import { isRenameAndSubtitlesCategory } from './rename-subtitles-categories'

describe('isRenameAndSubtitlesCategory', () => {
  it('matches anime, series, and to convert regardless of case', () => {
    // assert
    expect(isRenameAndSubtitlesCategory('Anime')).toBe(true)
    expect(isRenameAndSubtitlesCategory('anime')).toBe(true)
    expect(isRenameAndSubtitlesCategory('Series')).toBe(true)
    expect(isRenameAndSubtitlesCategory('SERIES')).toBe(true)
    expect(isRenameAndSubtitlesCategory(' series ')).toBe(true)
    expect(isRenameAndSubtitlesCategory('To Convert')).toBe(true)
    expect(isRenameAndSubtitlesCategory('to convert')).toBe(true)
    expect(isRenameAndSubtitlesCategory('TO CONVERT')).toBe(true)
  })

  it('rejects other categories and missing categories', () => {
    // assert
    expect(isRenameAndSubtitlesCategory('Games')).toBe(false)
    expect(isRenameAndSubtitlesCategory('Movies')).toBe(false)
    expect(isRenameAndSubtitlesCategory('Convert')).toBe(false)
    expect(isRenameAndSubtitlesCategory('')).toBe(false)
    expect(isRenameAndSubtitlesCategory(undefined)).toBe(false)
  })
})
