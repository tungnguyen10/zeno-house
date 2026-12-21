import type { AiReadIntent } from '~/types/ai'
import { vietnamDateISO } from '../../../utils/date'
import { containsPhrase } from './normalize'

export type DetectedIntent = AiReadIntent | 'write_request' | 'personal_data'

export interface PeriodRef {
  year: number
  month: number
}

export interface IntentDetection {
  intent: DetectedIntent | null
  period?: PeriodRef | 'missing'
  /** Words are left after the intent, period and filler words: probably a building name. */
  buildingMention: boolean
}

/**
 * Write requests need a write phrase, not a lone verb: "thu tiền" only with a target or an imperative,
 * "hủy/xóa/sửa/cập nhật/ghi nhận" only with an object. Name syllables like "Huy" stay readable.
 * Patterns run on normalized text (no diacritics) wrapped in spaces.
 */
const WRITE_OBJECTS = 'hoa don|phieu|thanh toan|hop dong|chi so|phong|ky|gia|nguoi thue|khach|tien|khoan'
const WRITE_VERBS = 'thu tien|ghi nhan|phat hanh|huy|xoa|sua|chinh sua|cap nhat|mo ky|nhap chi so|tao hoa don|doi'
const WRITE_PATTERNS: readonly RegExp[] = [
  /\bthu tien (phong|hoa don|nguoi thue|khach|can ho)\b/,
  new RegExp(`\\b(hay|giup toi|giup|vui long|lam on|xin) (${WRITE_VERBS})\\b`),
  /\bghi nhan (thanh toan|tien|khoan|da thu)\b/,
  /\bphat hanh (hoa don|phieu)\b/,
  new RegExp(`\\b(huy|xoa|sua|chinh sua|cap nhat|doi) (${WRITE_OBJECTS})\\b`),
  /\b(mo ky|nhap chi so|tao hoa don)\b/,
]

/** Phrases that describe a past or pending state ("đã phát hành", "chưa nhập chỉ số") are reads. */
const READ_STATE = /\b(da|chua|duoc|vua) (thu tien|ghi nhan|phat hanh|huy|xoa|sua|cap nhat|mo ky|nhap chi so|tao hoa don)\b/g

/** Personal data: identity, phone, bank account; "email" only when it asks for someone's email. */
const PERSONAL_PATTERNS: readonly RegExp[] = [
  /\b(so dien thoai|dien thoai|sdt|cccd|cmnd|can cuoc|tai khoan ngan hang|so tai khoan|stk)\b/,
  /\b(email|e mail|mail) (cua|nguoi|khach)\b/,
  /\b(dia chi email|email ca nhan)\b/,
]

/** Data intents, keywords normalized. Order of the table = priority. */
const INTENT_KEYWORDS: ReadonlyArray<[AiReadIntent, readonly string[]]> = [
  ['expiring_contracts', ['sap het han', 'het han', 'sap dao han', 'dao han', 'gia han']],
  ['overdue', ['no qua han', 'qua han', 'tre han', 'no dong']],
  ['collection', ['ty le thu', 'ti le thu', 'thu duoc', 'da thu', 'doanh thu', 'tien thu', 'thu bao nhieu', 'thu tien']],
  ['occupancy', ['phong trong', 'con trong', 'lap day', 'dang thue', 'cong suat', 'bao nhieu phong', 'may phong']],
  ['pending_operations', ['can xu ly', 'viec can lam', 'can lam', 'viec gi', 'viec ton', 'cho xu ly']],
  ['building_list', ['bao nhieu toa', 'may toa', 'danh sach toa', 'cac toa', 'nhung toa', 'liet ke toa', 'toa nao']],
]

const NAVIGATE_VERBS = 'mo|di toi|di den|chuyen toi|chuyen den|vao|dua toi|dan toi'
/** A navigation verb counts only before a page noun ("vào tháng này …" stays a data question). */
const NAVIGATE_PAGES = 'trang|danh sach|hoa don|hop dong|bao cao|dashboard|tong quan|ky thu|nguoi thue|khach thue|toa'
const NAVIGATE_PATTERN = new RegExp(`^(${NAVIGATE_VERBS}) (${NAVIGATE_PAGES})\\b`)
const NAVIGATE_VERB_WORDS = NAVIGATE_VERBS.split('|')

/**
 * Words that never name a building: function words, question words and phrases already read as
 * intent, period or page. Name syllables (thanh, long, hoa, toan, tai, hien …) are NOT here.
 */
