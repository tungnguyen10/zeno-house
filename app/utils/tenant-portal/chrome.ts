import { PORTAL_NAV_ITEMS } from '~/utils/constants/portal-nav'

export const PORTAL_COMPOSE_INTENTS = ['profile-correction', 'payment-report'] as const

/** Roots reached from primary navigation or the header bell; everything else is a pushed screen. */
const PORTAL_ROOT_PATHS = new Set([...PORTAL_NAV_ITEMS.map(item => item.to), '/portal/notifications'])

/** Request compose lives in the URL so header back, OS back and deep links behave like a pushed screen. */
export function isPortalComposeQuery(query: Record<string, unknown>): boolean {
  return query.compose === '1' || (PORTAL_COMPOSE_INTENTS as readonly string[]).includes(String(query.intent))
}

/**
 * Whether the route shows the header back control. Derived from the route (not the page's
 * chrome state) so the server render and hydration agree before any page setup has run.
 */
export function portalRouteHasBack(path: string, query: Record<string, unknown>): boolean {
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path
  if (!normalized.startsWith('/portal')) return false
  if (normalized === '/portal/requests') return isPortalComposeQuery(query)
  return !PORTAL_ROOT_PATHS.has(normalized)
}

const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

/** Fields that raise an on-screen keyboard. */
export function isPortalTextEntry(element: EventTarget | null): boolean {
  if (!(element instanceof HTMLElement)) return false
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled
  if (element instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(element.type) && !element.readOnly && !element.disabled
  }
  return element.isContentEditable || element.getAttribute('contenteditable') === 'true'
}
