import { createToastController, type ToastItem } from '~/utils/createToastController'

/**
 * Portal-scoped toast surface. Deliberately separate from the internal
 * `useToast`/`UiToastHost` (different `useState` key and host component) so the
 * customer-facing portal never renders the internal operational toast. Shares
 * the queue/timer logic via `createToastController`.
 */
export type PortalToastSeverity = 'success' | 'error' | 'info'
export type PortalToast = ToastItem<PortalToastSeverity>

const DEFAULT_TIMEOUT = 3500
// Errors explain what to do next, so they stay long enough to read and act on.
const ERROR_TIMEOUT = 10000

export function usePortalToast() {
  const { toasts, push, dismiss } = createToastController<PortalToastSeverity>({
    stateKey: 'portal-toasts',
    timeout: DEFAULT_TIMEOUT,
    timeoutFor: severity => severity === 'error' ? ERROR_TIMEOUT : DEFAULT_TIMEOUT,
  })

  return {
    toasts,
    dismiss,
    success: (message: string) => push('success', message),
    error: (message: string) => push('error', message),
    info: (message: string) => push('info', message),
  }
}