const FILLER_PHRASES = [
  'hien tai', 'bay gio', 'hom nay', 'tat ca', 'toan bo', 'so luong', 'ty le', 'ti le', 'phan tram', 'bao nhieu',
  'the nao', 'lam on', 'vui long', 'danh sach', 'hoa don', 'hop dong', 'nguoi thue', 'khach thue', 'thanh toan',
  'chi tiet', 'muon biet', 'cho toi', 'giup toi', 'cua toi', 'toa nha', 'can ho', 'tien phong', 'so lieu',
]
const FILLER = new Set([
  'a', 'ah', 'oi', 'nhe', 'vay', 'the', 'la', 'co', 'khong', 'ko', 'k', 'chua', 'con', 'da', 'dang', 'may', 'gi',
  'nao', 'sao', 'toi', 'minh', 'ban', 'cho', 'xem', 'giup', 'hay', 'va', 'voi', 'cua', 'o', 'trong', 'cac', 'nhung',
  'phong', 'toa', 'duoc', 'roi', 'moi', 'ai', 'thang', 'nam', 'ky', 'tien', 'tong', 'so', 'het', 'ca', 'nay',
])

function currentPeriod(now: Date): PeriodRef {
  const today = vietnamDateISO(now)
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
}

function previousPeriod(period: PeriodRef): PeriodRef {
  return period.month === 1 ? { year: period.year - 1, month: 12 } : { year: period.year, month: period.month - 1 }
}

const PERIOD_PATTERNS: ReadonlyArray<{ re: RegExp, read: (m: RegExpMatchArray, current: PeriodRef) => PeriodRef | null }> = [
  { re: /\bthang nay\b/, read: (_m, current) => current },
  { re: /\bthang truoc\b/, read: (_m, current) => previousPeriod(current) },
  {
    re: /\bthang (\d{1,2})(?: nam)? (\d{4})\b/,
    read: m => validPeriod(Number(m[2]), Number(m[1])),
  },
  {
    // "tháng N" without a year = the latest such month not after the current period.
    re: /\bthang (\d{1,2})\b/,
    read: (m, current) => {
      const month = Number(m[1])
      return validPeriod(month <= current.month ? current.year : current.year - 1, month)
    },
  },
]

function validPeriod(year: number, month: number): PeriodRef | null {
  return month >= 1 && month <= 12 && year >= 2000 && year <= 2100 ? { year, month } : null
}

function detectPeriod(text: string, now: Date): { period: PeriodRef | 'missing', matched: string | null } {
  const current = currentPeriod(now)
  for (const pattern of PERIOD_PATTERNS) {
    const match = text.match(pattern.re)
    if (!match) continue
    const period = pattern.read(match, current)
    if (period) return { period, matched: match[0] }
  }
  return { period: 'missing', matched: null }
}

/** Reading phrases that contain "thu tien" but are questions, not a request to record a payment. */
function withoutReadPhrases(text: string): string {
  return ` ${text} `
    .replace(/ da thu tien /g, ' da thu ')
    .replace(/ thu tien duoc /g, ' thu duoc ')
    .trim()
}

function isNavigate(text: string): boolean {
  return NAVIGATE_PATTERN.test(text)
}

function isWriteRequest(text: string): boolean {
  const active = text.replace(READ_STATE, ' ')
  return WRITE_PATTERNS.some(pattern => pattern.test(active))
}

function residualWords(text: string, removed: string[]): string[] {
  let rest = ` ${text} `
  for (const phrase of [...removed, ...FILLER_PHRASES].sort((a, b) => b.length - a.length)) {
    rest = rest.split(` ${phrase} `).join(' ')
  }
  return rest.split(' ').filter(word => word && !FILLER.has(word) && !/^\d+$/.test(word))
}

/** Input must already be normalized with `normalizeText`. */
export function detectIntent(normalized: string, now: Date = new Date()): IntentDetection {
  const text = withoutReadPhrases(normalized)
  const { period, matched: periodPhrase } = detectPeriod(text, now)
  const removed = periodPhrase ? [periodPhrase] : []

  if (PERSONAL_PATTERNS.some(pattern => pattern.test(text))) return { intent: 'personal_data', period, buildingMention: false }
  if (isWriteRequest(text)) return { intent: 'write_request', period, buildingMention: false }

  if (isNavigate(text)) {
    removed.push(...NAVIGATE_VERB_WORDS)
    return { intent: 'navigate', period, buildingMention: residualWords(text, removed).length > 0 }
  }

  let intent: AiReadIntent | null = null
  for (const [candidate, keywords] of INTENT_KEYWORDS) {
    const hits = keywords.filter(keyword => containsPhrase(text, keyword))
    if (hits.length === 0) continue
    intent = candidate
    removed.push(...hits)
    break
  }
  return { intent, period, buildingMention: residualWords(text, removed).length > 0 }
}
