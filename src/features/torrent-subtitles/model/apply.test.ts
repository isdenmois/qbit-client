import { describe, expect, it, vi } from 'vitest'
import { executeSubtitlePlan, type SubtitleMove, type SubtitleMoveClient } from './apply'

const subtitleMoves: SubtitleMove[] = [
  { index: 2, oldPath: 'Root/Subs/ru/Show - 01.ass', newPath: 'Root/Show - 01.ru.ass' },
  { index: 3, oldPath: 'Root/Subs/ru/Show - 02.ass', newPath: 'Root/Show - 02.ru.ass' },
]

const asideMoves: SubtitleMove[] = [
  { index: 1, oldPath: 'Root/Show - 01.ru.ass', newPath: 'Root/orig/Show - 01.ru.ass' },
]

describe('executeSubtitlePlan', () => {
  it('moves existing collisions aside first, then moves subtitles without pausing', async () => {
    // arrange
    const calls: string[] = []
    const client: SubtitleMoveClient = {
      renameFile: vi.fn(async (_id: string, oldPath: string, newPath: string) => {
        calls.push(`${oldPath}->${newPath}`)
      }),
    }

    // act
    const summary = await executeSubtitlePlan({
      id: 'abc',
      subtitleMoves,
      asideMoves,
      client,
    })

    // assert
    expect(calls).toStrictEqual([
      'Root/Show - 01.ru.ass->Root/orig/Show - 01.ru.ass',
      'Root/Subs/ru/Show - 01.ass->Root/Show - 01.ru.ass',
      'Root/Subs/ru/Show - 02.ass->Root/Show - 02.ru.ass',
    ])
    expect(summary).toStrictEqual({
      moved: subtitleMoves,
      failed: [],
      asideMoved: asideMoves,
      asideFailed: [],
      blocked: [],
    })
  })

  it('blocks dependent subtitle moves when moving the colliding file aside fails, and continues', async () => {
    // arrange
    const calls: string[] = []
    const client: SubtitleMoveClient = {
      renameFile: vi.fn(async (_id: string, oldPath: string, newPath: string) => {
        calls.push(`${oldPath}->${newPath}`)
        if (oldPath === 'Root/Show - 01.ru.ass') {
          throw new Error('permission denied')
        }
      }),
    }

    // act
    const summary = await executeSubtitlePlan({
      id: 'abc',
      subtitleMoves,
      asideMoves,
      client,
    })

    // assert
    expect(calls).toStrictEqual([
      'Root/Show - 01.ru.ass->Root/orig/Show - 01.ru.ass',
      'Root/Subs/ru/Show - 02.ass->Root/Show - 02.ru.ass',
    ])
    expect(summary.asideFailed).toStrictEqual([
      {
        oldPath: 'Root/Show - 01.ru.ass',
        newPath: 'Root/orig/Show - 01.ru.ass',
        error: 'permission denied',
      },
    ])
    expect(summary.blocked).toStrictEqual([
      {
        oldPath: 'Root/Subs/ru/Show - 01.ass',
        newPath: 'Root/Show - 01.ru.ass',
        reason: 'permission denied',
      },
    ])
    expect(summary.moved).toStrictEqual([subtitleMoves[1]])
    expect(summary.failed).toStrictEqual([])
  })

  it('reports subtitle failures and continues with the rest', async () => {
    // arrange
    const client: SubtitleMoveClient = {
      renameFile: vi.fn(async (_id: string, oldPath: string) => {
        if (oldPath === 'Root/Subs/ru/Show - 01.ass') {
          throw new Error('disk error')
        }
        if (oldPath === 'Root/Subs/ru/Show - 02.ass') {
          throw ''
        }
      }),
    }

    // act
    const summary = await executeSubtitlePlan({
      id: 'abc',
      subtitleMoves,
      asideMoves: [],
      client,
    })

    // assert
    expect(summary.moved).toStrictEqual([])
    expect(summary.failed).toStrictEqual([
      {
        oldPath: 'Root/Subs/ru/Show - 01.ass',
        newPath: 'Root/Show - 01.ru.ass',
        error: 'disk error',
      },
      {
        oldPath: 'Root/Subs/ru/Show - 02.ass',
        newPath: 'Root/Show - 02.ru.ass',
        error: 'Request failed',
      },
    ])
  })
})
