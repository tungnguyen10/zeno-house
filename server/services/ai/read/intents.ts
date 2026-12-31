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
  /**
   * An explicit marker (tòa / nhà / khu / ở / tại / building) is followed by a name. Known names
   * without a marker are matched by the router against the scope; this flag only decides whether
   * an unmatched name means "not found" (controller ruling, fix round 2).
   */
  buildingMention: boolean
}

/**
 * Write requests need a write phrase, not a lone verb: "thu tiền" only with a target or an imperative,
 * "hủy/xóa/sửa/cập nhật/ghi nhận" only with an object. Name syllables like "Huy" stay readable.
 * Patterns run on normalized text (no diacritics) wrapped in spaces.
 */
const WRITE_OBJECTS = 'hoa don|phieu|thanh toan|hop dong|chi so|phong|ky|gia|nguoi thue|khach|tien|khoan'
const WRITE_VERBS = 'thu tien|ghi nhan|phat hanh|huy|xoa|sua|chinh sua|cap nhat|mo ky|nhap chi so|tao hoa don|doi|danh dau|xac nhan'
// "cô" is left out (same as "có"); "chi tiết" and "ba tháng" are not people.
const PERSON_WORDS = 'anh|chi(?! tiet)|em|ong|ba(?! thang| ky)|chu|khach|nguoi thue'

/** Imperative or marking requests: checked on the raw text, before "đã …" states are read as reads. */
const IMPERATIVE_PATTERNS: readonly RegExp[] = [
  new RegExp(`\\b(hay|giup toi|giup|vui long|lam on|xin) (${WRITE_VERBS})\\b`),
  /^(danh dau|xac nhan)\b/,
  /\b(danh dau|xac nhan) (da )?(thu|thanh toan|tra|phong|hoa don)\b/,
]

/** Write phrases checked after removing state phrases ("đã phát hành", "chưa nhập chỉ số"). */
const WRITE_PATTERNS: readonly RegExp[] = [
  new RegExp(`\\bthu tien (phong|hoa don|can ho|${PERSON_WORDS})\\b`),
  /\bghi nhan (thanh toan|tien|khoan|da thu)\b/,
  /\bphat hanh (hoa don|phieu)\b/,
  new RegExp(`\\b(huy|xoa|sua|chinh sua|cap nhat|doi) (${WRITE_OBJECTS})\\b`),
  /\b(mo ky|nhap chi so|tao hoa don)\b/,
]

/** Phrases that describe a past or pending state ("đã phát hành", "chưa nhập chỉ số") are reads. */
const READ_STATE = /\b(da|chua|duoc|vua) (thu tien|ghi nhan|phat hanh|huy|xoa|sua|cap nhat|mo ky|nhap chi so|tao hoa don)\b/g

/**
 * Personal data: identity and bank data always; contact handles (email / mail / zalo) unless the
 * question is about sending ("gửi email hóa đơn") or an invoice or notice email.
 */
const PERSONAL_PATTERNS: readonly RegExp[] = [
  /\b(so dien thoai|dien thoai|sdt|cccd|cmnd|can cuoc|tai khoan ngan hang|so tai khoan|stk)\b/,
]
const CONTACT = /(^| )(email|e mail|mail|zalo)( |$)/
const CONTACT_NOT_PERSONAL = /\bgui (email|e mail|mail|zalo)\b|\b(email|e mail|mail|zalo) (hoa don|thong bao|nhac)\b/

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
/** Verb + page noun anywhere ("cho tôi vào trang hóa đơn"); only used when no read keyword is present. */
const NAVIGATE_PAGES = 'trang|danh sach|hoa don|hop dong|bao cao|dashboard|tong quan|ky thu|nguoi thue|khach thue|toa'
const NAVIGATE_PATTERN = new RegExp(`(^| )(${NAVIGATE_VERBS}) (${NAVIGATE_PAGES})( |$)`)

