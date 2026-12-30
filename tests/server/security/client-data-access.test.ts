import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Precondition for R-019 (20261220150000_r019_revoke_client_grants.sql): the revoke is only safe while no
// browser or user-token path reaches PostgREST tables, RPCs, Storage, Realtime or Edge Functions with the
// `anon`/`authenticated` role. Characterization: these tests PASS on the current code.

const ROOT = resolve(__dirname, '../../..')
const GENERATED = new Set(['app/types/database.types.ts'])

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, exts))
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

function sources(dir: string): Array<{ file: string, text: string }> {
  return walk(join(ROOT, dir), ['.ts', '.vue', '.js', '.mjs'])
    .map(full => ({ file: relative(ROOT, full), text: readFileSync(full, 'utf8') }))
    .filter(({ file }) => !GENERATED.has(file))
}

/** Names of variables assigned from a Supabase client factory, e.g. `const supabase = useSupabaseClient()`. */
function clientVariables(text: string, factory: string): string[] {
  const pattern = new RegExp(`(?:const|let)\\s+(\\w+)\\s*=\\s*(?:await\\s+)?${factory}(?:<[^>]*>)?\\(`, 'g')
  return [...text.matchAll(pattern)].map(match => match[1]!)
}

/** Member accessed right after each use of `name.` within the text, e.g. `auth` for `supabase.auth.signOut()`. */
function membersOf(text: string, name: string): string[] {
  return [...text.matchAll(new RegExp(`\\b${name}\\s*\\.\\s*(\\w+)`, 'g'))].map(match => match[1]!)
}

