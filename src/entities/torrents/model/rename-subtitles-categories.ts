// Categories for which the Rename and Subtitles tabs are shown.
// qBittorrent category names are free-form, so matching is case-insensitive.
const RENAME_AND_SUBTITLES_CATEGORIES = new Set(['anime', 'series', 'to convert'])

export const isRenameAndSubtitlesCategory = (category: string | undefined): boolean =>
  RENAME_AND_SUBTITLES_CATEGORIES.has(category?.trim().toLowerCase() ?? '')