/** Explicit building markers; the next word must look like a name. */
const MARKERS = new Set(['toa', 'nha', 'khu', 'o', 'tai', 'building'])
/** Words that never start a building name right after a marker. */
const NOT_NAME_WORDS = new Set([
  'nao', 'nay', 'do', 'day', 'kia', 'minh', 'toi', 'ban', 'chung', 'ta', 'co', 'con', 'la', 'ty', 'ti', 'phong',
  'bao', 'may', 'gi', 'sao', 'dang', 'da', 'chua', 'khong', 'ko', 'cua', 'cac', 'nhung', 'tat', 'tong', 'hien',
  'thang', 'nam', 'ky', 'ben', 'duoc', 'va', 'voi', 'the', 'thi', 'ma', 'nhu', 'moi', 'ca', 'so', 'luc', 'trong',
  'ngoai', 'quan', 'phuong', 'duong', 'tang', 'lau', 'nhe', 'nha', 'a', 'vay', 'roi', 'nua', 'them', 'lai', 'ai', 'nguoi', 'khach',
])
/** Phrases that never start a building name right after a marker ("ở hóa đơn", "tại thời điểm"). */
const NOT_NAME_PHRASES = [
  'hoa don', 'hop dong', 'phong trong', 'lap day', 'qua han', 'het han', 'thu tien', 'can ho', 'thoi diem',
  'thanh toan', 'danh sach', 'bao cao',
]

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

function detectPeriod(text: string, now: Date): PeriodRef | 'missing' {
  const current = currentPeriod(now)
  for (const pattern of PERIOD_PATTERNS) {
    const match = text.match(pattern.re)
    if (!match) continue
    const period = pattern.read(match, current)
    if (period) return period
  }
  return 'missing'
}

/** Reading phrases that contain "thu tien" but are questions, not a request to record a payment. */
function withoutReadPhrases(text: string): string {
  return ` ${text} `
    .replace(/ da thu tien /g, ' da thu ')
    .replace(/ thu tien duoc /g, ' thu duoc ')
    .trim()
}

function isWriteRequest(normalized: string, text: string): boolean {
  if (IMPERATIVE_PATTERNS.some(pattern => pattern.test(normalized))) return true
  const active = text.replace(READ_STATE, ' ')
  return WRITE_PATTERNS.some(pattern => pattern.test(active))
}

function isPersonalData(text: string): boolean {
  if (PERSONAL_PATTERNS.some(pattern => pattern.test(text))) return true
  return CONTACT.test(text) && !CONTACT_NOT_PERSONAL.test(text)
}

/** True when a marker word is followed by something that looks like a building name. */
function hasMarkedName(text: string): boolean {
  const words = text.split(' ')
  for (let i = 0; i < words.length - 1; i++) {
    if (!MARKERS.has(words[i]!)) continue
    const next = words[i + 1]!
    if (MARKERS.has(next) || NOT_NAME_WORDS.has(next)) continue
    const rest = words.slice(i + 1).join(' ')
    if (NOT_NAME_PHRASES.some(phrase => rest === phrase || rest.startsWith(`${phrase} `))) continue
    return true
  }
  return false
}

/** Input must already be normalized with `normalizeText`. */
export function detectIntent(normalized: string, now: Date = new Date()): IntentDetection {
  const text = withoutReadPhrases(normalized)
  const period = detectPeriod(text, now)

  if (isPersonalData(text)) return { intent: 'personal_data', period, buildingMention: false }
  if (isWriteRequest(normalized, text)) return { intent: 'write_request', period, buildingMention: false }

  const buildingMention = hasMarkedName(text)
  const intent = INTENT_KEYWORDS.find(([, keywords]) => keywords.some(keyword => containsPhrase(text, keyword)))?.[0]
  if (intent) return { intent, period, buildingMention }
  if (NAVIGATE_PATTERN.test(text)) return { intent: 'navigate', period, buildingMention }
  return { intent: null, period, buildingMention }
}
