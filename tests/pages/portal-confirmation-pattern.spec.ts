import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// One grammar for every discard/delete confirmation: the safe choice is the
// primary action and comes first; the destructive choice is a danger-toned
// secondary action in the same position on every screen.
const sheets = [
  { file: 'app/pages/portal/requests.vue', safe: 'Tiếp tục soạn', destructive: 'Bỏ bản nháp' },
  { file: 'app/pages/portal/profile/edit.vue', safe: 'Tiếp tục chỉnh sửa', destructive: 'Bỏ thay đổi' },
  { file: 'app/pages/portal/profile/password.vue', safe: 'Tiếp tục chỉnh sửa', destructive: 'Bỏ thay đổi' },
  { file: 'app/pages/portal/profile/index.vue', safe: 'Giữ tài liệu', destructive: 'Xóa tài liệu' },
]

function confirmationActions(source: string) {
  const block = source.match(/<div data-confirm-actions[^>]*>([\s\S]*?)<\/div>/)
  expect(block, 'confirmation actions container').not.toBeNull()
  const buttons = [...block![1]!.matchAll(/<PortalButton([^>]*)>([\s\S]*?)<\/PortalButton>/g)]
  return { container: block![0].split('>')[0], buttons: buttons.map(([, attrs, label]) => ({ attrs: attrs!, label: label!.trim() })) }
}

describe('portal confirmation pattern', () => {
  it.each(sheets)('$file keeps the safe action primary and first', ({ file, safe, destructive }) => {
    const { container, buttons } = confirmationActions(readFileSync(resolve(file), 'utf8'))

    expect(container).toContain('grid grid-cols-1 gap-3 sm:grid-cols-2')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]!.label).toContain(safe)
    expect(buttons[0]!.attrs).not.toContain('variant=')
    expect(buttons[1]!.label).toContain(destructive)
    expect(buttons[1]!.attrs).toContain('variant="secondary"')
    expect(buttons[1]!.attrs).toContain('!text-[color:var(--portal-danger-ink)]')
  })
})
