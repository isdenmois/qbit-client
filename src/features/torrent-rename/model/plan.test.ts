import { describe, expect, it } from 'vitest'
import type { TorrentFile } from '@/shared/api'
import {
  defaultSettings,
  normalizeSelection,
  normalizeSidecarSuffix,
  preselectCards,
  type RenameSettings,
  type RowOverride,
  relativeDirOffset,
  resolveRenamePlan,
} from './plan'

const file = (index: number, name: string): TorrentFile => ({
  index,
  name,
  priority: 1,
  progress: 1,
  size: 100,
})

const settings = (patch: Partial<RenameSettings> = {}): RenameSettings => ({
  series: 'My Show',
  year: '2024',
  includeTitle: false,
  includeSeason: false,
  includeYear: false,
  season: '1',
  startEpisode: '1',
  ...patch,
})

const resolve = ({
  files,
  selected,
  overrides = [],
  suffixOverrides = [],
  currentTorrentName = 'Old.Release',
  seasonExplicit = false,
  ...patch
}: {
  files: TorrentFile[]
  selected: Iterable<number>
  overrides?: [number, RowOverride][]
  suffixOverrides?: [number, string][]
  currentTorrentName?: string
  seasonExplicit?: boolean
  series?: string
  year?: string
  includeTitle?: boolean
  includeSeason?: boolean
  includeYear?: boolean
  season?: string | number
  startEpisode?: string | number
}) =>
  resolveRenamePlan({
    files,
    selected: new Set(selected),
    overrides: new Map(overrides),
    suffixOverrides: new Map(suffixOverrides),
    settings: settings(patch),
    currentTorrentName,
    seasonExplicit,
  })

describe('defaultSettings', () => {
  it('prefills series, year, and season from the torrent name', () => {
    // act
    const defaults = defaultSettings('the.show.2024.S02.1080p.WEB-DL')

    // assert
    expect(defaults).toStrictEqual({
      series: 'The Show',
      year: '2024',
      includeTitle: true,
      includeSeason: true,
      includeYear: false,
      season: '2',
      startEpisode: '1',
    })
  })
})

