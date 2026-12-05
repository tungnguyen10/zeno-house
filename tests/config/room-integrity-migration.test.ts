import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migrationPath = 'supabase/migrations/20261208095000_phase01_room_integrity.sql'
const readMigration = () => readFileSync(migrationPath, 'utf8').toLowerCase()

describe('room integrity migration wiring', () => {
  it('guards direct and bulk room status changes with the same database trigger', () => {
    const sql = readMigration()
    expect(sql).toMatch(/before update of status on public\.rooms/)
    expect(sql).toContain('room_has_active_contracts')
    expect(sql).toContain('room_active_contract_required')
    expect(sql).toMatch(/exception when check_violation[\s\S]*?has_active_contracts/)
    expect(sql).toContain("p_entity = 'tenant'")
    expect(sql).toContain("p_entity = 'contract'")
  })

  it('bounds lock waits before trigger DDL on rooms and contracts', () => {
    const sql = readMigration()
    expect(sql.indexOf("set local lock_timeout = '5s'")).toBeGreaterThan(sql.indexOf('begin;'))
    expect(sql.indexOf("set local lock_timeout = '5s'")).toBeLessThan(sql.indexOf('drop trigger'))
  })

  it('uses the room row lock for contract lifecycle writes', () => {
    const sql = readMigration()
    expect(sql).toMatch(/from public\.rooms[\s\S]*?for no key update/)
    expect(sql).toMatch(/before insert or update of room_id, status[\s\S]*?on public\.contracts/)
  })

  it('blocks deletion of room history and keeps the bulk RPC service-role only', () => {
    const sql = readMigration()
    expect(sql).toMatch(/before delete on public\.rooms/)
    expect(sql).toContain('room_has_contract_history')
    expect(sql).toContain('room_has_meter_readings')
    expect(sql).toContain('revoke all on function public.bulk_master_data_action(text, text, uuid[]) from public, anon, authenticated')
    expect(sql).toContain('grant execute on function public.bulk_master_data_action(text, text, uuid[]) to service_role')
  })
})
