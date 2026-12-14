import { describe, expect, it } from 'vitest'
import type { TorrentFile } from '@/shared/api'
import { createSubtitleFormState, resolveSubtitlePlan } from './plan'

const file = (index: number, name: string): TorrentFile => ({
  index,
  name,
  priority: 1,
  progress: 1,
  size: 100,
})

const planFor = (
  files: TorrentFile[],
  patch: Partial<{
    selected: Set<string>
    folderLanguages: Map<string, string>
    rowLanguageOverrides: Map<string, string>
    videoPicks: Map<string, number>
    asideFolders: Map<string, string>
  }> = {},
) => {
  const initial = createSubtitleFormState(files)

  return resolveSubtitlePlan({
    files,
    selected: patch.selected ?? initial.selected,
    folderLanguages: patch.folderLanguages ?? initial.folderLanguages,
    rowLanguageOverrides: patch.rowLanguageOverrides ?? initial.rowLanguageOverrides,
    videoPicks: patch.videoPicks ?? initial.videoPicks,
    asideFolders: patch.asideFolders ?? initial.asideFolders,
  })
}

const rowByPath = (plan: ReturnType<typeof resolveSubtitlePlan>, path: string) =>
  plan.rows.find((row) => row.paths.includes(path))

const requireRow = (plan: ReturnType<typeof resolveSubtitlePlan>, path: string) => {
  const row = rowByPath(plan, path)
  if (!row) {
    throw new Error(`Row not found: ${path}`)
  }
  return row
}