describe('preselectCards', () => {
  it('selects regular videos plus uniquely matched subtitle and audio sidecars', () => {
    // arrange
    const files = [
      file(0, 'Old/Season 1/01.mkv'),
      file(1, 'Old/Season 1/01.en.srt'),
      file(2, 'Old/Season 1/01.mp3'),
      file(3, 'Old/Season 1/info.nfo'),
      file(4, 'Old/Season 1/sample.mkv'),
      file(5, 'Old/Season 1/sample.en.srt'),
      file(6, 'Old/Season 1/Extras/interview.mkv'),
      file(7, 'Old/Season 1/Extras/interview.en.srt'),
      file(8, 'Old/Season 1/02.MP4'),
      file(9, 'Old/Season 1/02.en.srt'),
      file(10, 'Old/Season 1/99.en.srt'),
      file(11, 'S1/03.mkv'),
      file(12, 'S2/03.mkv'),
      file(13, 'Other/03.en.srt'),
    ]

    // act
    const selected = preselectCards(files)

    // assert
    expect([...selected]).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('preselects NC folder and creditless opening/ending videos as folder files, not episodes', () => {
    // arrange
    const files = [
      file(0, 'Old/NC/Show - Creditless Ending 01.mkv'),
      file(1, 'Old/NC/Show - Creditless Opening 01.mkv'),
      file(2, 'Old/Show - Creditless Ending 02.mkv'),
      file(3, 'Old/01.mkv'),
      file(4, 'Old/01.en.srt'),
    ]

    // act
    const selected = preselectCards(files)

    // assert
    expect([...selected]).toStrictEqual([0, 1, 2, 3, 4])
  })

  it('preselects bonus, PV, and OVA videos as folder files', () => {
    // arrange
    const files = [
      file(0, 'Old/01.mkv'),
      file(1, 'Old/01.en.srt'),
      file(2, 'Old/fonts/arial.ttf'),
      file(3, 'Old/bonus/Show - Kai PV.mkv'),
      file(4, 'Old/Show OVA.mkv'),
      file(5, 'Old/Show CM.mkv'),
    ]

    // act
    const selected = preselectCards(files)

    // assert
    expect([...selected]).toStrictEqual([0, 1, 2, 3, 4, 5])
  })

  it('drops sidecars when their video is unselected and never keeps sample or extra videos', () => {
    // arrange
    const files = [
      file(0, 'Old/01.mkv'),
      file(1, 'Old/01.en.srt'),
      file(2, 'Old/sample.mkv'),
      file(3, 'Old/sample.en.srt'),
      file(4, 'Old/Extras/interview.mkv'),
    ]

    // act
    const withVideo = normalizeSelection(files, new Set([0, 1]))
    const withoutVideo = normalizeSelection(files, new Set([1]))
    const samplesOnly = normalizeSelection(files, new Set([2, 3, 4]))

    // assert
    expect([...withVideo]).toStrictEqual([0, 1])
    expect([...withoutVideo]).toStrictEqual([])
    expect([...samplesOnly]).toStrictEqual([])
  })
})

describe('resolveRenamePlan', () => {
  it('renames selected files in place and inherits sidecar numbering', () => {
    // arrange
    const files = [
      file(0, 'Old/Season 1/01.mkv'),
      file(1, 'Old/Season 1/02.mkv'),
      file(2, 'Old/Season 1/03.mkv'),
      file(3, 'Old/Season 1/01.en.srt'),
      file(4, 'Old/Season 1/info.nfo'),
      file(5, 'Old/Season 1/sample.mkv'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('Old/Season 1/01.mkv')).toMatchObject({
      selected: true,
      season: 1,
      episode: 1,
      targetPath: 'Old/Season 1/S01E01.mkv',
    })
    expect(row('Old/Season 1/02.mkv')?.targetPath).toBe('Old/Season 1/S01E02.mkv')
    expect(row('Old/Season 1/03.mkv')?.targetPath).toBe('Old/Season 1/S01E03.mkv')
    expect(row('Old/Season 1/01.en.srt')).toMatchObject({
      kind: 'sidecar',
      selectable: true,
      selected: true,
      season: 1,
      episode: 1,
      targetPath: 'Old/Season 1/S01E01.en.srt',
    })
    expect(row('Old/Season 1/info.nfo')).toMatchObject({
      selectable: true,
      selected: true,
      targetPath: 'Old/Season 1/info.nfo',
    })
    expect(row('Old/Season 1/sample.mkv')).toMatchObject({
      selectable: true,
      selected: true,
      targetPath: 'Old/Season 1/sample.mkv',
    })
    expect(plan.changes).toStrictEqual([
      {
        index: 3,
        oldPath: 'Old/Season 1/01.en.srt',
        newPath: 'Old/Season 1/S01E01.en.srt',
      },
      {
        index: 0,
        oldPath: 'Old/Season 1/01.mkv',
        newPath: 'Old/Season 1/S01E01.mkv',
      },
      {
        index: 1,
        oldPath: 'Old/Season 1/02.mkv',
        newPath: 'Old/Season 1/S01E02.mkv',
      },
      {
        index: 2,
        oldPath: 'Old/Season 1/03.mkv',
        newPath: 'Old/Season 1/S01E03.mkv',
      },
    ])
    expect(plan.torrentName).toBeNull()
    expect(plan.torrentNameChanged).toBe(false)
    expect(plan.canApply).toBe(true)
  })

  it('does not number creditless openings/endings as episodes', () => {
    // arrange
    const files = [
      file(0, 'A/NC/Creditless Ending 01 [DVDRip].mkv'),
      file(1, 'Z/Show - 01 [DVDRip].mkv'),
      file(2, 'Z/Show - 02 [DVDRip].mkv'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('A/NC/Creditless Ending 01 [DVDRip].mkv')).toMatchObject({
      selectable: false,
      selected: false,
      episode: null,
      targetPath: null,
    })
    expect(row('Z/Show - 01 [DVDRip].mkv')?.episode).toBe(1)
    expect(row('Z/Show - 02 [DVDRip].mkv')?.episode).toBe(2)
    expect(plan.cards.map((card) => card.videoIndex)).toStrictEqual([1, 2])
  })

  it('numbers bracket-tagged episodes and fractional specials without shifting', () => {
    // arrange
    const files = [
      file(0, 'NANA [DVDRip 1280x720 x264 FLAC]/NANA - 01 [DVDRip 1280x720 x264 FLAC].mkv'),
      file(1, 'NANA [DVDRip 1280x720 x264 FLAC]/NANA - 11 [DVDRip 1280x720 x264 FLAC].mkv'),
      file(2, 'NANA [DVDRip 1280x720 x264 FLAC]/NANA - 11.5 [DVDRip 1280x720 x264 FLAC].mkv'),
      file(3, 'NANA [DVDRip 1280x720 x264 FLAC]/NANA - 12 [DVDRip 1280x720 x264 FLAC].mkv'),
      file(4, 'NANA [DVDRip 1280x720 x264 FLAC]/NANA - 47 [DVDRip 1280x720 x264 FLAC].mkv'),
      file(5, 'NANA [DVDRip 1280x720 x264 FLAC]/RUS Sound/[MCA]/NANA - 01 [DVDRip 1280x720 x264 FLAC].mka'),
      file(6, 'NANA [DVDRip 1280x720 x264 FLAC]/RUS Subs/NANA - 01 [DVDRip 1280x720 x264 FLAC].ass'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({
      files,
      selected,
      series: 'Nana',
      includeTitle: true,
      includeSeason: true,
    })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/NANA - 01 [DVDRip 1280x720 x264 FLAC].mkv')?.targetPath).toBe(
      'Nana/Season 01/S01E01.mkv',
    )
    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/NANA - 11 [DVDRip 1280x720 x264 FLAC].mkv')?.targetPath).toBe(
      'Nana/Season 01/S01E11.mkv',
    )
    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/NANA - 11.5 [DVDRip 1280x720 x264 FLAC].mkv')?.targetPath).toBe(
      'Nana/Season 01/S01E11.5.mkv',
    )
    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/NANA - 12 [DVDRip 1280x720 x264 FLAC].mkv')?.targetPath).toBe(
      'Nana/Season 01/S01E12.mkv',
    )
    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/NANA - 47 [DVDRip 1280x720 x264 FLAC].mkv')?.targetPath).toBe(
      'Nana/Season 01/S01E47.mkv',
    )
    expect(
      row('NANA [DVDRip 1280x720 x264 FLAC]/RUS Sound/[MCA]/NANA - 01 [DVDRip 1280x720 x264 FLAC].mka')?.targetPath,
    ).toBe('Nana/Season 01/RUS Sound/[MCA]/S01E01.mka')
    expect(row('NANA [DVDRip 1280x720 x264 FLAC]/RUS Subs/NANA - 01 [DVDRip 1280x720 x264 FLAC].ass')?.targetPath).toBe(
      'Nana/Season 01/RUS Subs/S01E01.ass',
    )
    expect(plan.canApply).toBe(true)
  })

  it('does not number bonus, PV, or OVA videos as episodes', () => {
    // arrange
    const files = [
      file(0, 'A/bonus/Show - Kai PV [DVDRip].mkv'),
      file(1, 'A/Show OVA [DVDRip].mkv'),
      file(2, 'Z/Show - 01 [DVDRip].mkv'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('A/bonus/Show - Kai PV [DVDRip].mkv')).toMatchObject({
      selectable: false,
      selected: false,
      episode: null,
      targetPath: null,
    })
    expect(row('A/Show OVA [DVDRip].mkv')).toMatchObject({
      selectable: false,
      selected: false,
      episode: null,
      targetPath: null,
    })
    expect(row('Z/Show - 01 [DVDRip].mkv')?.episode).toBe(1)
    expect(plan.cards.map((card) => card.videoIndex)).toStrictEqual([2])
  })

  it('does not number BD menu entries as episodes', () => {
    // arrange
    const files = [
      file(0, 'A/BD menu/Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv'),
      file(1, 'Z/Show 01 [BDrip 1920x1080 x264 FLAC].mkv'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('A/BD menu/Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv')).toMatchObject({
      selectable: false,
      selected: false,
      episode: null,
      targetPath: null,
    })
    expect(row('Z/Show 01 [BDrip 1920x1080 x264 FLAC].mkv')?.episode).toBe(1)
    expect(plan.cards.map((card) => card.videoIndex)).toStrictEqual([1])
  })

  it('groups other files under sidecar directories into folder cards and moves them with the video', () => {
    // arrange
    const files = [
      file(0, 'Show/01.mkv'),
      file(1, 'Show/eng sub/01.en.srt'),
      file(2, 'Show/eng sub/fonts_FuktLogik/arial.ttf'),
      file(3, 'Show/eng sub/fonts_Hauu~/arial.ttf'),
      file(4, 'Show/eng sub/Comment.txt'),
      file(5, 'Show/info.nfo'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected, series: 'My Show', includeTitle: true, includeSeason: true })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(plan.folderCards).toStrictEqual([
      { dir: 'Show', fileIndexes: [5] },
      { dir: 'Show/eng sub', fileIndexes: [4] },
      { dir: 'Show/eng sub/fonts_FuktLogik', fileIndexes: [2] },
      { dir: 'Show/eng sub/fonts_Hauu~', fileIndexes: [3] },
    ])
    expect(row('Show/eng sub/fonts_FuktLogik/arial.ttf')).toMatchObject({
      selectable: true,
      selected: true,
      targetPath: 'My Show/Season 01/eng sub/fonts_FuktLogik/arial.ttf',
    })
    expect(row('Show/eng sub/fonts_Hauu~/arial.ttf')?.targetPath).toBe(
      'My Show/Season 01/eng sub/fonts_Hauu~/arial.ttf',
    )
    expect(row('Show/eng sub/Comment.txt')?.targetPath).toBe('My Show/Season 01/eng sub/Comment.txt')
    expect(row('Show/info.nfo')).toMatchObject({
      selectable: true,
      selected: true,
      targetPath: 'My Show/Season 01/info.nfo',
    })
    expect(plan.canApply).toBe(true)
  })

  it('disables folder cards when selected videos span seasons', () => {
    // arrange
    const files = [
      file(0, 'Old/Season 1/01.mkv'),
      file(1, 'Old/Season 1/01.en.srt'),
      file(2, 'Old/Season 1/fonts/arial.ttf'),
      file(3, 'Old/Season 2/02.mkv'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected, series: 'My Show', includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((item) => item.path === 'Old/Season 1/fonts/arial.ttf')).toMatchObject({
      selectable: false,
      selected: false,
      targetPath: null,
    })
  })

  it('moves scans and menu files with the folder, keeping their names', () => {
    // arrange
    const files = [
      file(0, 'Show [BDRip] [1080p]/[Yousei-raws] Show 01 [BDrip 1920x1080 x264 FLAC].mkv'),
      file(1, 'Show [BDRip] [1080p]/Scans/Scans (Vol 1)/01.jpg'),
      file(2, 'Show [BDRip] [1080p]/BD menu/[Yousei-raws] Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv'),
      file(3, 'Show [BDRip] [1080p]/RUS Subs/[Yousei-raws] Show 01 [BDrip 1920x1080 x264 FLAC].ass'),
    ]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected, series: 'Show', includeTitle: true, includeSeason: true })

    // assert
    const row = (path: string) => plan.rows.find((item) => item.path === path)

    expect(row('Show [BDRip] [1080p]/Scans/Scans (Vol 1)/01.jpg')?.targetPath).toBe(
      'Show/Season 01/Scans/Scans (Vol 1)/01.jpg',
    )
    expect(
      row('Show [BDRip] [1080p]/BD menu/[Yousei-raws] Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv'),
    ).toMatchObject({
      episode: null,
      targetPath: 'Show/Season 01/BD menu/[Yousei-raws] Show (BD menu Vol 1) [BDrip 1920x1080 x264 FLAC].mkv',
    })
    expect(plan.folderCards).toStrictEqual([
      { dir: 'Show [BDRip] [1080p]/BD menu', fileIndexes: [2] },
      { dir: 'Show [BDRip] [1080p]/Scans/Scans (Vol 1)', fileIndexes: [1] },
    ])
    expect(plan.canApply).toBe(true)
  })

  it('keeps files above the anchor video directory in place in a disabled folder card', () => {
    // arrange
    const files = [file(0, 'Show/Season 1/01.mkv'), file(1, 'Show/Season 1/01.en.srt'), file(2, 'Scans/01.jpg')]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected, series: 'My Show', includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((item) => item.path === 'Scans/01.jpg')).toMatchObject({
      selectable: false,
      selected: false,
      targetPath: null,
    })
    expect(plan.folderCards).toStrictEqual([{ dir: 'Scans', fileIndexes: [2] }])
  })

  it('puts unmatched sidecars in a folder card with their name unchanged', () => {
    // arrange
    const files = [file(0, 'Show/01.mkv'), file(1, 'Show/eng sub/99.en.srt')]
    const selected = preselectCards(files)

    // act
    const plan = resolve({ files, selected, series: 'My Show', includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((item) => item.path === 'Show/eng sub/99.en.srt')).toMatchObject({
      selectable: true,
      selected: true,
      targetPath: 'My Show/Season 01/eng sub/99.en.srt',
    })
    expect(plan.folderCards).toStrictEqual([{ dir: 'Show/eng sub', fileIndexes: [1] }])
  })

  it('groups each regular video with its uniquely matched sidecars into cards', () => {
    // arrange
    const files = [
      file(0, 'Old/01.mkv'),
      file(1, 'Old/01.en.srt'),
      file(2, 'Old/rus/01.ru.srt'),
      file(3, 'S2/02.mkv'),
      file(4, 'S1/03.mkv'),
      file(5, 'S2/03.mkv'),
      file(6, 'Other/03.en.srt'),
      file(7, 'Old/sample.mkv'),
    ]

    // act
    const plan = resolve({ files, selected: [0, 3] })

    // assert
    expect(plan.cards).toStrictEqual([
      { videoIndex: 0, sidecarIndexes: [1, 2] },
      { videoIndex: 4, sidecarIndexes: [] },
      { videoIndex: 3, sidecarIndexes: [] },
      { videoIndex: 5, sidecarIndexes: [] },
    ])
    expect(plan.rows.find((row) => row.index === 6)).toMatchObject({ selectable: false, matchedVideoIndex: null })
    expect(plan.rows.find((row) => row.index === 7)).toMatchObject({ selectable: false })
  })

  it('falls back to the next unused episode from Start episode per season', () => {
    // arrange
    const files = [file(0, 'Old/02.mkv'), file(1, 'Old/extra.mkv')]

    // act
    const plan = resolve({ files, selected: [0, 1], startEpisode: '2' })

    // assert
    expect(plan.rows.find((row) => row.path === 'Old/02.mkv')?.episode).toBe(2)
    expect(plan.rows.find((row) => row.path === 'Old/extra.mkv')?.episode).toBe(3)
    expect(plan.changes.map((change) => change.newPath)).toStrictEqual(['Old/S01E02.mkv', 'Old/S01E03.mkv'])
  })

  it('guesses season and episode from parent folders and filenames', () => {
    // arrange
    const files = [file(0, 'Солдаты 3/10 серия.mkv')]

    // act
    const plan = resolve({ files, selected: [0], series: 'Солдаты', currentTorrentName: 'Солдаты 3' })

    // assert
    expect(plan.rows[0]).toMatchObject({ season: 3, episode: 10 })
    expect(plan.changes[0].newPath).toBe('Солдаты 3/S03E10.mkv')
    expect(plan.torrentName).toBeNull()
  })

  it('uses a guessed folder season for files that only have an episode fallback', () => {
    // arrange
    const files = [file(0, 'Солдаты 3/extra.mkv')]

    // act
    const plan = resolve({ files, selected: [0], startEpisode: '5' })

    // assert
    expect(plan.rows[0]).toMatchObject({ season: 3, episode: 5 })
    expect(plan.changes[0].newPath).toBe('Солдаты 3/S03E05.mkv')
  })

  it('keeps different folder-guessed seasons when the top Season is not explicit', () => {
    // arrange
    const files = [file(0, 'Солдаты 1/01 серия.mkv'), file(1, 'Солдаты 2/02 серия.mkv')]

    // act
    const plan = resolve({ files, selected: [0, 1] })

    // assert
    expect(plan.rows.map((row) => row.season)).toStrictEqual([1, 2])
    expect(plan.changes.map((change) => change.newPath)).toStrictEqual(['Солдаты 1/S01E01.mkv', 'Солдаты 2/S02E02.mkv'])
    expect(plan.torrentName).toBeNull()
  })

  it('lets an explicitly set top Season field override folder guesses', () => {
    // arrange
    const files = [file(0, 'Солдаты 3/10 серия.mkv')]

    // act
    const plan = resolve({ files, selected: [0], season: 2, seasonExplicit: true })

    // assert
    expect(plan.rows[0]).toMatchObject({ season: 2, episode: 10 })
    expect(plan.changes[0].newPath).toBe('Солдаты 3/S02E10.mkv')
    expect(plan.torrentName).toBeNull()
  })

  it('builds the target tree from save path according to the path checkboxes', () => {
    // arrange
    const files = [file(0, 'Old.Release/Season 1/01.mkv')]
    const target = (patch: Partial<RenameSettings>) =>
      resolve({ files, selected: [0], series: 'My Show: Part 2', ...patch }).changes[0]?.newPath

    // act & assert
    expect(target({})).toBe('Old.Release/Season 1/S01E01.mkv')
    expect(target({ includeTitle: true })).toBe('My Show - Part 2/S01E01.mkv')
    expect(target({ includeSeason: true })).toBe('Season 01/S01E01.mkv')
    expect(target({ includeTitle: true, includeSeason: true })).toBe('My Show - Part 2/Season 01/S01E01.mkv')
    expect(target({ includeTitle: true, includeYear: true })).toBe('My Show - Part 2 (2024)/S01E01.mkv')
    expect(target({ includeTitle: true, includeSeason: true, includeYear: true })).toBe(
      'My Show - Part 2 (2024)/Season 01/S01E01.mkv',
    )
  })

  it('uses each row season for the season folder and torrent name when overridden', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/02.mkv')]
    const overrides: [number, RowOverride][] = [[1, { season: '2', episode: '1' }]]

    // act
    const plan = resolve({
      files,
      selected: [0, 1],
      overrides,
      includeTitle: true,
      includeSeason: true,
    })

    // assert
    expect(plan.changes.map((change) => change.newPath)).toStrictEqual([
      'My Show/Season 01/S01E01.mkv',
      'My Show/Season 02/S02E01.mkv',
    ])
    expect(plan.torrentName).toBe('My Show')
  })

  it('renames checked sidecars to follow their matching video, including suffix and folder', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/01.en.srt'), file(2, 'Old/02.mkv'), file(3, 'Old/02.forced.ass')]

    // act
    const plan = resolve({
      files,
      selected: [0, 1, 2, 3],
      includeTitle: true,
    })

    // assert
    expect(plan.changes.map((change) => change.newPath)).toStrictEqual([
      'My Show/S01E01.en.srt',
      'My Show/S01E01.mkv',
      'My Show/S01E02.forced.ass',
      'My Show/S01E02.mkv',
    ])
  })

  it('disables and removes sidecars without a unique matching checked video', () => {
    // arrange
    const files = [file(0, 'S1/01.mkv'), file(1, 'S2/01.mkv'), file(2, 'Other/01.en.srt')]

    // act
    const normalized = normalizeSelection(files, new Set([0, 1, 2]))
    const plan = resolve({ files, selected: normalized })

    // assert
    expect([...normalized]).toStrictEqual([0, 1])
    expect(plan.rows.find((row) => row.index === 2)).toMatchObject({
      selectable: false,
      selected: false,
      targetPath: null,
    })
  })

  it('matches an ambiguous-stem sidecar in the same folder', () => {
    // arrange
    const files = [file(0, 'S1/01.mkv'), file(1, 'S2/01.mkv'), file(2, 'S1/01.en.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1, 2] })

    // assert
    expect(plan.rows.find((row) => row.index === 2)?.targetPath).toBe('S1/S01E01.en.srt')
  })

  it('orders rows by folder and natural filename order', () => {
    // arrange
    const files = [
      file(0, 'B/10.mkv'),
      file(1, 'A/2.mkv'),
      file(2, 'A/10.mkv'),
      file(3, 'A/1.mkv'),
      file(4, 'root.mkv'),
    ]

    // act
    const plan = resolve({ files, selected: [0, 1, 2, 3, 4] })

    // assert
    expect(plan.rows.map((row) => row.path)).toStrictEqual(['root.mkv', 'A/1.mkv', 'A/2.mkv', 'A/10.mkv', 'B/10.mkv'])
  })

  it('validates top fields, row overrides, and Year requirements', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv')]

    // act
    const missingSeries = resolve({ files, selected: [0], series: ':::', includeTitle: true })
    const invalidNumbers = resolve({ files, selected: [0], season: '', startEpisode: '-1' })
    const missingYear = resolve({
      files,
      selected: [0],
      includeTitle: true,
      includeYear: true,
      year: '20',
    })
    const invalidOverride = resolve({
      files,
      selected: [0],
      overrides: [[0, { season: '', episode: '2' }]],
    })

    // assert
    expect(missingSeries.errors).toContain('Series is required')
    expect(missingSeries.canApply).toBe(false)
    expect(invalidNumbers.errors).toContain('Season must be a non-negative whole number')
    expect(invalidNumbers.errors).toContain('Start episode must be a non-negative whole number')
    expect(missingYear.errors).toContain('Year must be 4 digits')
    expect(missingYear.rows[0].targetPath).toBeNull()
    expect(missingYear.canApply).toBe(false)
    expect(invalidOverride.rows[0].errors).toContain('Season must be a non-negative whole number')
    expect(invalidOverride.canApply).toBe(false)
  })

  it('ignores Year when Title is unchecked', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv')]

    // act
    const plan = resolve({ files, selected: [0], includeTitle: false, includeYear: true, year: '' })

    // assert
    expect(plan.errors).toStrictEqual([])
    expect(plan.changes[0].newPath).toBe('Old/S01E01.mkv')
  })

  it('blocks duplicate targets and targets that already exist', () => {
    // arrange
    const duplicateFiles = [file(0, 'Old/01.mkv'), file(1, 'Old/01 - copy.mkv')]
    const existingFiles = [file(0, 'Old/01.mkv'), file(1, 'Old/S01E01.mkv')]

    // act
    const duplicate = resolve({ files: duplicateFiles, selected: [0, 1] })
    const existing = resolve({ files: existingFiles, selected: [0] })

    // assert
    expect(duplicate.rows.every((row) => row.errors.includes('Duplicate target path'))).toBe(true)
    expect(duplicate.canApply).toBe(false)
    expect(existing.rows[0].errors).toContain('Target path already exists')
    expect(existing.canApply).toBe(false)
  })

  it('allows applying when only the torrent display name changes', () => {
    // arrange
    const files = [file(0, 'My Show/S01E01.mkv')]

    // act
    const changed = resolve({ files, selected: [0], includeTitle: true })
    const unchanged = resolve({ files, selected: [0], includeTitle: true, currentTorrentName: 'My Show' })

    // assert
    expect(changed.changes).toStrictEqual([])
    expect(changed.torrentNameChanged).toBe(true)
    expect(changed.canApply).toBe(true)
    expect(unchanged.canApply).toBe(false)
  })
})

