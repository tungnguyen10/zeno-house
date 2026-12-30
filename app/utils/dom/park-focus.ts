/**
 * A retry button unmounts as soon as loading starts. Move focus to its nearest `tabindex="-1"` block first,
 * so keyboard users keep their place instead of falling back to the page body.
 */
export function parkFocus(event: Event): void {
  const block = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[tabindex="-1"]')
  block?.focus({ preventScroll: true })
}
