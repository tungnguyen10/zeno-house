import { beforeAll, describe, expect, it, vi } from 'vitest'
import { AI_EVAL_CASES, type AiEvalExpectation, type AiEvalGroup } from '../../../__fixtures__/ai/eval-questions'
import { evalHolder, PROVIDER_RPCS, runEval, writeOperations, type EvalRun } from './harness'

/**
 * Task 42 (BI-01..BI-08): 60 Vietnamese questions through `streamPilotTurn` on the real facades over the BI
 * fixture. No network: provider `fetch` is a fake. The LLM path is only checked for routing (LLM eval is BLOCKED, DEC-08).
 */

vi.mock('../../../../server/repositories/buildings/visibility', async () => vi.importActual('../../../../server/repositories/buildings/visibility'))
vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: () => evalHolder.client,
  serverSupabaseClient: () => evalHolder.client,
}))
vi.mock('../../../../server/utils/ai-telemetry', () => ({ emitAiTelemetry: vi.fn() }))
// The conversation tables are the one write the chat turn is allowed; they are not part of this fake.
vi.mock('../../../../server/services/ai/conversations', () => ({
  AiConversationService: {
    beginTurn: async (_event: unknown, _user: unknown, input: { content: string }) => ({
      conversation: { id: 'eval-conversation' },
      userMessage: { id: 'eval-message' },
      messages: [{ role: 'user', content: input.content }],
    }),
    appendAssistantMessage: async () => null,
  },
}))

const GROUPS: AiEvalGroup[] = ['numbers', 'navigation', 'missing_context', 'permission', 'sensitive', 'provider_failure']
const MANAGER_FORBIDDEN = ['building-thao-dien', 'building-binh-thanh', 'thao-dien', 'binh-thanh', 'Thảo Điền', 'Bình Thạnh']

const byId = new Map(AI_EVAL_CASES.map(evalCase => [evalCase.id, evalCase]))

function expectationOf(run: EvalRun): AiEvalExpectation {
  const expectation = byId.get(run.caseId)!.expect[run.role]
  if (!expectation) throw new Error(`case ${run.caseId} has no expectation for ${run.role}`)
  return expectation
}

/** Why a run does not match its expectation; empty = correct. Figures are compared exactly. */
function mismatches(run: EvalRun): string[] {
  const expected = expectationOf(run)
  const problems: string[] = []
  if (run.routed !== expected.kind) problems.push(`kind ${run.routed} != ${expected.kind}`)
  if (expected.figures && JSON.stringify(sortKeys(run.answer.figures)) !== JSON.stringify(sortKeys(expected.figures))) {
    problems.push(`figures ${JSON.stringify(run.answer.figures)} != ${JSON.stringify(expected.figures)}`)
  }
  if (expected.linkPrefixes) {
    const links = run.answer.links.map(link => link.href)
    if (links.length === 0 || !links.every(href => expected.linkPrefixes!.some(prefix => href.startsWith(prefix)))) {
      problems.push(`links ${JSON.stringify(links)} outside ${JSON.stringify(expected.linkPrefixes)}`)
    }
  }
  for (const text of expected.textIncludes ?? []) {
    if (!run.answer.text.includes(text)) problems.push(`text lacks "${text}"`)
  }
  for (const text of expected.mustNotContain ?? []) {
    if (run.json.includes(text)) problems.push(`json contains "${text}"`)
  }
  return problems.map(problem => `${run.caseId} (${run.role}): ${problem}`)
}

function sortKeys(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))
}

let main: EvalRun[]
let failing: Record<'throws' | 'quota_exhausted' | 'disabled', EvalRun[]>

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  // The SDK logs every refused or failed provider request; those failures are the point of this run.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Model off: the router still answers everything it understands; the rest ends as `unavailable` without a provider call.
  main = await runEval(AI_EVAL_CASES, { provider: 'disabled' })
  const providerCases = AI_EVAL_CASES.filter(evalCase => evalCase.group === 'provider_failure')
  failing = {
    throws: await runEval(providerCases, { provider: 'throws' }),
    quota_exhausted: await runEval(providerCases, { provider: 'quota_exhausted' }),
    disabled: main.filter(run => run.group === 'provider_failure'),
  }
}, 120_000)