describe('normalizeSidecarSuffix', () => {
  it('normalizes suffixes to a single leading dot and strips unsafe characters', () => {
    // arrange & act & assert
    expect(normalizeSidecarSuffix('')).toBe('')
    expect(normalizeSidecarSuffix('   ')).toBe('')
    expect(normalizeSidecarSuffix('en')).toBe('.en')
    expect(normalizeSidecarSuffix('.en')).toBe('.en')
    expect(normalizeSidecarSuffix('..en.forced')).toBe('.en.forced')
    expect(normalizeSidecarSuffix('  .en.forced  ')).toBe('.en.forced')
    expect(normalizeSidecarSuffix('.en/forced')).toBe('.enforced')
    expect(normalizeSidecarSuffix('en\\forced')).toBe('.enforced')
    expect(normalizeSidecarSuffix('.en\u0001forced')).toBe('.enforced')
    expect(normalizeSidecarSuffix('/')).toBe('')
    expect(normalizeSidecarSuffix('...')).toBe('')
  })
})

describe('relativeDirOffset', () => {
  it('returns the relative offset for equal and nested directories', () => {
    // arrange & act & assert
    expect(relativeDirOffset('Show/s1', 'Show/s1')).toBe('')
    expect(relativeDirOffset('Show/s1', 'Show/s1/rus')).toBe('rus')
    expect(relativeDirOffset('Show/s1', 'Show/s1/rus/deep')).toBe('rus/deep')
    expect(relativeDirOffset('', '')).toBe('')
    expect(relativeDirOffset('', 'rus')).toBe('rus')
    expect(relativeDirOffset('', 'a/b')).toBe('a/b')
  })

  it('returns null for parent or disjoint directories', () => {
    // arrange & act & assert
    expect(relativeDirOffset('Show/s1', 'Show')).toBeNull()
    expect(relativeDirOffset('Show/s1', '')).toBeNull()
    expect(relativeDirOffset('Show/s1', 'Subs')).toBeNull()
    expect(relativeDirOffset('Show', 'Show2/x')).toBeNull()
    expect(relativeDirOffset('a/b', 'a/bc')).toBeNull()
  })
})

