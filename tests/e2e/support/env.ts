import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const E2E_ENV_FILE = resolve(process.cwd(), '.env.e2e.local')

function unquote(value: string): string {
  const quoted = value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]
  return quoted ? value.slice(1, -1) : value
}

function parse(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const index = line.indexOf('=')
    if (index > 0 && !line.trimStart().startsWith('#')) values[line.slice(0, index).trim()] = unquote(line.slice(index + 1).trim())
  }
  return values
}

/** Loads the requested keys from `.env.e2e.local`; process.env wins so a single value can be overridden. */
export function readE2eEnv<K extends string>(keys: K[], file = E2E_ENV_FILE): Record<K, string> {
  const fromFile = existsSync(file) ? parse(readFileSync(file, 'utf8')) : {}
  const result = {} as Record<K, string>
  const missing: string[] = []
  for (const key of keys) {
    const value = process.env[key] ?? fromFile[key]
    if (value) result[key] = value
    else missing.push(key)
  }
  if (missing.length > 0) {
    throw new Error(`Thiếu biến E2E: ${missing.join(', ')}. Chạy npm run e2e:admin-login rồi npm run e2e:provision để tạo .env.e2e.local.`)
  }
  return result
}
