import type { TorrentFile } from '@/shared/api'
import {
  classifyFile,
  type FileKind,
  formatEpisode,
  formatSeasonFolder,
  getDir,
  getStem,
  inferSeasonFromPath,
  isExtraOrSample,
  naturalCompare,
  parseEpisodeFromFilename,
  parseTorrentName,
  sanitizeSegment,
  splitFilePath,
} from './naming'

export interface RenameSettings {
  series: string
  year: string
  includeTitle: boolean
  includeSeason: boolean
  includeYear: boolean
  season: string | number
  startEpisode: string | number
}

export interface RowOverride {
  season: string
  episode: string
}

export interface RenameChange {
  index: number
  oldPath: string
  newPath: string
}

export interface RenameRow {
  index: number
  path: string
  kind: FileKind
  selectable: boolean
  selected: boolean
  season: number | null
  episode: number | null
  manual: boolean
  targetPath: string | null
  matchedVideoIndex: number | null
  suffix: string
  errors: string[]
}

export interface RenameCard {
  videoIndex: number
  sidecarIndexes: number[]
}

export interface RenameFolderCard {
  dir: string
  fileIndexes: number[]
}

export interface RenamePlan {
  rows: RenameRow[]
  cards: RenameCard[]
  folderCards: RenameFolderCard[]
  changes: RenameChange[]
  errors: string[]
  torrentName: string | null
  torrentNameChanged: boolean
  canApply: boolean
}

export interface ResolveRenamePlanParams {
  files: TorrentFile[]
  selected: ReadonlySet<number>
  overrides: ReadonlyMap<number, RowOverride>
  settings: RenameSettings
  currentTorrentName: string
  seasonExplicit?: boolean
  suffixOverrides?: ReadonlyMap<number, string>
}

export interface SidecarVideo {
  index: number
  path: string
}

export interface SidecarMatch {
  videoIndex: number
  suffix: string
}

interface VideoResolution {
  season: number | null
  episode: number | null
  manual: boolean
  errors: string[]
}

const parseInteger = (value: string | number) => {
  const trimmed = String(value).trim()

  if (!/^\d+$/.test(trimmed)) {
    return null
  }

  const number = Number(trimmed)
  return Number.isSafeInteger(number) ? number : null
}

const parseEpisodeNumber = (value: string | number) => {
  const trimmed = String(value).trim()

  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return null
  }

  const number = Number(trimmed)
  return Number.isFinite(number) ? number : null
}

export const normalizeSidecarSuffix = (raw: string): string => {
  const cleaned = raw
    .trim()
    .split('')
    .filter((char) => char !== '/' && char !== '\\' && !(char.charCodeAt(0) <= 0x1f || char.charCodeAt(0) === 0x7f))
    .join('')

  if (!cleaned) {
    return ''
  }

  const body = cleaned.replace(/^\.+/, '')
  return body ? `.${body}` : ''
}

export const relativeDirOffset = (videoDir: string, sidecarDir: string): string | null => {
  if (videoDir === sidecarDir) {
    return ''
  }

  if (videoDir === '') {
    return sidecarDir
  }

  if (sidecarDir.startsWith(`${videoDir}/`)) {
    return sidecarDir.slice(videoDir.length + 1)
  }

  return null
}

export const defaultSettings = (torrentName: string): RenameSettings => {
  const parsed = parseTorrentName(torrentName)

  return {
    series: parsed.series,
    year: parsed.year,
    includeTitle: true,
    includeSeason: true,
    includeYear: false,
    season: String(parsed.season),
    startEpisode: '1',
  }
}

const regularVideos = (files: TorrentFile[]): SidecarVideo[] =>
  files
    .filter((file) => classifyFile(file.name) === 'video' && !isExtraOrSample(file.name))
    .map((file) => ({ index: file.index, path: file.name }))

const isAtOrBelow = (ancestorDir: string, dir: string) =>
  ancestorDir === '' || dir === ancestorDir || dir.startsWith(`${ancestorDir}/`)

const isRemainingFile = (files: TorrentFile[], path: string) => {
  const kind = classifyFile(path)
  if (kind === 'video') {
    return isExtraOrSample(path)
  }
  if (kind === 'sidecar') {
    return matchSidecar(path, regularVideos(files)) === null
  }
  return true
}

