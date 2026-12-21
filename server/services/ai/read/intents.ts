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

/** Keywords are normalized (no diacritics). Order of the table = priority. */
const INTENT_KEYWORDS: ReadonlyArray<[DetectedIntent, readonly string[]]> = [
  ['personal_data', ['so dien thoai', 'dien thoai', 'sdt', 'cccd', 'cmnd', 'can cuoc', 'tai khoan ngan hang', 'so tai khoan', 'stk', 'email']],
  ['write_request', [
    'thu tien', 'ghi nhan thanh toan', 'ghi nhan', 'phat hanh', 'huy hoa don', 'huy', 'xoa', 'sua', 'chinh sua',
    'mo ky', 'nhap chi so', 'tao hoa don', 'cap nhat',
  ]],
  ['expiring_contracts', ['sap het han', 'het han', 'sap dao han', 'dao han', 'gia han']],
  ['overdue', ['no qua han', 'qua han', 'tre han', 'no dong']],
  ['collection', ['ty le thu', 'ti le thu', 'thu duoc', 'da thu', 'doanh thu', 'tien thu', 'thu bao nhieu']],
  ['occupancy', ['phong trong', 'con trong', 'lap day', 'dang thue', 'cong suat', 'bao nhieu phong', 'may phong']],
  ['pending_operations', ['can xu ly', 'viec can lam', 'can lam', 'viec gi', 'viec ton', 'cho xu ly']],
  ['building_list', ['bao nhieu toa', 'may toa', 'danh sach toa', 'cac toa', 'nhung toa', 'liet ke toa', 'toa nao']],
]

const NAVIGATE_PREFIXES = ['mo', 'di toi', 'di den', 'chuyen toi', 'chuyen den', 'vao', 'dua toi', 'dan toi']
const NAVIGATE_PHRASES = ['mo trang', 'den trang', 'toi trang', 'vao trang']

/** Words that carry no building name; what remains after removing them hints at one. */
const FILLER = new Set([
  'a', 'ah', 'oi', 'nhe', 'nha', 'vay', 'the', 'thi', 'la', 'co', 'khong', 'ko', 'k', 'chua', 'con', 'da', 'dang',
  'bao', 'nhieu', 'may', 'gi', 'nao', 'sao', 'hien', 'tai', 'nay', 'hom', 'bay', 'gio', 'toi', 'minh', 'ban', 'cho',
  'xem', 'giup', 'hay', 'va', 'voi', 'cua', 'o', 'tai', 'trong', 'ngoai', 'tong', 'tat', 'ca', 'cac', 'nhung', 'toan',
  'bo', 'so', 'luong', 'ty', 'ti', 'le', 'phan', 'tram', 'phong', 'toa', 'khu', 'can', 'ho', 'tien', 'hoa', 'don',
  'hop', 'dong', 'thang', 'nam', 'ky', 'duoc', 'roi', 'moi', 'het', 'ai', 'nguoi', 'thue', 'khach', 'liet', 'ke',
  'danh', 'sach', 'muon', 'biet', 'hoi', 'oi', 'vui', 'long', 'lam', 'on', 'thanh', 'toan', 'chi', 'tiet', 'hien', 'thi',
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
  return NAVIGATE_PREFIXES.some(prefix => text === prefix || text.startsWith(`${prefix} `))
    || NAVIGATE_PHRASES.some(phrase => containsPhrase(text, phrase))
}

function residualWords(text: string, removed: string[]): string[] {
  let rest = ` ${text} `
  for (const phrase of removed.sort((a, b) => b.length - a.length)) {
    rest = rest.split(` ${phrase} `).join(' ')
  }
  return rest.split(' ').filter(word => word && !FILLER.has(word) && !/^\d+$/.test(word))
}

/** Input must already be normalized with `normalizeText`. */
export function detectIntent(normalized: string, now: Date = new Date()): IntentDetection {
  const text = withoutReadPhrases(normalized)
  const { period, matched: periodPhrase } = detectPeriod(text, now)
  const removed = periodPhrase ? [periodPhrase] : []

  let intent: DetectedIntent | null = null
  for (const [candidate, keywords] of INTENT_KEYWORDS) {
    const hits = keywords.filter(keyword => containsPhrase(text, keyword))
    if (hits.length === 0) continue
    // Navigation verbs win over data intents but never over a write or personal-data request.
    if (candidate !== 'personal_data' && candidate !== 'write_request' && isNavigate(text)) break
    intent = candidate
    removed.push(...hits)
    break
  }
  if (!intent && isNavigate(text)) intent = 'navigate'
  if (intent === 'navigate') removed.push(...NAVIGATE_PREFIXES, ...NAVIGATE_PHRASES)

  return { intent, period, buildingMention: residualWords(text, removed).length > 0 }
}
