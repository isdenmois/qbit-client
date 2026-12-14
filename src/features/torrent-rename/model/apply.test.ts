import { describe, expect, it, vi } from 'vitest'
import { executeRenamePlan, type RenameClient } from './apply'
import type { RenameChange } from './plan'

const changes: RenameChange[] = [
  { index: 0, oldPath: 'Old/01.mkv', newPath: 'Old/S01E01.mkv' },
  { index: 1, oldPath: 'Old/02.mkv', newPath: 'Old/S01E02.mkv' },
]

describe('executeRenamePlan', () => {
  it('pauses an active torrent, renames files in order, renames the torrent, and resumes', async () => {
    // arrange
    const calls: string[] = []
    const client: RenameClient = {
      pause: vi.fn(async (id: string) => {
        calls.push(`pause:${id}`)
      }),
      resume: vi.fn(async (id: string) => {
        calls.push(`resume:${id}`)
      }),
      renameFile: vi.fn(async (_id: string, oldPath: string, newPath: string) => {
        calls.push(`file:${oldPath}->${newPath}`)
      }),
      renameTorrent: vi.fn(async (_id: string, name: string) => {
        calls.push(`torrent:${name}`)
      }),
    }

    // act
    const summary = await executeRenamePlan({
      id: 'abc',
      changes,
      torrentName: 'My Show Season 1',
      wasPaused: false,
      client,
    })

    // assert
    expect(calls).toStrictEqual([
      'pause:abc',
      'file:Old/01.mkv->Old/S01E01.mkv',
      'file:Old/02.mkv->Old/S01E02.mkv',
      'torrent:My Show Season 1',
      'resume:abc',
    ])
    expect(summary).toStrictEqual({
      succeeded: changes,
      failed: [],
      torrentRename: { name: 'My Show Season 1', ok: true },
    })
    expect(client.pause).toHaveBeenCalledWith('abc')
    expect(client.resume).toHaveBeenCalledWith('abc')
    expect(client.renameFile).toHaveBeenCalledTimes(2)
    expect(client.renameTorrent).toHaveBeenCalledWith('abc', 'My Show Season 1')
  })

  it('does not pause or resume an already paused torrent', async () => {
    // arrange
    const calls: string[] = []
    const client: RenameClient = {
      pause: vi.fn(async () => {
        calls.push('pause')
      }),
      resume: vi.fn(async () => {
        calls.push('resume')
      }),
      renameFile: vi.fn(async (_id: string, oldPath: string) => {
        calls.push(`file:${oldPath}`)
      }),
      renameTorrent: vi.fn(async (_id: string, name: string) => {
        calls.push(`torrent:${name}`)
      }),
    }

    // act
    await executeRenamePlan({
      id: 'abc',
      changes: [changes[0]],
      torrentName: 'My Show Season 1',
      wasPaused: true,
      client,
    })

    // assert
    expect(calls).toStrictEqual(['file:Old/01.mkv', 'torrent:My Show Season 1'])
    expect(client.pause).not.toHaveBeenCalled()
    expect(client.resume).not.toHaveBeenCalled()
  })

  it('continues past file failures and reports each result separately while still resuming', async () => {
    // arrange
    const calls: string[] = []
    const client: RenameClient = {
      pause: vi.fn(async () => {
        calls.push('pause')
      }),
      resume: vi.fn(async () => {
        calls.push('resume')
        throw new Error('resume failed')
      }),
      renameFile: vi.fn(async (_id: string, oldPath: string) => {
        calls.push(`file:${oldPath}`)
        if (oldPath === 'Old/01.mkv') {
          throw new Error('disk error')
        }
      }),
      renameTorrent: vi.fn(async () => {
        calls.push('torrent')
        throw new Error('name error')
      }),
    }

    // act
    const summary = await executeRenamePlan({
      id: 'abc',
      changes,
      torrentName: 'My Show Season 1',
      wasPaused: false,
      client,
    })

    // assert
    expect(calls).toStrictEqual(['pause', 'file:Old/01.mkv', 'file:Old/02.mkv', 'torrent', 'resume'])
    expect(summary.succeeded).toStrictEqual([changes[1]])
    expect(summary.failed).toStrictEqual([
      {
        oldPath: 'Old/01.mkv',
        newPath: 'Old/S01E01.mkv',
        error: 'disk error',
      },
    ])
    expect(summary.torrentRename).toStrictEqual({
      name: 'My Show Season 1',
      ok: false,
      error: 'name error',
    })
    expect(summary.resumeError).toBe('resume failed')
  })

  it('stops without renaming when pausing an active torrent fails', async () => {
    // arrange
    const client: RenameClient = {
      pause: vi.fn().mockRejectedValue(new Error('cannot pause')),
      resume: vi.fn(),
      renameFile: vi.fn(),
      renameTorrent: vi.fn(),
    }

    // act
    const summary = await executeRenamePlan({
      id: 'abc',
      changes,
      torrentName: 'My Show Season 1',
      wasPaused: false,
      client,
    })

    // assert
    expect(summary).toStrictEqual({
      succeeded: [],
      failed: [],
      torrentRename: null,
      pauseError: 'cannot pause',
    })
    expect(client.renameFile).not.toHaveBeenCalled()
    expect(client.renameTorrent).not.toHaveBeenCalled()
    expect(client.resume).not.toHaveBeenCalled()
  })

  it('falls back to a generic error message for empty rejections', async () => {
    // arrange
    const client: RenameClient = {
      pause: vi.fn().mockRejectedValue(''),
      resume: vi.fn(),
      renameFile: vi.fn(),
      renameTorrent: vi.fn(),
    }

    // act
    const summary = await executeRenamePlan({
      id: 'abc',
      changes,
      torrentName: 'My Show Season 1',
      wasPaused: false,
      client,
    })

    // assert
    expect(summary.pauseError).toBe('Request failed')
  })
})
