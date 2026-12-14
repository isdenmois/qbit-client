import { getErrorMessage } from '@/shared/lib/utils'

export interface SubtitleMove {
  index: number
  oldPath: string
  newPath: string
}

export interface SubtitleMoveFailure {
  oldPath: string
  newPath: string
  error: string
}

export interface BlockedSubtitleMove {
  oldPath: string
  newPath: string
  reason: string
}

export interface SubtitleMoveClient {
  renameFile: (id: string, oldPath: string, newPath: string) => Promise<unknown>
}

export interface ExecuteSubtitleParams {
  id: string
  subtitleMoves: SubtitleMove[]
  asideMoves: SubtitleMove[]
  client: SubtitleMoveClient
}

export interface SubtitleApplySummary {
  moved: SubtitleMove[]
  failed: SubtitleMoveFailure[]
  asideMoved: SubtitleMove[]
  asideFailed: SubtitleMoveFailure[]
  blocked: BlockedSubtitleMove[]
}

export const executeSubtitlePlan = async ({
  id,
  subtitleMoves,
  asideMoves,
  client,
}: ExecuteSubtitleParams): Promise<SubtitleApplySummary> => {
  const summary: SubtitleApplySummary = {
    moved: [],
    failed: [],
    asideMoved: [],
    asideFailed: [],
    blocked: [],
  }
  const blockedByPath = new Map<string, string>()

  for (const move of asideMoves) {
    try {
      await client.renameFile(id, move.oldPath, move.newPath)
      summary.asideMoved.push(move)
    } catch (error) {
      const message = getErrorMessage(error)
      summary.asideFailed.push({
        oldPath: move.oldPath,
        newPath: move.newPath,
        error: message,
      })
      blockedByPath.set(move.oldPath.toLowerCase(), message)
    }
  }

  for (const move of subtitleMoves) {
    const reason = blockedByPath.get(move.newPath.toLowerCase())

    if (reason !== undefined) {
      summary.blocked.push({
        oldPath: move.oldPath,
        newPath: move.newPath,
        reason,
      })
      continue
    }

    try {
      await client.renameFile(id, move.oldPath, move.newPath)
      summary.moved.push(move)
    } catch (error) {
      summary.failed.push({
        oldPath: move.oldPath,
        newPath: move.newPath,
        error: getErrorMessage(error),
      })
    }
  }

  return summary
}
