import { describe, expect, it } from 'vitest'
import {
  classifyFile,
  formatEpisode,
  formatSeasonFolder,
  inferSeasonFromPath,
  isExtraOrSample,
  naturalCompare,
  parseEpisodeFromFilename,
  parseTorrentName,
  sanitizeSegment,
} from './naming'

describe('parseEpisodeFromFilename', () => {
  it('parses explicit SxxEyy patterns with optional separators', () => {
    expect(parseEpisodeFromFilename('Show.S02E05.1080p.mkv')).toStrictEqual({ season: 2, episode: 5 })
    expect(parseEpisodeFromFilename('Show.S01.E03.mkv')).toStrictEqual({ season: 1, episode: 3 })
    expect(parseEpisodeFromFilename('Show.S1-E2.mkv')).toStrictEqual({ season: 1, episode: 2 })
  })

  it('parses 1x03 and episode patterns', () => {
    expect(parseEpisodeFromFilename('Show.1x03.mkv')).toStrictEqual({ season: 1, episode: 3 })
    expect(parseEpisodeFromFilename('Show Episode 4.mkv')).toStrictEqual({ episode: 4 })
    expect(parseEpisodeFromFilename('Show.Ep.07.mkv')).toStrictEqual({ episode: 7 })
  })

  it('parses leading and trailing bare episode numbers', () => {
    expect(parseEpisodeFromFilename('01.mkv')).toStrictEqual({ episode: 1 })
    expect(parseEpisodeFromFilename('03 - Title.mkv')).toStrictEqual({ episode: 3 })
    expect(parseEpisodeFromFilename('Show - 03.mkv')).toStrictEqual({ episode: 3 })
  })

  it('parses numbers before bracketed quality tags, including fractional specials', () => {
    expect(parseEpisodeFromFilename('NANA - 01 [DVDRip 1280x720 x264 FLAC].mkv')).toStrictEqual({ episode: 1 })
    expect(parseEpisodeFromFilename('NANA - 11.5 [DVDRip 1280x720 x264 FLAC].mkv')).toStrictEqual({
      episode: 11.5,
    })
    expect(parseEpisodeFromFilename('NANA - 47 [DVDRip 1280x720 x264 FLAC].mkv')).toStrictEqual({ episode: 47 })
    expect(parseEpisodeFromFilename('Show.01.[DVDRip].mkv')).toStrictEqual({ episode: 1 })
  })

  it('ignores years, resolutions, codecs, and other quality tags', () => {
    expect(parseEpisodeFromFilename('Show.2024.1080p.x264.mkv')).toBeNull()
    expect(parseEpisodeFromFilename('720p.mkv')).toBeNull()
    expect(parseEpisodeFromFilename('Show.10bit.mkv')).toBeNull()
    expect(parseEpisodeFromFilename('Show.x264.mkv')).toBeNull()
    expect(parseEpisodeFromFilename('Show [BDrip 1920x1080 x264 FLAC].mkv')).toBeNull()
    expect(parseEpisodeFromFilename('Show [BDrip x265].mkv')).toBeNull()
  })

  it('infers the season from parent folders', () => {
    expect(parseEpisodeFromFilename('Солдаты 3/10 серия.mkv')).toStrictEqual({ season: 3, episode: 10 })
    expect(parseEpisodeFromFilename('Show/Season 2/05.mkv')).toStrictEqual({ season: 2, episode: 5 })
    expect(parseEpisodeFromFilename('Show/Сезон 4/05.mkv')).toStrictEqual({ season: 4, episode: 5 })
    expect(parseEpisodeFromFilename('Show/S03/05.mkv')).toStrictEqual({ season: 3, episode: 5 })
  })

  it('prefers an explicit filename season over the folder season', () => {
    expect(parseEpisodeFromFilename('Show/Season 1/Show.S02E05.mkv')).toStrictEqual({
      season: 2,
      episode: 5,
    })
  })

  it('infers seasons from folders without relying on episode parsing', () => {
    expect(inferSeasonFromPath('Солдаты 3/extra.mkv')).toBe(3)
    expect(inferSeasonFromPath('Show/Season 2/Part 1/extra.mkv')).toBe(2)
    expect(inferSeasonFromPath('Show/extra.mkv')).toBeUndefined()
  })

  it('returns null when no episode is present', () => {
    expect(parseEpisodeFromFilename('extra.mkv')).toBeNull()
  })
})

