export function indianPhoneNumber(value: string) {
  const formatted = value.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/[\u2010-\u2015\u2212]/g, '-')
  const trimmed = formatted.trim()
  if (!/^[+0-9\s()-]+$/.test(trimmed)) return ''
  let digits = trimmed.replace(/\D/g, '')
  if (trimmed.startsWith('+')) {
    if (!digits.startsWith('91')) return ''
    digits = digits.slice(2)
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2)
  }
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return /^\d{10}$/.test(digits) ? digits : ''
}