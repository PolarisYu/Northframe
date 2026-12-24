/**
 * Small dependency-free QR Code (Model 2, byte mode, ECC level M) encoder used
 * to render TOTP enrollment QR codes locally. The admin CSP forbids external
 * images/scripts, so the matrix is rendered as inline SVG by the account panel.
 *
 * Supports versions 1-10 (up to 213 bytes), which covers the maximum length of
 * an otpauth URI for a 64-character admin username with the current issuer.
 */

export interface QrMatrix {
  version: number
  size: number
  modules: boolean[][]
}

type RsConfig = readonly [ecPerBlock: number, group1Blocks: number, group1Data: number, group2Blocks: number, group2Data: number]

const RS_M: Record<number, RsConfig> = {
  1: [10, 1, 16, 0, 0],
  2: [16, 1, 28, 0, 0],
  3: [26, 1, 44, 0, 0],
  4: [18, 2, 32, 0, 0],
  5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0],
  7: [18, 4, 31, 0, 0],
  8: [22, 2, 38, 2, 39],
  9: [22, 3, 36, 2, 37],
  10: [26, 4, 43, 1, 44],
}

const ALIGNMENT_CENTERS: Record<number, readonly number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
}

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let value = 1
  for (let index = 0; index < 255; index += 1) {
    GF_EXP[index] = value
    GF_LOG[value] = index
    value <<= 1
    if (value & 0x100) value ^= 0x11d
  }
  for (let index = 255; index < 512; index += 1) {
    GF_EXP[index] = GF_EXP[index - 255] ?? 0
  }
}

function gfMul(left: number, right: number) {
  if (left === 0 || right === 0) return 0
  return GF_EXP[(GF_LOG[left] ?? 0) + (GF_LOG[right] ?? 0)] ?? 0
}

function rsGenerator(ecCount: number) {
  let generator = [1]
  let root = 1
  for (let index = 0; index < ecCount; index += 1) {
    const next = new Array<number>(generator.length + 1).fill(0)
    for (let term = 0; term < generator.length; term += 1) {
      const coefficient = generator[term] ?? 0
      next[term] = (next[term] ?? 0) ^ coefficient
      next[term + 1] = (next[term + 1] ?? 0) ^ gfMul(coefficient, root)
    }
    generator = next
    root = gfMul(root, 2)
  }
  return generator
}

function rsRemainder(data: readonly number[], ecCount: number) {
  const generator = rsGenerator(ecCount)
  const work = [...data, ...new Array<number>(ecCount).fill(0)]
  for (let offset = 0; offset < data.length; offset += 1) {
    const factor = work[offset] ?? 0
    if (factor === 0) continue
    for (let term = 0; term < generator.length; term += 1) {
      work[offset + term] = (work[offset + term] ?? 0) ^ gfMul(generator[term] ?? 0, factor)
    }
  }
  return work.slice(data.length)
}

/** Format info: 2-bit ECC level (M = 00) + 3-bit mask, BCH(15,5) + XOR mask. */
function formatBits(mask: number) {
  const data = mask // ECC level M has format bits 00
  let remainder = data
  for (let index = 0; index < 10; index += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537)
  }
  return ((data << 10) | remainder) ^ 0x5412
}

function versionBits(version: number) {
  let remainder = version
  for (let index = 0; index < 12; index += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25)
  }
  return (version << 12) | remainder
}

function bit(value: number, index: number) {
  return ((value >>> index) & 1) !== 0
}

function maskApplies(mask: number, row: number, col: number) {
  switch (mask) {
    case 0: return (row + col) % 2 === 0
    case 1: return row % 2 === 0
    case 2: return col % 3 === 0
    case 3: return (row + col) % 3 === 0
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0
    case 5: return (row * col) % 2 + (row * col) % 3 === 0
    case 6: return ((row * col) % 2 + (row * col) % 3) % 2 === 0
    case 7: return ((row + col) % 2 + (row * col) % 3) % 2 === 0
    default: return false
  }
}