// Each test synchronously reads and scans the whole source tree: well under 1 s alone, but over the 5 s default
// when the full suite saturates CPU and disk.
describe('R-019 precondition: no client-role data access', { timeout: 30_000 }, () => {
  it('browser code only uses Supabase auth', () => {
    const offenders: string[] = []
    for (const { file, text } of sources('app')) {
      if (/@supabase\/supabase-js['"]/.test(text) && /\bimport\s+\{[^}]*\bcreateClient\b/.test(text)) offenders.push(`${file}: createClient`)
      if (/createBrowserClient|\/rest\/v1|\/storage\/v1|\/realtime\/v1|\/functions\/v1/.test(text)) offenders.push(`${file}: direct Supabase endpoint`)
      for (const match of text.matchAll(/useSupabaseClient(?:<[^>]*>)?\(\)\s*\.\s*(\w+)/g)) {
        if (match[1] !== 'auth') offenders.push(`${file}: useSupabaseClient().${match[1]}`)
      }
      for (const name of clientVariables(text, 'useSupabaseClient')) {
        for (const member of membersOf(text, name)) {
          if (member !== 'auth') offenders.push(`${file}: ${name}.${member}`)
        }
      }
      // The client handed out by `useSupabaseClient()` must not be passed on: a returned or exported client
      // could be used for data elsewhere without this scan seeing it.
      if (/return\s+(?:useSupabaseClient\(\)|supabase)\s*[\n;}]|export\s+const\s+\w+\s*=\s*useSupabaseClient/.test(text)) {
        offenders.push(`${file}: hands out the browser Supabase client`)
      }
      if (/\bsupabase\s*\.\s*(?:from|rpc|channel|storage|functions)\b/.test(text) && !text.includes('useSupabaseClient')) {
        offenders.push(`${file}: data call on a Supabase client of unknown origin`)
      }
      // Every `useSupabaseClient()` call is either followed by `.auth` or assigned to a plain variable (checked
      // above). Destructuring (`const { from } = useSupabaseClient()`) or passing it as an argument is flagged.
      for (const match of text.matchAll(/(.{0,40})useSupabaseClient(?:<[^>]*>)?\(\)(\s*\.\s*\w+)?/g)) {
        const before = match[1]!
        const after = match[2]
        if (after) continue
        if (!/(?:const|let)\s+\w+\s*=\s*(?:await\s+)?$/.test(before)) offenders.push(`${file}: useSupabaseClient() used other than .auth or a named variable`)
      }
      if (/\$supabase\b/.test(text)) offenders.push(`${file}: $supabase`)
    }
    expect(offenders).toEqual([])
  })

  it('server code builds no other Supabase client that could carry a user token', () => {
    const offenders: string[] = []
    for (const { file, text } of sources('server')) {
      if (/\b(?:createClient|createServerClient|createBrowserClient)\s*(?:<[^>]*>)?\s*\(/.test(text)) offenders.push(`${file}: builds a Supabase client`)
      if (/\$supabase\b/.test(text)) offenders.push(`${file}: $supabase`)
    }
    expect(offenders).toEqual([])
  })

  it('server code never uses the user-token Supabase client', () => {
    // Deviation from the brief: `server/repositories/users.ts` imports `serverSupabaseClient` (as
    // `serverAuthClient`) for GoTrue self-service calls (`auth.getUser`, `auth.updateUser`). GoTrue does not
    // use PostgREST grants, so the rule enforced here is: the user-token client is only ever used for `.auth`,
    // and only in the files listed below.
    const ALLOWED_FILES = ['server/repositories/users.ts']
    const offenders: string[] = []
    for (const { file, text } of sources('server')) {
      const imported = text.match(/import\s*\{([^}]*)\}\s*from\s*['"]#supabase\/server['"]/)
      if (!imported) continue
      const specifier = imported[1]!.split(',').map(part => part.trim()).find(part => /^serverSupabaseClient\b/.test(part))
      if (!specifier) continue
      if (!ALLOWED_FILES.includes(file)) {
        offenders.push(`${file}: imports serverSupabaseClient`)
        continue
      }
      const alias = specifier.split(/\s+as\s+/)[1] ?? 'serverSupabaseClient'
      const calls = [...text.matchAll(new RegExp(`\\b${alias}(?:<[^>]*>)?\\(`, 'g'))]
      const assigned = [...text.matchAll(new RegExp(`(?:const|let)\\s+(\\w+)\\s*=\\s*await\\s+${alias}(?:<[^>]*>)?\\(`, 'g'))]
      if (calls.length !== assigned.length) offenders.push(`${file}: ${alias}() used without a named result`)
      for (const match of assigned) {
        // Scope of the variable: from the assignment to the end of the enclosing method (next method or object end).
        const rest = text.slice(match.index! + match[0].length)
        const end = rest.search(/\n\s{2}(?:async\s+)?\w+\s*\(|\n\s{2}\},?\n|\n\}/)
        const body = end === -1 ? rest : rest.slice(0, end)
        for (const member of membersOf(body, match[1]!)) {
          if (member !== 'auth') offenders.push(`${file}: ${match[1]}.${member} on the user-token client`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('server Storage access goes through the service-role db client', () => {
    // Storage RLS policies for `authenticated` (tenant-documents, tenant-id-images, user-avatars, expense-receipts)
    // read `public.tenant_user_links` and similar tables. After R-019 they would fail with 42501 for a user token,
    // so every Storage call must stay on the service-role client.
    const offenders: string[] = []
    for (const { file, text } of sources('server')) {
      // `db` from server/utils/db.ts, possibly renamed (`import { db as serverSupabaseClient } ...`).
      const dbNames = new Set<string>()
      for (const match of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"][./]*utils\/db['"]/g)) {
        for (const part of match[1]!.split(',').map(item => item.trim())) {
          const [name, alias] = part.split(/\s+as\s+/)
          if (name === 'db') dbNames.add(alias ?? 'db')
        }
      }
      const viaDb = (factory: string) => [...dbNames].some(name => factory === name
        || new RegExp(`const\\s+${factory}\\s*=\\s*\\(event: H3Event\\)\\s*=>\\s*${name}\\(event\\)`).test(text)
        || new RegExp(`function\\s+${factory}\\s*\\(event: H3Event\\)[^{]*\\{\\s*return\\s+${name}\\(event\\)`).test(text))
      const factoryCalls = [...text.matchAll(/(\w+)\((?:event)?\)\s*\.\s*storage\b/g)]
      for (const match of factoryCalls) {
        if (!viaDb(match[1]!)) offenders.push(`${file}: ${match[1]}(event).storage`)
      }
      // Every `.storage` member access must be one of the factory calls above (timing fields excepted).
      const storageAccesses = [...text.matchAll(/\.\s*storage\b/g)].filter(match => !/timings\s*$/.test(text.slice(0, match.index)))
      if (storageAccesses.length !== factoryCalls.length) offenders.push(`${file}: .storage on a client the scan cannot trace`)
    }
    expect(offenders).toEqual([])
  })
})