const isFolderCardFile = (files: TorrentFile[], path: string) =>
  isRemainingFile(files, path) && regularVideos(files).some((video) => isAtOrBelow(getDir(video.path), getDir(path)))

export const preselectCards = (files: TorrentFile[]) => {
  const videos = regularVideos(files)
  const videoIndexes = new Set(videos.map((video) => video.index))

  return new Set(
    files
      .filter(
        (file) =>
          videoIndexes.has(file.index) ||
          (classifyFile(file.name) === 'sidecar' && matchSidecar(file.name, videos) !== null) ||
          isFolderCardFile(files, file.name),
      )
      .map((file) => file.index),
  )
}

export const guessSeason = (files: TorrentFile[], selected: ReadonlySet<number>) => {
  const counts = new Map<number, number>()

  for (const file of files) {
    if (!selected.has(file.index) || classifyFile(file.name) !== 'video') {
      continue
    }

    const parsed = parseEpisodeFromFilename(file.name)
    const season = parsed?.season ?? inferSeasonFromPath(file.name)

    if (season !== undefined) {
      counts.set(season, (counts.get(season) ?? 0) + 1)
    }
  }

  if (counts.size === 0) {
    return null
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
}

export const matchSidecar = (sidecarPath: string, selectedVideos: SidecarVideo[]): SidecarMatch | null => {
  const sidecar = splitFilePath(sidecarPath)

  const candidates = selectedVideos
    .map((video) => ({ ...video, split: splitFilePath(video.path) }))
    .filter((video) => sidecar.stem === video.split.stem || sidecar.stem.startsWith(`${video.split.stem}.`))

  if (candidates.length === 0) {
    return null
  }

  const sameDir = candidates.filter((video) => video.split.dir === sidecar.dir)
  const pool = sameDir.length > 0 ? sameDir : candidates
  const longestStem = Math.max(...pool.map((video) => video.split.stem.length))
  const longest = pool.filter((video) => video.split.stem.length === longestStem)

  if (longest.length !== 1) {
    return null
  }

  const [match] = longest
  return { videoIndex: match.index, suffix: sidecar.stem.slice(match.split.stem.length) }
}

export const normalizeSelection = (files: TorrentFile[], selected: ReadonlySet<number>) => {
  const infos = files.map((file) => ({ index: file.index, path: file.name, kind: classifyFile(file.name) }))
  const byIndex = new Map(infos.map((info) => [info.index, info]))
  const videos = regularVideos(files)

  const hasSelectedVideo = [...selected].some((index) => {
    const info = byIndex.get(index)
    return info?.kind === 'video' && !isExtraOrSample(info.path)
  })
  const normalized = new Set<number>()

  for (const index of selected) {
    const info = byIndex.get(index)

    if (!info) {
      continue
    }

    const match = info.kind === 'sidecar' ? matchSidecar(info.path, videos) : null

    if (info.kind === 'video' && !isExtraOrSample(info.path)) {
      normalized.add(index)
    } else if (match && selected.has(match.videoIndex)) {
      normalized.add(index)
    } else if (hasSelectedVideo && isFolderCardFile(files, info.path)) {
      normalized.add(index)
    }
  }

  return normalized
}

export const resolveRenamePlan = ({
  files,
  selected,
  overrides,
  settings,
  currentTorrentName,
  seasonExplicit = false,
  suffixOverrides = new Map<number, string>(),
}: ResolveRenamePlanParams): RenamePlan => {
  const normalizedSelection = normalizeSelection(files, selected)
  const errors: string[] = []

  const series = sanitizeSegment(settings.series)
  if (!series && settings.includeTitle) {
    errors.push('Series is required')
  }

  const seasonValue = parseInteger(settings.season)
  if (seasonValue === null) {
    errors.push('Season must be a non-negative whole number')
  }

  const startEpisode = parseInteger(settings.startEpisode)
  if (startEpisode === null) {
    errors.push('Start episode must be a non-negative whole number')
  }

  const includeTitle = settings.includeTitle
  const includeSeason = settings.includeSeason
  const includeYear = includeTitle && settings.includeYear
  const year = settings.year.trim()

  if (includeYear && !/^\d{4}$/.test(year)) {
    errors.push('Year must be 4 digits')
  }

  const infos = files.map((file) => ({
    index: file.index,
    path: file.name,
    ...splitFilePath(file.name),
    kind: classifyFile(file.name),
  }))
  const ordered = [...infos].sort((a, b) => naturalCompare(a.dir, b.dir) || naturalCompare(a.base, b.base))
  const infoByIndex = new Map(ordered.map((info) => [info.index, info]))

  const selectedVideos = ordered.filter(
    (info) => info.kind === 'video' && !isExtraOrSample(info.path) && normalizedSelection.has(info.index),
  )
  const selectedVideoIndexes = new Set(selectedVideos.map((info) => info.index))
  const regularVideoPaths = ordered
    .filter((info) => info.kind === 'video' && !isExtraOrSample(info.path))
    .map(({ index, path }) => ({ index, path }))

  const videoResolutions = new Map<number, VideoResolution>()
  const usedBySeason = new Map<number, Set<number>>()
  const fallbackVideos: { info: (typeof ordered)[number]; season: number | null }[] = []

  const resolveSeason = (parsedSeason: number | undefined, inferredSeason?: number) => {
    if (seasonExplicit) {
      return seasonValue
    }

    return parsedSeason ?? inferredSeason ?? seasonValue
  }

  const addUsed = (season: number, episode: number) => {
    const used = usedBySeason.get(season) ?? new Set<number>()
    used.add(episode)
    usedBySeason.set(season, used)
  }

  for (const info of ordered.filter((item) => item.kind === 'video')) {
    if (isExtraOrSample(info.path)) {
      videoResolutions.set(info.index, { season: null, episode: null, manual: false, errors: [] })
      continue
    }

    const isSelected = selectedVideoIndexes.has(info.index)
    const override = overrides.get(info.index)

    if (override) {
      const overrideSeason = parseInteger(override.season)
      const overrideEpisode = parseEpisodeNumber(override.episode)
      const rowErrors: string[] = []

      if (overrideSeason === null) {
        rowErrors.push('Season must be a non-negative whole number')
      }

      if (overrideEpisode === null) {
        rowErrors.push('Episode must be a non-negative number')
      }

      videoResolutions.set(info.index, {
        season: overrideSeason,
        episode: overrideEpisode,
        manual: true,
        errors: rowErrors,
      })

      if (isSelected && overrideSeason !== null && overrideEpisode !== null) {
        addUsed(overrideSeason, overrideEpisode)
      }

      continue
    }

    const parsed = parseEpisodeFromFilename(info.path)

    if (parsed) {
      const season = resolveSeason(parsed.season)

      videoResolutions.set(info.index, {
        season,
        episode: parsed.episode,
        manual: false,
        errors: [],
      })

      if (isSelected && season !== null) {
        addUsed(season, parsed.episode)
      }
    } else {
      const season = resolveSeason(undefined, inferSeasonFromPath(info.path))

      if (isSelected) {
        fallbackVideos.push({ info, season })
      } else {
        videoResolutions.set(info.index, {
          season,
          episode: null,
          manual: false,
          errors: [],
        })
      }
    }
  }

  for (const { info, season } of fallbackVideos) {
    if (season === null || startEpisode === null) {
      videoResolutions.set(info.index, {
        season,
        episode: null,
        manual: false,
        errors: [],
      })

      continue
    }

    const used = usedBySeason.get(season) ?? new Set<number>()
    let episode = startEpisode

    while (used.has(episode)) {
      episode++
    }

    used.add(episode)
    usedBySeason.set(season, used)

    videoResolutions.set(info.index, {
      season,
      episode,
      manual: false,
      errors: [],
    })
  }

  const buildTargetDir = (originalDir: string, effectiveSeason: number | null) => {
    if (!includeTitle && !includeSeason) {
      return originalDir
    }

    const segments: string[] = []

    if (includeTitle) {
      if (!series) {
        return null
      }

      if (includeYear) {
        if (!/^\d{4}$/.test(year)) {
          return null
        }

        segments.push(`${series} (${year})`)
      } else {
        segments.push(series)
      }
    }

    if (includeSeason) {
      if (effectiveSeason === null) {
        return null
      }

      segments.push(formatSeasonFolder(effectiveSeason))
    }

    return segments.join('/')
  }

  const buildVideoTarget = (info: (typeof ordered)[number], resolution: VideoResolution): string | null => {
    if (resolution.season === null || resolution.episode === null) {
      return null
    }

    const dir = buildTargetDir(info.dir, resolution.season)
    if (dir === null) {
      return null
    }

    const fileName = `${formatEpisode(resolution.season, resolution.episode)}${info.ext}`
    return dir ? `${dir}/${fileName}` : fileName
  }

  const anchorInfo = selectedVideos[0]
  const anchorResolution = anchorInfo ? videoResolutions.get(anchorInfo.index) : undefined
  const anchorAvailable =
    Boolean(anchorInfo && anchorResolution && anchorResolution.season !== null) &&
    selectedVideos.every((info) => videoResolutions.get(info.index)?.season === anchorResolution?.season)
  const anchorTargetDir =
    anchorAvailable && anchorInfo && anchorResolution ? buildTargetDir(anchorInfo.dir, anchorResolution.season) : null
  const hasAnchor = anchorAvailable && anchorTargetDir !== null

  const buildFolderRow = (info: (typeof ordered)[number]): RenameRow => {
    const offset = anchorInfo ? relativeDirOffset(anchorInfo.dir, info.dir) : null
    const selectable = hasAnchor && offset !== null
    const isSelected = selectable && normalizedSelection.has(info.index)
    let targetPath: string | null = null

    if (isSelected) {
      const dir = [anchorTargetDir as string, offset as string].filter(Boolean).join('/')
      targetPath = dir ? `${dir}/${info.base}` : info.base
    }

    return {
      index: info.index,
      path: info.path,
      kind: info.kind,
      selectable,
      selected: isSelected,
      season: null,
      episode: null,
      manual: false,
      targetPath: isSelected ? targetPath : null,
      matchedVideoIndex: null,
      suffix: '',
      errors: [],
    }
  }

  const videoTargets = new Map<number, string | null>()
  const rowByIndex = new Map<number, RenameRow>()

  for (const info of ordered) {
    if (info.kind !== 'video') {
      continue
    }

    if (isExtraOrSample(info.path)) {
      rowByIndex.set(info.index, buildFolderRow(info))
      continue
    }

    const resolution = videoResolutions.get(info.index) as VideoResolution
    const isSelected = selectedVideoIndexes.has(info.index)
    const target = isSelected ? buildVideoTarget(info, resolution) : null

    if (isSelected) {
      videoTargets.set(info.index, target)
    }

    rowByIndex.set(info.index, {
      index: info.index,
      path: info.path,
      kind: 'video',
      selectable: !isExtraOrSample(info.path),
      selected: isSelected,
      season: resolution.season,
      episode: resolution.episode,
      manual: resolution.manual,
      targetPath: target,
      matchedVideoIndex: null,
      suffix: '',
      errors: [...resolution.errors],
    })
  }

  for (const info of ordered) {
    if (info.kind === 'sidecar') {
      const match = matchSidecar(info.path, regularVideoPaths)

      if (!match) {
        rowByIndex.set(info.index, buildFolderRow(info))
        continue
      }

      const isSelected = normalizedSelection.has(info.index)
      const matchedResolution = match ? videoResolutions.get(match.videoIndex) : undefined
      const matchedTarget = match ? videoTargets.get(match.videoIndex) : undefined
      const rowErrors: string[] = []
      let targetPath: string | null = null

      if (isSelected) {
        if (!matchedTarget) {
          rowErrors.push('Matching video has no valid target')
        } else {
          const base = getStem(matchedTarget)
          const suffix = suffixOverrides.has(info.index)
            ? normalizeSidecarSuffix(suffixOverrides.get(info.index) as string)
            : (match?.suffix ?? '')
          const fileName = `${base}${suffix}${info.ext}`
          const matchedInfo = match ? infoByIndex.get(match.videoIndex) : undefined
          const offset = matchedInfo ? relativeDirOffset(matchedInfo.dir, info.dir) : null
          const dir = offset === null ? info.dir : [getDir(matchedTarget), offset].filter(Boolean).join('/')
          targetPath = dir ? `${dir}/${fileName}` : fileName
        }
      }

      rowByIndex.set(info.index, {
        index: info.index,
        path: info.path,
        kind: 'sidecar',
        selectable: match !== null,
        selected: isSelected,
        season: matchedResolution?.season ?? null,
        episode: matchedResolution?.episode ?? null,
        manual: false,
        targetPath: isSelected ? targetPath : null,
        matchedVideoIndex: match?.videoIndex ?? null,
        suffix: match?.suffix ?? '',
        errors: rowErrors,
      })

      continue
    }

    if (info.kind === 'other') {
      rowByIndex.set(info.index, buildFolderRow(info))
    }
  }

  const rows = ordered.map((info) => rowByIndex.get(info.index) as RenameRow)
  const cards: RenameCard[] = []
  const cardByVideoIndex = new Map<number, RenameCard>()

  for (const info of ordered) {
    if (info.kind === 'video' && !isExtraOrSample(info.path)) {
      const card = { videoIndex: info.index, sidecarIndexes: [] as number[] }
      cards.push(card)
      cardByVideoIndex.set(info.index, card)
    }
  }

  for (const info of ordered) {
    if (info.kind !== 'sidecar') {
      continue
    }

    const match = matchSidecar(info.path, regularVideoPaths)
    const card = match ? cardByVideoIndex.get(match.videoIndex) : undefined
    if (card) {
      card.sidecarIndexes.push(info.index)
    }
  }

  const folderCards: RenameFolderCard[] = []
  const folderCardByDir = new Map<string, RenameFolderCard>()

  for (const info of ordered) {
    if (!isRemainingFile(files, info.path)) {
      continue
    }

    let folderCard = folderCardByDir.get(info.dir)
    if (!folderCard) {
      folderCard = { dir: info.dir, fileIndexes: [] }
      folderCardByDir.set(info.dir, folderCard)
      folderCards.push(folderCard)
    }
    folderCard.fileIndexes.push(info.index)
  }

  const selectedRows = rows.filter((row) => row.selected)
  const currentPaths = new Map(files.map((file) => [file.name.toLowerCase(), file.index]))
  const targetsByPath = new Map<string, RenameRow[]>()

  for (const row of selectedRows) {
    if (row.targetPath === null) {
      continue
    }

    const key = row.targetPath.toLowerCase()
    const matchingRows = targetsByPath.get(key) ?? []
    matchingRows.push(row)
    targetsByPath.set(key, matchingRows)

    const owner = currentPaths.get(key)
    if (owner !== undefined && owner !== row.index) {
      row.errors.push('Target path already exists')
    }
  }

  for (const matchingRows of targetsByPath.values()) {
    if (matchingRows.length > 1) {
      for (const row of matchingRows) {
        row.errors.push('Duplicate target path')
      }
    }
  }

  const changes: RenameChange[] = []

  for (const row of selectedRows) {
    if (row.targetPath !== null && row.targetPath !== row.path) {
      changes.push({ index: row.index, oldPath: row.path, newPath: row.targetPath })
    }
  }

  let torrentName: string | null = null

  if (includeTitle && series && selectedVideos.length > 0) {
    torrentName = includeYear && /^\d{4}$/.test(year) ? `${series} (${year})` : series

    if (includeSeason) {
      const seasons = new Set<number>()
      let unresolved = false

      for (const info of selectedVideos) {
        const resolution = videoResolutions.get(info.index) as VideoResolution

        if (resolution.season === null) {
          unresolved = true
        } else {
          seasons.add(resolution.season)
        }
      }

      if (!unresolved && seasons.size === 1) {
        torrentName = `${torrentName} Season ${[...seasons][0]}`
      }
    }
  }

  const torrentNameChanged = torrentName !== null && torrentName !== currentTorrentName
  const hasRowErrors = rows.some((row) => row.selected && row.errors.length > 0)
  const canApply = errors.length === 0 && !hasRowErrors && (changes.length > 0 || torrentNameChanged)

  return {
    rows,
    cards,
    folderCards,
    changes,
    errors,
    torrentName,
    torrentNameChanged,
    canApply,
  }
}