function penaltyScore(modules: boolean[][]) {
  const size = modules.length
  let score = 0

  // N1: runs of five or more same-colour modules in rows and columns.
  for (let row = 0; row < size; row += 1) {
    let run = 1
    for (let col = 1; col < size; col += 1) {
      if (modules[row]?.[col] === modules[row]?.[col - 1]) {
        run += 1
      } else {
        if (run >= 5) score += 3 + (run - 5)
        run = 1
      }
    }
    if (run >= 5) score += 3 + (run - 5)
  }
  for (let col = 0; col < size; col += 1) {
    let run = 1
    for (let row = 1; row < size; row += 1) {
      if (modules[row]?.[col] === modules[row - 1]?.[col]) {
        run += 1
      } else {
        if (run >= 5) score += 3 + (run - 5)
        run = 1
      }
    }
    if (run >= 5) score += 3 + (run - 5)
  }

  // N2: same-colour 2x2 blocks.
  for (let row = 0; row < size - 1; row += 1) {
    for (let col = 0; col < size - 1; col += 1) {
      const value = modules[row]?.[col]
      if (
        value === modules[row]?.[col + 1]
        && value === modules[row + 1]?.[col]
        && value === modules[row + 1]?.[col + 1]
      ) {
        score += 3
      }
    }
  }

  // N3: finder-like 1:1:3:1:1 pattern with four light modules on one side.
  const patternA = [true, false, true, true, true, false, true, false, false, false, false]
  const patternB = [false, false, false, false, true, false, true, true, true, false, true]
  const matches = (get: (offset: number) => boolean | undefined, start: number, pattern: readonly boolean[]) => {
    for (let index = 0; index < pattern.length; index += 1) {
      if (get(start + index) !== pattern[index]) return false
    }
    return true
  }
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col <= size - 11; col += 1) {
      if (
        matches((index) => modules[row]?.[index], col, patternA)
        || matches((index) => modules[row]?.[index], col, patternB)
      ) {
        score += 40
      }
    }
  }
  for (let col = 0; col < size; col += 1) {
    for (let row = 0; row <= size - 11; row += 1) {
      if (
        matches((index) => modules[index]?.[col], row, patternA)
        || matches((index) => modules[index]?.[col], row, patternB)
      ) {
        score += 40
      }
    }
  }

  // N4: deviation of dark-module proportion from 50%.
  let dark = 0
  for (const row of modules) {
    for (const value of row) {
      if (value) dark += 1
    }
  }
  const total = size * size
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10
  return score
}

function drawFormatBits(
  size: number,
  modules: boolean[][],
  isFunction: boolean[][],
  mask: number,
  markReserved: boolean,
) {
  const bits = formatBits(mask)
  const set = (row: number, col: number, dark: boolean) => {
    const targetRow = modules[row]
    const targetFlags = isFunction[row]
    if (!targetRow || !targetFlags) return
    targetRow[col] = dark
    if (markReserved) targetFlags[col] = true
  }
  // Vertical copy beside the top-left finder.
  for (let index = 0; index < 15; index += 1) {
    const dark = markReserved ? false : bit(bits, index)
    if (index < 6) set(index, 8, dark)
    else if (index < 8) set(index + 1, 8, dark)
    else set(size - 15 + index, 8, dark)
  }
  // Horizontal copy.
  for (let index = 0; index < 15; index += 1) {
    const dark = markReserved ? false : bit(bits, index)
    if (index < 8) set(8, size - 1 - index, dark)
    else if (index < 9) set(8, 7, dark)
    else set(8, 15 - index - 1, dark)
  }
  // Fixed dark module.
  set(size - 8, 8, true)
}

