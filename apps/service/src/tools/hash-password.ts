import { createInterface } from 'node:readline'
import { hashPassword } from '../password'

type HiddenReadline = ReturnType<typeof createInterface> & {
  _writeToOutput: (chunk: string) => void
}

async function readHidden(question: string) {
  return new Promise<string>((resolve) => {
    const input = process.stdin
    const output = process.stdout
    const readline = createInterface({ input, output, terminal: true }) as HiddenReadline
    readline._writeToOutput = (chunk) => {
      if (chunk === '\r\n' || chunk === '\n') output.write(chunk)
      else if (chunk.includes(question)) output.write(question)
    }
    readline.question(question, (answer) => {
      readline.close()
      resolve(answer)
    })
  })
}

if (!process.stdin.isTTY) {
  throw new Error('Run this command interactively; do not pass a password through arguments or pipes')
}

try {
  const first = await readHidden('New admin password (16-256 characters): ')
  const second = await readHidden('Repeat admin password: ')
  if (first !== second) throw new Error('Passwords do not match')
  const hash = await hashPassword(first)
  process.stdout.write(`\nNORTHFRAME_ADMIN_PASSWORD_HASH=${hash}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Password setup failed'}\n`)
  process.exitCode = 1
}