describe('sidecar relative offsets and suffix overrides', () => {
  it('applies the relative offset to the rebuilt video directory', () => {
    // arrange
    const files = [file(0, 'Show.Title/s1/Ep02.mkv'), file(1, 'Show.Title/s1/rus/Ep02.ru.srt')]

    // act
    const plan = resolve({
      files,
      selected: [0, 1],
      series: 'Show Title',
      includeTitle: true,
      includeSeason: true,
    })

    // assert
    expect(plan.rows.find((row) => row.index === 0)?.targetPath).toBe('Show Title/Season 01/S01E02.mkv')
    expect(plan.rows.find((row) => row.index === 1)).toMatchObject({
      targetPath: 'Show Title/Season 01/rus/S01E02.ru.srt',
      suffix: '.ru',
    })
  })

  it('keeps a same-directory sidecar in the rebuilt directory', () => {
    // arrange
    const files = [file(0, 'Synthetic/01.mkv'), file(1, 'Synthetic/01.en.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1], includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((row) => row.index === 1)?.targetPath).toBe('My Show/Season 01/S01E01.en.srt')
  })

  it('preserves original directories in place when Title and Season are off', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/rus/01.ru.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1] })

    // assert
    expect(plan.rows.find((row) => row.index === 0)?.targetPath).toBe('Old/S01E01.mkv')
    expect(plan.rows.find((row) => row.index === 1)?.targetPath).toBe('Old/rus/S01E01.ru.srt')
  })

  it('keeps parent-directory sidecars in their own directory while the video moves', () => {
    // arrange
    const files = [file(0, 'Show/s1/01.mkv'), file(1, 'Show/01.en.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1], includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((row) => row.index === 0)?.targetPath).toBe('My Show/Season 01/S01E01.mkv')
    expect(plan.rows.find((row) => row.index === 1)?.targetPath).toBe('Show/S01E01.en.srt')
  })

  it('keeps separate-tree sidecars in their own directory while the video moves', () => {
    // arrange
    const files = [file(0, 'Show/s1/01.mkv'), file(1, 'Subs/01.en.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1], includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((row) => row.index === 1)?.targetPath).toBe('Subs/S01E01.en.srt')
  })

  it('applies a subfolder offset when the video is at the torrent root', () => {
    // arrange
    const files = [file(0, '01.mkv'), file(1, 'rus/01.en.srt')]

    // act
    const plan = resolve({ files, selected: [0, 1], includeTitle: true, includeSeason: true })

    // assert
    expect(plan.rows.find((row) => row.index === 0)?.targetPath).toBe('My Show/Season 01/S01E01.mkv')
    expect(plan.rows.find((row) => row.index === 1)?.targetPath).toBe('My Show/Season 01/rus/S01E01.en.srt')
  })

  it('uses normalized suffix overrides, including empty, over the matched suffix', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/01.en.srt'), file(2, 'Old/02.mkv'), file(3, 'Old/02.en.srt')]

    // act
    const plan = resolve({
      files,
      selected: [0, 1, 2, 3],
      suffixOverrides: [
        [1, 'ru'],
        [3, ''],
      ],
    })

    // assert
    expect(plan.rows.find((row) => row.index === 0)).toMatchObject({ suffix: '' })
    expect(plan.rows.find((row) => row.index === 1)).toMatchObject({ suffix: '.en', targetPath: 'Old/S01E01.ru.srt' })
    expect(plan.rows.find((row) => row.index === 3)).toMatchObject({ suffix: '.en', targetPath: 'Old/S01E02.srt' })
  })

  it('blocks apply when suffix overrides create duplicate targets', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/01.en.srt'), file(2, 'Old/01.ru.srt')]

    // act
    const plan = resolve({
      files,
      selected: [0, 1, 2],
      suffixOverrides: [
        [1, ''],
        [2, ''],
      ],
    })

    // assert
    expect(
      plan.rows.filter((row) => row.kind === 'sidecar').every((row) => row.errors.includes('Duplicate target path')),
    ).toBe(true)
    expect(plan.canApply).toBe(false)
  })
})

