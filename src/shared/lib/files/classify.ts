import { getExtension, splitFilePath } from './path'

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

export const AUDIO_SIDECAR_EXTENSIONS = new Set(['aac', 'ac3', 'dts', 'eac3', 'flac', 'm4a', 'mka', 'mp3', 'opus'])

export const SIDECAR_EXTENSIONS = new Set([...SUBTITLE_EXTENSIONS, ...AUDIO_SIDECAR_EXTENSIONS])

export type FileKind = 'video' | 'sidecar' | 'other'

const EXTRA_FOLDERS = new Set([
  'behind the scenes',
  'bd menu',
  'bonus',
  'menu',
  'clips',
  'deleted scenes',
  'extras',
  'featurettes',
  'interviews',
  'nc',
  'sample',
  'samples',
  'shorts',
  'trailers',
])

const EXTRA_TOKENS = new Set(['cm', 'creditless', 'menu', 'ova', 'pv', 'sample', 'trailer'])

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

export const isSubtitleFile = (path: string) => {
  const extension = getExtension(path).slice(1).toLowerCase()
  return SUBTITLE_EXTENSIONS.has(extension)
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