describe('parseTorrentName', () => {
  it('extracts series, year, and season from a release name', () => {
    // act
    const parsed = parseTorrentName('the.show.2024.S02.1080p.WEB-DL')

    // assert
    expect(parsed).toStrictEqual({ series: 'The Show', year: '2024', season: 2 })
  })

  it('parses season words and strips a leading group tag', () => {
    // act
    const parsed = parseTorrentName('[Group] Show_Name_Season_3_720p_x264')

    // assert
    expect(parsed).toStrictEqual({ series: 'Show Name', year: '', season: 3 })
  })

  it('defaults season to 1 and title-cases hyphenated names', () => {
    // act
    const parsed = parseTorrentName('spider-man.no.way.home')

    // assert
    expect(parsed).toStrictEqual({ series: 'Spider-Man No Way Home', year: '', season: 1 })
  })

  it('cuts at WEB-DLRip as a quality tag', () => {
    // act
    const parsed = parseTorrentName('Show.Name.WEB-DLRip')

    // assert
    expect(parsed).toStrictEqual({ series: 'Show Name', year: '', season: 1 })
  })

  it('guesses a trailing season number and removes it from the series name', () => {
    // act
    const parsed = parseTorrentName('Солдаты 3')

    // assert
    expect(parsed).toStrictEqual({ series: 'Солдаты', year: '', season: 3 })
  })

  it('does not treat numeric titles such as The 100 or 9-1-1 as seasons', () => {
    expect(parseTorrentName('The 100')).toStrictEqual({ series: 'The 100', year: '', season: 1 })
    expect(parseTorrentName('9-1-1')).toStrictEqual({ series: '9-1-1', year: '', season: 1 })
  })
})

describe('sanitizeSegment', () => {
  it('replaces reserved characters and trims edges', () => {
    expect(sanitizeSegment('  My Show: Part 2... ')).toBe('My Show - Part 2')
    expect(sanitizeSegment('A/B\\C?')).toBe('A - B - C')
    expect(sanitizeSegment(':::')).toBe('')
    expect(sanitizeSegment('Spider-Man')).toBe('Spider-Man')
  })
})

describe('classifyFile', () => {
  it('classifies videos, sidecars, and other files case-insensitively', () => {
    expect(classifyFile('folder/01.MKV')).toBe('video')
    expect(classifyFile('folder/01.en.SRT')).toBe('sidecar')
    expect(classifyFile('folder/01.en.aac')).toBe('sidecar')
    expect(classifyFile('folder/01.MKA')).toBe('sidecar')
    expect(classifyFile('folder/info.nfo')).toBe('other')
  })
})

describe('isExtraOrSample', () => {
  it('detects samples and extras folders or tokens', () => {
    expect(isExtraOrSample('Show/01.sample.mkv')).toBe(true)
    expect(isExtraOrSample('Show/Extras/interview.mkv')).toBe(true)
    expect(isExtraOrSample('Show/trailer.mkv')).toBe(true)
    expect(isExtraOrSample('Show/NC/Show - Creditless Ending 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/NC/Show - Creditless Opening 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/Creditless Opening 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/NC/Show - 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/bonus/Show - Kai PV.mkv')).toBe(true)
    expect(isExtraOrSample('Show/Show - Kai PV.mkv')).toBe(true)
    expect(isExtraOrSample('Show/Show OVA.mkv')).toBe(true)
    expect(isExtraOrSample('Show/Show CM.mkv')).toBe(true)
    expect(isExtraOrSample('Show/bonus/Show - 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/BD menu/Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv')).toBe(true)
    expect(isExtraOrSample('Show/Show (BD menu Vol 1).mkv')).toBe(true)
    expect(isExtraOrSample('Show/menu/Show - 01.mkv')).toBe(true)
    expect(isExtraOrSample('Show/01.mkv')).toBe(false)
    expect(isExtraOrSample('Show/Sample Show/01.mkv')).toBe(false)
  })
})

describe('formatting and ordering helpers', () => {
  it('pads season and episode tokens', () => {
    expect(formatEpisode(1, 2)).toBe('S01E02')
    expect(formatEpisode(0, 12)).toBe('S00E12')
    expect(formatEpisode(100, 1)).toBe('S100E01')
    expect(formatEpisode(1, 11.5)).toBe('S01E11.5')
    expect(formatEpisode(1, 1.5)).toBe('S01E01.5')
    expect(formatSeasonFolder(2)).toBe('Season 02')
  })

  it('sorts naturally with numbers in filenames', () => {
    expect(['10.mkv', '2.mkv', '1.mkv'].sort(naturalCompare)).toStrictEqual(['1.mkv', '2.mkv', '10.mkv'])
  })
})