describe('torrent name gating', () => {
  it('returns null and skips the series requirement when Title is off', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv')]

    // act
    const plan = resolve({ files, selected: [0], series: ':::', includeTitle: false })

    // assert
    expect(plan.errors).toStrictEqual([])
    expect(plan.torrentName).toBeNull()
    expect(plan.torrentNameChanged).toBe(false)
    expect(plan.canApply).toBe(true)
  })

  it('includes year and single season only when their toggles are on', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv')]

    // act
    const withYearAndSeason = resolve({
      files,
      selected: [0],
      includeTitle: true,
      includeSeason: true,
      includeYear: true,
    })
    const titleOnly = resolve({ files, selected: [0], includeTitle: true, includeYear: true })
    const titleAndSeason = resolve({ files, selected: [0], includeTitle: true, includeSeason: true })

    // assert
    expect(withYearAndSeason.torrentName).toBe('My Show (2024) Season 1')
    expect(titleOnly.torrentName).toBe('My Show (2024)')
    expect(titleAndSeason.torrentName).toBe('My Show Season 1')
  })

  it('omits the season suffix when seasons differ or are unresolved', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv'), file(1, 'Old/02.mkv')]

    // act
    const differing = resolve({
      files,
      selected: [0, 1],
      includeTitle: true,
      includeSeason: true,
      overrides: [[1, { season: '2', episode: '1' }]],
    })
    const unresolved = resolve({
      files: [file(0, 'Old/01.mkv')],
      selected: [0],
      includeTitle: true,
      includeSeason: true,
      season: '',
    })

    // assert
    expect(differing.torrentName).toBe('My Show')
    expect(unresolved.torrentName).toBe('My Show')
  })

  it('returns null when Title is on but no videos are selected', () => {
    // arrange
    const files = [file(0, 'Old/01.mkv')]

    // act
    const plan = resolve({ files, selected: [], includeTitle: true, includeSeason: true })

    // assert
    expect(plan.torrentName).toBeNull()
    expect(plan.canApply).toBe(false)
  })
})
