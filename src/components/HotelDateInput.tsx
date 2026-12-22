import DateCalendarInput from './DateCalendarInput'
import { hotelRoomPriceForDate, hotelSeasonNotice } from '../services/hotelPricing'

export default function HotelDateInput({ roomRate, checkout = false, allowUnpriced = false, ...props }: {
  label: string; name: string; value: string; min?: string; roomRate?: number; onChange: (date: string) => void; checkout?: boolean; allowUnpriced?: boolean
}) {
  return <DateCalendarInput {...props}
    showTextTrigger={false}
    disabled={!checkout && roomRate === undefined && !allowUnpriced}
    priceForDate={!checkout && roomRate !== undefined ? (date) => hotelRoomPriceForDate(roomRate, date) : undefined}
    priceSuffix=" per room for this night"
    triggerLabel={checkout ? 'View check-out calendar' : allowUnpriced ? 'View check-in date options' : 'View check-in calendar prices'}
    closeLabel={checkout ? 'Close check-out calendar' : 'Close price calendar'}
    helpText={checkout ? 'Select your check-out date. Your check-out date is not charged.' : allowUnpriced ? 'Select your dates. The room rate will be confirmed after your enquiry.' : 'Room-only price per room for the night of each date. Meals extra. Select your check-in date.'}
    notice={checkout || allowUnpriced ? undefined : hotelSeasonNotice}
  />
}
