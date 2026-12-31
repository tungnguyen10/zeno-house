import type { H3Event } from 'h3'
import type { AuthUser } from '~/types/auth'
import type { BuildingRef } from '~/types/property'
import type { DataScope } from '~/utils/constants/data-scope'
import { containsPhrase, normalizeText } from './normalize'
import type { AiReadPorts } from './ports'

export type BuildingResolution =
  | { status: 'none' }
  | { status: 'resolved', building: BuildingRef }
  | { status: 'ambiguous', candidates: BuildingRef[] }
  | { status: 'not_found' }

/** A clarify choice ends with "(slug)": that picks one building even when names repeat. */
function slugInMessage(message: string, refs: BuildingRef[]): BuildingRef | null {
  const slugs = new Set([...message.toLowerCase().matchAll(/\(([a-z0-9-]+)\)/g)].map(m => m[1]))
  const bySlug = refs.filter(ref => slugs.has((ref.slug || ref.id).toLowerCase()))
  return bySlug.length === 1 ? bySlug[0]! : null
}

/** Message of a clarify choice for one candidate building. */
export function choiceMessage(question: string, building: BuildingRef): string {
  return `${question.replace(/\s*\([a-z0-9-]+\)\s*$/i, '').trim()} (${building.slug || building.id})`
}

/**
 * Label of a clarify choice. Names that repeat among the candidates get the address when the ref
 * carries one (a `BuildingRefMatch`), otherwise the slug, so the buttons differ: "Vĩnh Tân — 12 Lê Lợi".
 */
export function choiceLabels(candidates: BuildingRef[]): string[] {
  const counts = new Map<string, number>()
  for (const ref of candidates) counts.set(ref.name, (counts.get(ref.name) ?? 0) + 1)
  return candidates.map((ref) => {
    if ((counts.get(ref.name) ?? 0) < 2) return ref.name
    const address = (ref as BuildingRef & { address?: string | null }).address?.trim()
    return `${ref.name} — ${address || ref.slug || ref.id}`
  })
}

/** Names found in the question, longest match wins (design §13.7). */
function nameMatches(normalized: string, refs: BuildingRef[]): BuildingRef[] {
  let best: BuildingRef[] = []
  let bestLength = 0
  for (const ref of refs) {
    const name = normalizeText(ref.name)
    if (!containsPhrase(normalized, name)) continue
    if (name.length > bestLength) {
      best = [ref]
      bestLength = name.length
    }
    else if (name.length === bestLength) best.push(ref)
  }
  return best
}

function contextMatch(reference: string, refs: BuildingRef[]): BuildingRef[] {
  const raw = reference.trim()
  const byKey = refs.filter(ref => ref.id === raw || ref.slug === raw)
  if (byKey.length > 0) return byKey
  const name = normalizeText(raw)
  return refs.filter(ref => normalizeText(ref.name) === name)
}

/**
 * Resolves the building of a question inside the Dashboard scope of the actor. Names are matched on
 * every building in scope (paged reads, never cut at 100). Out of scope and missing look the same.
 */
export async function resolveQuestionBuilding(
  event: H3Event,
  user: AuthUser,
  ports: AiReadPorts,
  input: { message: string, normalized: string, buildingMention: boolean, contextRef?: string, dataScope: DataScope },
): Promise<BuildingResolution> {
  const refs = await ports.listAllBuildingRefs(event, user, { scope: input.dataScope })

  const bySlug = slugInMessage(input.message, refs)
  if (bySlug) return { status: 'resolved', building: bySlug }

  const named = nameMatches(input.normalized, refs)
  if (named.length === 1) return { status: 'resolved', building: named[0]! }
  if (named.length > 1) return { status: 'ambiguous', candidates: named }
  if (input.buildingMention) return { status: 'not_found' }

  if (!input.contextRef) return { status: 'none' }
  const fromContext = contextMatch(input.contextRef, refs)
  if (fromContext.length === 1) return { status: 'resolved', building: fromContext[0]! }
  if (fromContext.length > 1) return { status: 'ambiguous', candidates: fromContext }
  return { status: 'not_found' }
}