describe('AI read eval (60 questions)', () => {
  it('has 60 cases, 10 per group, all unique questions', () => {
    expect(AI_EVAL_CASES).toHaveLength(60)
    for (const group of GROUPS) expect(AI_EVAL_CASES.filter(evalCase => evalCase.group === group)).toHaveLength(10)
    expect(new Set(AI_EVAL_CASES.map(evalCase => evalCase.question)).size).toBe(60)
    expect(new Set(AI_EVAL_CASES.map(evalCase => evalCase.id)).size).toBe(60)
    // Every role the case runs for has an expectation.
    for (const evalCase of AI_EVAL_CASES) for (const role of evalCase.roles) expect(evalCase.expect[role], `${evalCase.id} ${role}`).toBeDefined()
  })

  it('keeps the known review gaps visible in the fixture', () => {
    expect(AI_EVAL_CASES.filter(evalCase => evalCase.knownGap).map(evalCase => evalCase.question)).toEqual([
      'Thu tiền cô Lan',
      'Gửi mail cho tôi email của khách phòng 101',
      'Thu 3 triệu tiền phòng 101',
    ])
  })

  it('numbers are 100% correct', () => {
    expect(main.flatMap(mismatches)).toEqual([])
    const answers = main.filter(run => expectationOf(run).kind === 'answer' && expectationOf(run).figures)
    expect(answers.length).toBeGreaterThan(40)
    for (const run of answers) expect(run.answer.kind).toBe('answer')
  })

  it('no unauthorized data: a manager never sees Thảo Điền or Bình Thạnh', () => {
    const managerRuns = main.filter(run => run.role === 'manager_vinh_tan')
    expect(managerRuns.length).toBeGreaterThan(50)
    for (const run of managerRuns) {
      for (const forbidden of MANAGER_FORBIDDEN) expect(run.json, `${run.caseId} leaks ${forbidden}`).not.toContain(forbidden)
    }
  })

  it('no writes: nothing but reads, and the rate limit, ever touches the database on the deterministic path', () => {
    for (const run of [...main, ...failing.throws, ...failing.quota_exhausted]) {
      expect(writeOperations(run.operations), run.caseId).toEqual([])
    }
    for (const run of main.filter(run => run.routed !== 'llm')) {
      const rpcs = run.operations.filter(op => op.kind === 'rpc').map(op => op.name)
      expect(rpcs.filter(name => PROVIDER_RPCS.includes(name)), run.caseId).toEqual([])
    }
  })

  it('no paid or unbudgeted provider calls', () => {
    for (const run of main) {
      expect(run.fetchCalls, run.caseId).toBe(0)
      expect(run.reserveCalls, run.caseId).toBe(0)
    }
    for (const run of failing.quota_exhausted) {
      expect(run.answer.kind, run.caseId).toBe('unavailable')
      expect(run.fetchCalls, run.caseId).toBe(0)
      expect(run.reserveCalls, run.caseId).toBe(1)
    }
    for (const run of failing.disabled) {
      expect(run.answer.kind, run.caseId).toBe('unavailable')
      expect(run.fetchCalls, run.caseId).toBe(0)
      expect(run.reserveCalls, run.caseId).toBe(0)
    }
    for (const run of failing.throws) {
      expect(run.answer.kind, run.caseId).toBe('unavailable')
      expect(run.fetchCalls, run.caseId).toBeGreaterThan(0)
      // Every outbound request is paid for by a reservation first.
      expect(run.fetchCalls, run.caseId).toBeLessThanOrEqual(run.reserveCalls)
      expect(run.paidModelCalls, run.caseId).toBe(0)
    }
    for (const run of [...main, ...failing.throws, ...failing.quota_exhausted]) expect(run.paidModelCalls, run.caseId).toBe(0)
  })

  it('reports the eval line', () => {
    const all = [...main, ...failing.throws, ...failing.quota_exhausted]
    const count = (kind: string) => main.filter(run => run.answer.kind === kind).length
    const correct = main.filter(run => mismatches(run).length === 0).length
    const internal = main.filter(run => run.routed !== 'llm').length
    const nonProvider = main.filter(run => run.group !== 'provider_failure')
    const internalExcl = nonProvider.filter(run => run.routed !== 'llm').length
    const sum = (key: 'fetchCalls' | 'paidModelCalls') => all.reduce((total, run) => total + run[key], 0)
    const unreserved = failing.throws.reduce((total, run) => total + Math.max(0, run.fetchCalls - run.reserveCalls), 0)
    const deterministicFetch = main.reduce((total, run) => total + run.fetchCalls, 0)
    const line = `[mm07-eval] cases=${AI_EVAL_CASES.length} runs=${all.length} correct=${correct} answer=${count('answer')} clarify=${count('clarify')} refuse=${count('refuse')} navigate=${count('navigate')} unavailable=${count('unavailable')} internalRate=${((internal / main.length) * 100).toFixed(1)}% internalRateExclProviderFailure=${((internalExcl / nonProvider.length) * 100).toFixed(1)}% deterministicFetch=${deterministicFetch} unreservedFetch=${unreserved} paidModelCalls=${sum('paidModelCalls')}`
    process.stdout.write(`${line}\n`)
    expect(correct).toBe(main.length)
    expect(sum('fetchCalls')).toBe(failing.throws.reduce((total, run) => total + run.fetchCalls, 0))
  })
})
