import { getErrorMessage } from '@/shared/lib/utils'
import type { RenameChange } from './plan'

export interface FailedRename {
  oldPath: string
  newPath: string
  error: string
}

export interface TorrentRenameResult {
  name: string
  ok: boolean
  error?: string
}

export interface RenameSummary {
  succeeded: RenameChange[]
  failed: FailedRename[]
  torrentRename: TorrentRenameResult | null
  pauseError?: string
  resumeError?: string
}

export interface RenameClient {
  pause: (id: string) => Promise<unknown>
  resume: (id: string) => Promise<unknown>
  renameFile: (id: string, oldPath: string, newPath: string) => Promise<unknown>
  renameTorrent: (id: string, name: string) => Promise<unknown>
}

export interface ExecuteRenameParams {
  id: string
  changes: RenameChange[]
  torrentName: string | null
  wasPaused: boolean
  client: RenameClient
}

export const executeRenamePlan = async ({
  id,
  changes,
  torrentName,
  wasPaused,
  client,
}: ExecuteRenameParams): Promise<RenameSummary> => {
  const summary: RenameSummary = {
    succeeded: [],
    failed: [],
    torrentRename: null,
  }

  let pausedByUs = false

  if (!wasPaused) {
    try {
      await client.pause(id)
      pausedByUs = true
    } catch (error) {
      summary.pauseError = getErrorMessage(error)
      return summary
    }
  }

  try {
    for (const change of changes) {
      try {
        await client.renameFile(id, change.oldPath, change.newPath)
        summary.succeeded.push(change)
      } catch (error) {
        summary.failed.push({
          oldPath: change.oldPath,
          newPath: change.newPath,
          error: getErrorMessage(error),
        })
      }
    }

    if (torrentName) {
      try {
        await client.renameTorrent(id, torrentName)
        summary.torrentRename = { name: torrentName, ok: true }
      } catch (error) {
        summary.torrentRename = {
          name: torrentName,
          ok: false,
          error: getErrorMessage(error),
        }
      }
    }
  } finally {
    if (pausedByUs) {
      try {
        await client.resume(id)
      } catch (error) {
        summary.resumeError = getErrorMessage(error)
      }
    }
  }

  return summary
}