function buildMatrix(text: string) {
  const payload = new TextEncoder().encode(text)
  let version = 0
  let config: RsConfig | null = null
  for (let candidate = 1; candidate <= 10; candidate += 1) {
    const entry = RS_M[candidate]
    if (!entry) continue
    const dataCodewords = entry[1] * entry[2] + entry[3] * entry[4]
    const countBits = candidate <= 9 ? 8 : 16
    if (payload.length < 2 ** countBits && 4 + countBits + payload.length * 8 <= dataCodewords * 8) {
      version = candidate
      config = entry
      break
    }
  }
  if (!config) throw new RangeError('QR payload is too large for versions 1-10')
  const [ecPerBlock, group1Blocks, group1Data, group2Blocks, group2Data] = config
  const dataCodewords = group1Blocks * group1Data + group2Blocks * group2Data

  const bits: number[] = []
  const appendBits = (value: number, length: number) => {
    for (let index = length - 1; index >= 0; index -= 1) bits.push((value >>> index) & 1)
  }
  appendBits(0b0100, 4)
  appendBits(payload.length, version <= 9 ? 8 : 16)
  for (const byte of payload) appendBits(byte, 8)

  const capacityBits = dataCodewords * 8
  const terminator = Math.min(4, capacityBits - bits.length)
  for (let index = 0; index < terminator; index += 1) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const dataWords: number[] = []
  for (let offset = 0; offset < bits.length; offset += 8) {
    let word = 0
    for (let index = 0; index < 8; index += 1) word = (word << 1) | (bits[offset + index] ?? 0)
    dataWords.push(word)
  }
  let pad = 0xec
  while (dataWords.length < dataCodewords) {
    dataWords.push(pad)
    pad = pad === 0xec ? 0x11 : 0xec
  }

  const blocks: Array<{ data: number[]; ecc: number[] }> = []
  let dataOffset = 0
  for (let index = 0; index < group1Blocks; index += 1) {
    const data = dataWords.slice(dataOffset, dataOffset + group1Data)
    dataOffset += group1Data
    blocks.push({ data, ecc: rsRemainder(data, ecPerBlock) })
  }
  for (let index = 0; index < group2Blocks; index += 1) {
    const data = dataWords.slice(dataOffset, dataOffset + group2Data)
    dataOffset += group2Data
    blocks.push({ data, ecc: rsRemainder(data, ecPerBlock) })
  }

  const words: number[] = []
  const maxData = Math.max(...blocks.map((block) => block.data.length))
  for (let index = 0; index < maxData; index += 1) {
    for (const block of blocks) {
      const value = block.data[index]
      if (value !== undefined) words.push(value)
    }
  }
  for (let index = 0; index < ecPerBlock; index += 1) {
    for (const block of blocks) {
      const value = block.ecc[index]
      if (value !== undefined) words.push(value)
    }
  }

  const size = version * 4 + 17
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const isFunction = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const setFunction = (row: number, col: number, dark: boolean) => {
    const targetRow = modules[row]
    const flagRow = isFunction[row]
    if (!targetRow || !flagRow || col < 0 || col >= size) return
    targetRow[col] = dark
    flagRow[col] = true
  }

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const row = top + dr
        const col = left + dc
        if (row < 0 || row >= size || col < 0 || col >= size) continue
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const dark = inside && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6
          || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        )
        setFunction(row, col, dark)
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  // Timing patterns.
  for (let index = 8; index < size - 8; index += 1) {
    setFunction(6, index, index % 2 === 0)
    setFunction(index, 6, index % 2 === 0)
  }

  // Alignment patterns (skipping any that overlap a finder corner).
  const centers = ALIGNMENT_CENTERS[version] ?? []
  for (const rowCenter of centers) {
    for (const colCenter of centers) {
      if (
        (rowCenter <= 8 && colCenter <= 8)
        || (rowCenter <= 8 && colCenter >= size - 9)
        || (rowCenter >= size - 9 && colCenter <= 8)
      ) {
        continue
      }
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFunction(rowCenter + dr, colCenter + dc, dark)
        }
      }
    }
  }

  // Reserve format info positions before placing data.
  drawFormatBits(size, modules, isFunction, 0, true)

  // Version information for versions >= 7.
  if (version >= 7) {
    const bits = versionBits(version)
    for (let index = 0; index < 18; index += 1) {
      const dark = bit(bits, index)
      setFunction(Math.floor(index / 3), index % 3 + size - 11, dark)
      setFunction(index % 3 + size - 11, Math.floor(index / 3), dark)
    }
  }

  // Place interleaved codewords in the two-column zigzag.
  let bitOffset = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vertical = 0; vertical < size; vertical += 1) {
      for (let offset = 0; offset < 2; offset += 1) {
        const col = right - offset
        const upward = ((right + 1) & 2) === 0
        const row = upward ? size - 1 - vertical : vertical
        if (isFunction[row]?.[col]) continue
        const word = words[bitOffset >>> 3]
        const dark = word !== undefined && ((word >>> (7 - (bitOffset & 7))) & 1) === 1
        const targetRow = modules[row]
        if (targetRow) targetRow[col] = dark
        bitOffset += 1
      }
    }
  }

  const clone = (source: boolean[][]) => source.map((row) => [...row])
  let bestMatrix = modules
  let bestScore = Number.POSITIVE_INFINITY
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = clone(modules)
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (isFunction[row]?.[col]) continue
        if (maskApplies(mask, row, col)) {
          const targetRow = candidate[row]
          if (targetRow) targetRow[col] = !targetRow[col]
        }
      }
    }
    drawFormatBits(size, candidate, isFunction, mask, false)
    const score = penaltyScore(candidate)
    if (score < bestScore) {
      bestScore = score
      bestMatrix = candidate
    }
  }

  return { version, size, modules: bestMatrix }
}

const cache = new Map<string, QrMatrix>()

export function buildQrMatrix(text: string): QrMatrix {
  const cached = cache.get(text)
  if (cached) return cached
  const matrix = buildMatrix(text)
  if (cache.size >= 8) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(text, matrix)
  return matrix
}
