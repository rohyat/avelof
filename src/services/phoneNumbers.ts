export function indianPhoneNumber(value: string) {
  const formatted = value.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/[\u2010-\u2015\u2212]/g, '-')
  if (!/^[+0-9\s()-]+$/.test(formatted.trim())) return ''
  const digits = formatted.replace(/\D/g, '')
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits
  return /^\d{10}$/.test(national) ? national : ''
}