describe('resolveSubtitlePlan', () => {
  it('matches misplaced subtitles to videos and ignores audio, in-place subtitles, and unmatched files', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Show - 02.mkv'),
      file(2, 'Root/Русские субтитры [Dreamers Team]/Show - 01.ass'),
      file(3, 'Root/Русские субтитры [Dreamers Team]/Show - 02.ass'),
      file(4, 'Root/Русская озвучка/Show - 01.mka'),
      file(5, 'Root/Show - 01.en.srt'),
      file(6, 'Root/Русские субтитры [Dreamers Team]/Show - 99.ass'),
    ]

    // act
    const state = createSubtitleFormState(files)
    const plan = planFor(files, state)

    // assert
    expect(state.folderLanguages.get('Root/Русские субтитры [Dreamers Team]')).toBe('ru')
    expect(plan.rows.map((row) => row.paths[0])).toStrictEqual([
      'Root/Русские субтитры [Dreamers Team]/Show - 01.ass',
      'Root/Русские субтитры [Dreamers Team]/Show - 02.ass',
      'Root/Русские субтитры [Dreamers Team]/Show - 99.ass',
    ])

    const first = plan.rows[0]
    expect(first).toMatchObject({
      videoIndex: 0,
      selected: true,
      selectable: true,
      language: 'ru',
      targetPaths: ['Root/Show - 01.ru.ass'],
    })
    expect(plan.rows[1]).toMatchObject({
      videoIndex: 1,
      selected: true,
      targetPaths: ['Root/Show - 02.ru.ass'],
    })
    expect(plan.rows[2]).toMatchObject({
      videoIndex: null,
      selected: false,
      selectable: false,
      targetPaths: [],
    })
    expect(plan.changes).toStrictEqual([
      { index: 2, oldPath: 'Root/Русские субтитры [Dreamers Team]/Show - 01.ass', newPath: 'Root/Show - 01.ru.ass' },
      { index: 3, oldPath: 'Root/Русские субтитры [Dreamers Team]/Show - 02.ass', newPath: 'Root/Show - 02.ru.ass' },
    ])
  })

  it('numbers duplicate same-language targets among selected rows in natural path order', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Subs/Русские A/Show - 01.ass'),
      file(2, 'Root/Subs/Русские B/Show - 01.ass'),
      file(3, 'Root/Subs/Русские C/Show - 01.srt'),
    ]
    const initial = createSubtitleFormState(files)

    // act
    const all = planFor(files, initial)
    const first = requireRow(all, 'Root/Subs/Русские A/Show - 01.ass')
    const second = requireRow(all, 'Root/Subs/Русские B/Show - 01.ass')
    const third = requireRow(all, 'Root/Subs/Русские C/Show - 01.srt')

    // assert
    expect(first.targetPaths).toStrictEqual(['Root/Show - 01.ru.ass'])
    expect(second.targetPaths).toStrictEqual(['Root/Show - 01.ru.2.ass'])
    expect(third.targetPaths).toStrictEqual(['Root/Show - 01.ru.3.srt'])
    expect(all.canApply).toBe(true)

    // act: skip the first row, numbering closes the gap
    const selected = new Set(initial.selected)
    selected.delete(first.key)
    const withoutFirst = planFor(files, { selected })

    // assert
    expect(rowByPath(withoutFirst, second.paths[0])?.targetPaths).toStrictEqual(['Root/Show - 01.ru.ass'])
    expect(rowByPath(withoutFirst, third.paths[0])?.targetPaths).toStrictEqual(['Root/Show - 01.ru.2.srt'])
  })

  it('treats same-stem idx/sub files as one subtitle unit sharing a numbering slot', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Subs/Русские A/Show - 01.idx'),
      file(2, 'Root/Subs/Русские A/Show - 01.sub'),
      file(3, 'Root/Subs/Русские B/Show - 01.idx'),
      file(4, 'Root/Subs/Русские B/Show - 01.sub'),
    ]
    const initial = createSubtitleFormState(files)

    // act
    const plan = planFor(files, initial)

    // assert
    const pairA = rowByPath(plan, 'Root/Subs/Русские A/Show - 01.idx')
    const pairB = rowByPath(plan, 'Root/Subs/Русские B/Show - 01.idx')
    expect(pairA?.paths).toStrictEqual(['Root/Subs/Русские A/Show - 01.idx', 'Root/Subs/Русские A/Show - 01.sub'])
    expect(pairA?.targetPaths).toStrictEqual(['Root/Show - 01.ru.idx', 'Root/Show - 01.ru.sub'])
    expect(pairB?.targetPaths).toStrictEqual(['Root/Show - 01.ru.2.idx', 'Root/Show - 01.ru.2.sub'])
    expect(initial.selected.size).toBe(2)
  })

  it('leaves ambiguous stems unmatched and supports manual video assignment', () => {
    // arrange
    const files = [
      file(0, 'Root/A/Show - 01.mkv'),
      file(1, 'Root/B/Show - 01.mkv'),
      file(2, 'Root/Subs/English/Show - 01.ass'),
    ]
    const initial = createSubtitleFormState(files)
    const row = requireRow(planFor(files, initial), files[2].name)

    // assert: ambiguous matches stay unmatched and unchecked
    expect(row.videoIndex).toBeNull()
    expect(row.selectable).toBe(false)
    expect(initial.selected.has(row.key)).toBe(false)

    // act: pick one video manually
    const plan = planFor(files, {
      selected: new Set([row.key]),
      videoPicks: new Map([[row.key, 1]]),
    })

    // assert
    expect(rowByPath(plan, files[2].name)).toMatchObject({
      videoIndex: 1,
      manual: true,
      language: 'en',
      targetPaths: ['Root/B/Show - 01.en.ass'],
    })
    expect(plan.canApply).toBe(true)
  })

  it('excludes sample and extra videos from matching and video candidates', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Extras/interview.mkv'),
      file(2, 'Root/Subs/English/Show - 01.ass'),
      file(3, 'Root/Subs/English/sample.ass'),
      file(4, 'Root/sample.mkv'),
    ]

    // act
    const plan = planFor(files)

    // assert
    expect(plan.videos.map((video) => video.path)).toStrictEqual(['Root/Show - 01.mkv'])
    expect(rowByPath(plan, 'Root/Subs/English/Show - 01.ass')?.selectable).toBe(true)
    expect(rowByPath(plan, 'Root/Subs/English/sample.ass')?.selectable).toBe(false)
  })

  it('moves only colliding existing subtitles aside and suggests a folder per destination folder', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Show - 01.ru.ass'),
      file(2, 'Root/Show - 01.en.ass'),
      file(3, 'Root/Subs/Русские/Show - 01.ass'),
    ]
    const initial = createSubtitleFormState(files)

    // act
    const plan = planFor(files, initial)

    // assert
    expect(plan.collisionFolders).toStrictEqual([
      {
        dir: 'Root',
        folder: 'ru',
        suggested: 'ru',
        existingPaths: ['Root/Show - 01.ru.ass'],
        moves: [
          {
            index: 1,
            oldPath: 'Root/Show - 01.ru.ass',
            newPath: 'Root/ru/Show - 01.ru.ass',
          },
        ],
        errors: [],
      },
    ])
    expect(plan.asideMoves).toStrictEqual(plan.collisionFolders[0].moves)
    expect(plan.canApply).toBe(true)

    // act: custom folder name
    const custom = planFor(files, {
      asideFolders: new Map([['Root', 'orig']]),
    })

    // assert
    expect(custom.collisionFolders[0].folder).toBe('orig')
    expect(custom.asideMoves[0].newPath).toBe('Root/orig/Show - 01.ru.ass')

    // act: invalid folder blocks apply
    const invalid = planFor(files, {
      asideFolders: new Map([['Root', '../orig']]),
    })

    // assert
    expect(invalid.collisionFolders[0].errors).toContain('Folder name contains invalid characters')
    expect(invalid.canApply).toBe(false)

    // act: aside target already exists blocks apply
    const occupied = [...files, file(4, 'Root/orig/Show - 01.ru.ass')]
    const blocked = planFor(occupied, {
      asideFolders: new Map([['Root', 'orig']]),
    })

    // assert
    expect(blocked.collisionFolders[0].errors).toContain('Target path already exists: Root/orig/Show - 01.ru.ass')
    expect(blocked.canApply).toBe(false)
  })

  it('keeps a separate collision folder prompt for each destination folder', () => {
    // arrange
    const files = [
      file(0, 'Root/Season 1/Show - 01.mkv'),
      file(1, 'Root/Season 1/Show - 01.ru.ass'),
      file(2, 'Root/Season 2/Show - 02.mkv'),
      file(3, 'Root/Season 2/Show - 02.und.ass'),
      file(4, 'Root/Subs/Русские/Show - 01.ass'),
      file(5, 'Root/Subs/Misc/Show - 02.ass'),
    ]
    const initial = createSubtitleFormState(files)

    // act
    const plan = planFor(files, initial)

    // assert
    expect(
      plan.collisionFolders.map(({ dir, suggested, existingPaths, errors }) => ({
        dir,
        suggested,
        existingPaths,
        errors,
      })),
    ).toStrictEqual([
      {
        dir: 'Root/Season 1',
        suggested: 'ru',
        existingPaths: ['Root/Season 1/Show - 01.ru.ass'],
        errors: [],
      },
      {
        dir: 'Root/Season 2',
        suggested: 'orig',
        existingPaths: ['Root/Season 2/Show - 02.und.ass'],
        errors: [],
      },
    ])
  })

  it('updates inherited rows from the folder language but keeps filename overrides until cleared', () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Show - 02.mkv'),
      file(2, 'Root/Subs/Show - 01.en.ass'),
      file(3, 'Root/Subs/Show - 02.ass'),
    ]
    const initial = createSubtitleFormState(files)
    const row1 = requireRow(planFor(files, initial), files[2].name)
    const row2 = requireRow(planFor(files, initial), files[3].name)

    // assert: filename tag pins an override; the other row inherits und
    expect(row1).toMatchObject({ language: 'en', languageOverride: 'en' })
    expect(row2).toMatchObject({ language: 'und', languageOverride: null })

    // act: change the folder language
    const folderLanguages = new Map(initial.folderLanguages)
    folderLanguages.set('Root/Subs', 'ru')
    const updated = planFor(files, { folderLanguages })

    // assert
    expect(rowByPath(updated, files[2].name)?.language).toBe('en')
    expect(rowByPath(updated, files[3].name)?.language).toBe('ru')

    // act: clear the row override
    const rowLanguageOverrides = new Map(initial.rowLanguageOverrides)
    rowLanguageOverrides.delete(row1.key)
    const cleared = planFor(files, { folderLanguages, rowLanguageOverrides })

    // assert
    expect(rowByPath(cleared, files[2].name)).toMatchObject({ language: 'ru', languageOverride: null })
  })

  it('blocks apply on invalid language tags', () => {
    // arrange
    const files = [file(0, 'Root/Show - 01.mkv'), file(1, 'Root/Subs/English/Show - 01.ass')]
    const initial = createSubtitleFormState(files)
    const row = requireRow(planFor(files, initial), files[1].name)

    // act
    const plan = planFor(files, {
      rowLanguageOverrides: new Map([[row.key, 'en/ru']]),
    })

    // assert
    expect(rowByPath(plan, files[1].name)?.errors).toContain('Language contains invalid characters')
    expect(plan.canApply).toBe(false)
  })
})
