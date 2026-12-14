export const VIDEO_EXTENSIONS = new Set([
  '3gp',
  'avi',
  'flv',
  'm2ts',
  'm4v',
  'mkv',
  'mov',
  'mp4',
  'mpeg',
  'mpg',
  'ogv',
  'ts',
  'webm',
  'wmv',
])

export const SUBTITLE_EXTENSIONS = new Set(['ass', 'idx', 'srt', 'ssa', 'sub', 'sup', 'vtt'])

export const AUDIO_SIDECAR_EXTENSIONS = new Set(['aac', 'ac3', 'dts', 'eac3', 'flac', 'm4a', 'mp3', 'opus'])

export const SIDECAR_EXTENSIONS = new Set([...SUBTITLE_EXTENSIONS, ...AUDIO_SIDECAR_EXTENSIONS])

export type FileKind = 'video' | 'sidecar' | 'other'

export interface ParsedEpisode {
  season?: number
  episode: number
}

export interface ParsedTorrentName {
  series: string
  year: string
  season: number
}

export interface SplitPath {
  dir: string
  base: string
  stem: string
  ext: string
}

const EXTRA_FOLDERS = new Set([
  'behind the scenes',
  'clips',
  'deleted scenes',
  'extras',
  'featurettes',
  'interviews',
  'sample',
  'samples',
  'shorts',
  'trailers',
])

const EXTRA_TOKENS = new Set(['sample', 'trailer'])

const SXXEYY_PATTERN = /(?:^|[^a-z0-9])s(\d{1,3})[ ._-]?e(\d{1,4})(?![0-9])/i
const NXNN_PATTERN = /(?:^|[^0-9])(\d{1,2})x(\d{1,4})(?![0-9])/i
const EPISODE_PATTERN = /(?:^|[^a-z0-9])(?:episode|ep)[ ._-]*(\d{1,4})(?![0-9])/i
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

export const getBaseName = (path: string) => {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? path.slice(slash + 1) : path
}

export const getDir = (path: string) => {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? path.slice(0, slash) : ''
}

export const splitFilePath = (path: string): SplitPath => {
  const base = getBaseName(path)
  const dot = base.lastIndexOf('.')
  const hasExtension = dot > 0 && dot < base.length - 1

  return {
    dir: getDir(path),
    base,
    stem: hasExtension ? base.slice(0, dot) : base,
    ext: hasExtension ? base.slice(dot) : '',
  }
}

export const getStem = (path: string) => splitFilePath(path).stem

export const getExtension = (path: string) => splitFilePath(path).ext

export const classifyFile = (path: string): FileKind => {
  const extension = getExtension(path).slice(1).toLowerCase()

  if (VIDEO_EXTENSIONS.has(extension)) {
    return 'video'
  }

  if (SIDECAR_EXTENSIONS.has(extension)) {
    return 'sidecar'
  }

  return 'other'
}

export const isExtraOrSample = (path: string) => {
  const segments = path.split('/')
  const fileName = segments.pop() ?? ''
  const { stem } = splitFilePath(fileName)

  if (segments.some((segment) => EXTRA_FOLDERS.has(segment.toLowerCase()))) {
    return true
  }

  return stem
    .toLowerCase()
    .split(/[.\s_-]+/)
    .some((token) => EXTRA_TOKENS.has(token))
}

export const parseEpisodeFromFilename = (path: string): ParsedEpisode | null => {
  const { stem } = splitFilePath(path)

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
    return { episode: Number(episode[1]) }
  }

  const leading = LEADING_NUMBER_PATTERN.exec(stem)
  if (leading) {
    return { episode: Number(leading[1]) }
  }

  const trailing = TRAILING_NUMBER_PATTERN.exec(stem)
  if (trailing) {
    return { episode: Number(trailing[1]) }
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

  const cleaned = rawTitle
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')

  const fallback = name.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim()

  const series = titleCase(cleaned) || titleCase(fallback) || name.trim()

  const seasonCandidates = [seasonMatch, seasonWordMatch]
    .filter((match): match is RegExpExecArray => match !== null)
    .sort((a, b) => a.index - b.index)
  const season = seasonCandidates.length ? Number(seasonCandidates[0][1]) : 1

  return {
    series,
    year: yearMatch?.[1] ?? '',
    season,
  }
}

export const sanitizeSegment = (value: string) =>
  value
    .replace(/[<>:"/\\|?*\p{Cc}]+/gu, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')

export const padNumber = (value: number) => String(value).padStart(2, '0')

export const formatEpisode = (season: number, episode: number) => `S${padNumber(season)}E${padNumber(episode)}`

export const formatSeasonFolder = (season: number) => `Season ${padNumber(season)}`

const tokenize = (value: string) => value.toLowerCase().split(/(\d+)/).filter(Boolean)

export const naturalCompare = (a: string, b: string) => {
  const tokensA = tokenize(a)
  const tokensB = tokenize(b)
  const length = Math.max(tokensA.length, tokensB.length)

  for (let i = 0; i < length; i++) {
    const tokenA = tokensA[i]
    const tokenB = tokensB[i]

    if (tokenA === undefined) {
      return -1
    }

    if (tokenB === undefined) {
      return 1
    }

    const numericA = /^\d+$/.test(tokenA)
    const numericB = /^\d+$/.test(tokenB)

    if (numericA && numericB) {
      const difference = Number(tokenA) - Number(tokenB)

      if (difference !== 0) {
        return difference
      }

      continue
    }

    if (tokenA < tokenB) {
      return -1
    }

    if (tokenA > tokenB) {
      return 1
    }
  }

  return 0
}
