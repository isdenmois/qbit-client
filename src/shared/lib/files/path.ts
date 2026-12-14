export interface SplitPath {
  dir: string
  base: string
  stem: string
  ext: string
}

export const getBaseName = (path: string) => {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? path.slice(slash + 1) : path
}

export const getDir = (path: string) => {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? path.slice(0, slash) : ''
}

export const splitFilePath = (path: string): SplitPath => {
  const base = getBaseName(path)
  const dot = base.lastIndexOf('.')
  const hasExtension = dot > 0 && dot < base.length - 1

  return {
    dir: getDir(path),
    base,
    stem: hasExtension ? base.slice(0, dot) : base,
    ext: hasExtension ? base.slice(dot) : '',
  }
}

export const getStem = (path: string) => splitFilePath(path).stem

export const getExtension = (path: string) => splitFilePath(path).ext

export const sanitizeSegment = (value: string) =>
  value
    .replace(/[<>:"/\\|?*\p{Cc}]+/gu, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')

const tokenize = (value: string) => value.toLowerCase().split(/(\d+)/).filter(Boolean)

export const naturalCompare = (a: string, b: string) => {
  const tokensA = tokenize(a)
  const tokensB = tokenize(b)
  const length = Math.max(tokensA.length, tokensB.length)

  for (let i = 0; i < length; i++) {
    const tokenA = tokensA[i]
    const tokenB = tokensB[i]

    if (tokenA === undefined) {
      return -1
    }

    if (tokenB === undefined) {
      return 1
    }

    const numericA = /^\d+$/.test(tokenA)
    const numericB = /^\d+$/.test(tokenB)

    if (numericA && numericB) {
      const difference = Number(tokenA) - Number(tokenB)

      if (difference !== 0) {
        return difference
      }

      continue
    }

    if (tokenA < tokenB) {
      return -1
    }

    if (tokenA > tokenB) {
      return 1
    }
  }

  return 0
}
