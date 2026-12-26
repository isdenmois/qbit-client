import { getDir, splitFilePath } from '@/shared/lib/files'

export * from '@/shared/lib/files'

export interface ParsedEpisode {
  season?: number
  episode: number
}

export interface ParsedTorrentName {
  series: string
  year: string
  season: number
}

const SXXEYY_PATTERN = /(?:^|[^a-z0-9])s(\d{1,3})[ ._-]?e(\d{1,4})(?![0-9])/i
const NXNN_PATTERN = /(?:^|[^0-9])(\d{1,2})x(\d{1,4})(?![0-9])/i
const EPISODE_PATTERN = /(?:^|[^a-z0-9])(?:episode|ep)[ ._-]*(\d{1,4})(?![0-9])/i
const MIDDLE_NUMBER_PATTERN = /(?<![0-9xX])(\d{1,3})(?:\.(\d{1,2}))?(?=[\s._[-])/
const LEADING_NUMBER_PATTERN = /^(\d{1,3})(?=$|[.\s_-])/
const TRAILING_NUMBER_PATTERN = /(?:^|[.\s_-])(\d{1,3})$/

const TORRENT_YEAR_PATTERN = /(?:^|[.\s_[\]()-])((?:19|20)\d{2})(?=$|[.\s_\])-])/
const TORRENT_SEASON_PATTERN = /(?:^|[.\s_[\]()-])s(\d{1,3})(?:[ ._-]?e\d{1,4})?(?=$|[.\s_\])-])/i
const TORRENT_SEASON_WORD_PATTERN = /(?:^|[.\s_[\]()-])season[ ._-]*(\d{1,3})(?=$|[.\s_\])-])/i
const TORRENT_EPISODE_PATTERN = /(?:^|[.\s_[\]()-])(?:episode|ep)[ ._-]*\d{1,4}(?=$|[.\s_\])-])/i
const TORRENT_QUALITY_PATTERN = new RegExp(
  '(?:^|[.\\s_[\\]()-])' +
    '(?:2160p|1440p|1080p|720p|480p|4k|uhd|web-?dlrip|web-?dl|webrip|blu-?ray|brrip|bdrip|hdtv|dvdrip|remux|' +
    'x264|x265|h[ .]?264|h[ .]?265|hevc|avc|av1|xvid|divx|aac|ac3|eac3|dts(?:-hd)?|truehd|atmos|' +
    'flac|mp3|10bit|8bit|hdr10?\\+?|dolby|proper|repack|extended|unrated|amzn|nf|dsnp|hulu|atvp|itunes)' +
    '(?=$|[.\\s_\\])-])',
  'i',
)

const SEASON_PATTERNS = [
  /(?:season|сезон)[\s._-]*(\d{1,3})(?![0-9])/i,
  /(\d{1,3})[\s._-]*(?:й[\s._-]*)?(?:season|сезон)(?![a-zа-яё])/i,
  /(?:^|[\s._-])s(\d{1,3})(?=$|[\s._-])/i,
]

const TRAILING_SEASON_PATTERN = /(?:^|[\s._-])(\d{1,2})$/
const NUMERIC_TITLE_PATTERN = /^\d+(?:[-.]\d+)+$/

const parseExplicitSeason = (value: string) => {
  for (const pattern of SEASON_PATTERNS) {
    const match = pattern.exec(value)

    if (match) {
      return Number(match[1])
    }
  }

  return undefined
}

const parseTrailingSeason = (value: string) => {
  const trimmed = value.trim()

  if (!trimmed || NUMERIC_TITLE_PATTERN.test(trimmed)) {
    return undefined
  }

  const match = TRAILING_SEASON_PATTERN.exec(trimmed)
  return match ? Number(match[1]) : undefined
}

export const inferSeasonFromPath = (path: string): number | undefined => {
  const segments = getDir(path).split('/').filter(Boolean).reverse()

  for (const segment of segments) {
    const season = parseExplicitSeason(segment)

    if (season !== undefined) {
      return season
    }
  }

  for (const segment of segments) {
    const season = parseTrailingSeason(segment)

    if (season !== undefined) {
      return season
    }
  }

  return undefined
}

export const parseEpisodeFromFilename = (path: string): ParsedEpisode | null => {
  const { stem } = splitFilePath(path)
  const folderSeason = inferSeasonFromPath(path)
  const withSeason = (episode: number): ParsedEpisode =>
    folderSeason === undefined ? { episode } : { season: folderSeason, episode }

  const sxxeyy = SXXEYY_PATTERN.exec(stem)
  if (sxxeyy) {
    return { season: Number(sxxeyy[1]), episode: Number(sxxeyy[2]) }
  }

  const nxnn = NXNN_PATTERN.exec(stem)
  if (nxnn) {
    return { season: Number(nxnn[1]), episode: Number(nxnn[2]) }
  }

  const episode = EPISODE_PATTERN.exec(stem)
  if (episode) {
    return withSeason(Number(episode[1]))
  }

  const middle = MIDDLE_NUMBER_PATTERN.exec(stem)
  if (middle) {
    const episode = middle[2] ? Number(`${middle[1]}.${middle[2]}`) : Number(middle[1])
    return withSeason(episode)
  }

  const leading = LEADING_NUMBER_PATTERN.exec(stem)
  if (leading) {
    return withSeason(Number(leading[1]))
  }

  const trailing = TRAILING_NUMBER_PATTERN.exec(stem)
  if (trailing) {
    return withSeason(Number(trailing[1]))
  }

  return null
}

const titleCase = (value: string) =>
  value
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`)

const firstMatchIndex = (...matches: (RegExpExecArray | null)[]) => {
  let index: number | null = null

  for (const match of matches) {
    if (match && (index === null || match.index < index)) {
      index = match.index
    }
  }

  return index
}

export const parseTorrentName = (name: string): ParsedTorrentName => {
  const yearMatch = TORRENT_YEAR_PATTERN.exec(name)
  const seasonMatch = TORRENT_SEASON_PATTERN.exec(name)
  const seasonWordMatch = TORRENT_SEASON_WORD_PATTERN.exec(name)
  const episodeMatch = TORRENT_EPISODE_PATTERN.exec(name)
  const qualityMatch = TORRENT_QUALITY_PATTERN.exec(name)

  const cutoff = firstMatchIndex(yearMatch, seasonMatch, seasonWordMatch, episodeMatch, qualityMatch)
  const rawTitle = cutoff === null ? name : name.slice(0, cutoff)

  const seasonCandidates = [seasonMatch, seasonWordMatch]
    .filter((match): match is RegExpExecArray => match !== null)
    .sort((a, b) => a.index - b.index)
  const trailingSeason = seasonCandidates.length === 0 ? parseTrailingSeason(rawTitle) : undefined
  const title = trailingSeason === undefined ? rawTitle : rawTitle.replace(/[\s._-]*\d{1,2}$/, '')

  const cleaned = title
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')

  const fallback = name.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim()

  const series = titleCase(cleaned) || titleCase(fallback) || name.trim()
  const season = seasonCandidates.length ? Number(seasonCandidates[0][1]) : (trailingSeason ?? 1)

  return {
    series,
    year: yearMatch?.[1] ?? '',
    season,
  }
}

export const padNumber = (value: number) => String(value).padStart(2, '0')

export const formatEpisode = (season: number, episode: number) => {
  const episodePart = Number.isInteger(episode)
    ? padNumber(episode)
    : `${padNumber(Math.trunc(episode))}.${String(episode).split('.')[1]}`
  return `S${padNumber(season)}E${episodePart}`
}

export const formatSeasonFolder = (season: number) => `Season ${padNumber(season)}`
