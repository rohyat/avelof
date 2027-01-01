import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

const monthNames = Array.from({ length: 12 }, (_, index) => new Date(Date.UTC(2000, index, 1)).toLocaleDateString('en-IN', { month: 'long', timeZone: 'UTC' }))
const monthValue = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}-01`
const monthLabel = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function MonthPicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => (value ? Number(value.slice(0, 4)) : new Date().getUTCFullYear()))
  return <div className="month-picker">
    <span className="month-picker-label">{label}</span>
    <div className="month-picker-field">
      <button type="button" className="month-picker-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><CalendarDays size={16} aria-hidden="true" />{value ? monthLabel(value) : 'Choose month'}</button>
      {value && <button type="button" className="text-link" onClick={() => { onChange(''); setOpen(false) }}>Clear</button>}
    </div>
    {open && <div className="month-picker-panel" role="dialog" aria-label={`${label} months`}>
      <div className="month-picker-year">
        <button type="button" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></button>
        <strong>{year}</strong>
        <button type="button" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight size={18} /></button>
      </div>
      <div className="month-picker-grid">
        {monthNames.map((name, index) => {
          const option = monthValue(year, index)
          return <button key={option} type="button" aria-label={`${name} ${year}`} aria-pressed={option === value} onClick={() => { onChange(option); setOpen(false) }}>{name.slice(0, 3)}</button>
        })}
      </div>
    </div>}
  </div>
}
