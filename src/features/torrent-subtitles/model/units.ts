import type { TorrentFile } from '@/shared/api'
import {
  classifyFile,
  getDir,
  getExtension,
  isExtraOrSample,
  isSubtitleFile,
  naturalCompare,
  splitFilePath,
} from '@/shared/lib/files'

export interface VideoCandidate {
  index: number
  path: string
  dir: string
  stem: string
}

export interface SubtitleUnit {
  key: string
  indexes: number[]
  paths: string[]
  dir: string
  stem: string
}

const compareByPath = (a: { name: string }, b: { name: string }) => naturalCompare(a.name, b.name)

export const getVideoCandidates = (files: TorrentFile[]): VideoCandidate[] =>
  files
    .filter((file) => classifyFile(file.name) === 'video' && !isExtraOrSample(file.name))
    .map((file) => ({
      index: file.index,
      path: file.name,
      dir: getDir(file.name),
      stem: splitFilePath(file.name).stem,
    }))
    .sort((a, b) => naturalCompare(a.path, b.path))

const makeUnit = (files: TorrentFile[]): SubtitleUnit => {
  const ordered = [...files].sort(compareByPath)
  const [first] = ordered
  const { dir, stem } = splitFilePath(first.name)

  return {
    key: ordered.map((file) => file.index).join(','),
    indexes: ordered.map((file) => file.index),
    paths: ordered.map((file) => file.name),
    dir,
    stem,
  }
}

export const collectSubtitleUnits = (files: TorrentFile[]): SubtitleUnit[] => {
  const groups = new Map<string, TorrentFile[]>()

  for (const file of files) {
    if (!isSubtitleFile(file.name)) {
      continue
    }

    const { dir, stem } = splitFilePath(file.name)
    const key = `${dir}\0${stem.toLowerCase()}`
    const group = groups.get(key) ?? []
    group.push(file)
    groups.set(key, group)
  }

  const units: SubtitleUnit[] = []

  for (const group of groups.values()) {
    const extensionOf = (file: TorrentFile) => getExtension(file.name).slice(1).toLowerCase()
    const idx = group.find((file) => extensionOf(file) === 'idx')
    const sub = group.find((file) => extensionOf(file) === 'sub')
    const used = new Set<number>()

    if (idx && sub) {
      units.push(makeUnit([idx, sub]))
      used.add(idx.index)
      used.add(sub.index)
    }

    for (const file of group) {
      if (!used.has(file.index)) {
        units.push(makeUnit([file]))
      }
    }
  }

  return units.sort((a, b) => naturalCompare(a.paths[0], b.paths[0]) || naturalCompare(a.key, b.key))
}

export const autoMatchVideo = (unit: SubtitleUnit, videos: VideoCandidate[]): VideoCandidate | null => {
  const candidates = videos.filter((video) => video.stem.toLowerCase() === unit.stem.toLowerCase())

  if (candidates.length === 0) {
    return null
  }

  if (candidates.length === 1) {
    return candidates[0]
  }

  const sameDir = candidates.filter((video) => video.dir === unit.dir)
  return sameDir.length === 1 ? sameDir[0] : null
}

export const collectMisplacedSubtitleUnits = (files: TorrentFile[]) => {
  const videoDirs = new Set(
    files.filter((file) => classifyFile(file.name) === 'video').map((file) => getDir(file.name)),
  )

  return collectSubtitleUnits(files).filter((unit) => !videoDirs.has(unit.dir))
}
