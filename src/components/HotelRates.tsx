import { useState } from 'react'
import { BedDouble, Check, Coffee, DoorOpen, UtensilsCrossed, X } from 'lucide-react'
import type { Hotel } from '../types'
import { selectedHotelRoom } from '../services/hotelService'
import { hotelRoomOccupancy, minimumHotelRooms, roomDetailsOnRequest } from '../data/hotelRegistration'
import NumberStepper from './NumberStepper'

export default function HotelRates({ hotel, meals, roomType, showRooms = false, compact = false, unassignedRoom = false, onChange, people, rooms, onRoomsChange, extraBedRooms = [], onExtraBedRoomsChange }: { hotel: Hotel; meals?: { breakfast: boolean; dinner: boolean; extraBed?: boolean }; roomType?: string; date?: string; showRooms?: boolean; compact?: boolean; unassignedRoom?: boolean; showInclusions?: boolean; showSeasonNotice?: boolean; onChange?: (breakfast: boolean, dinner: boolean, price: number, roomType?: string, extraBed?: boolean) => void; people?: number; rooms?: string; onRoomsChange?: (value: string) => void; extraBedRooms?: number[]; onExtraBedRoomsChange?: (rooms: number[]) => void }) {
  const [localBreakfast, setBreakfast] = useState(false)
  const [localDinner, setDinner] = useState(false)
  const [localExtraBed, setExtraBed] = useState(false)
  const [localRoom, setRoom] = useState('')
  const selectedRoom = selectedHotelRoom(hotel, showRooms ? roomType ?? localRoom : undefined)
  const breakfast = meals?.breakfast ?? localBreakfast
  const dinner = meals?.dinner ?? localDinner
  const extraBed = meals?.extraBed ?? localExtraBed
  const minimum = unassignedRoom ? 1 : minimumHotelRooms(people ?? 2, selectedRoom?.roomType)
  const roomCount = Number(rooms ?? minimum)
  const mealOptions = unassignedRoom || (hotel.mealOptionsAvailable ?? hotel.breakfastPrice !== undefined)
  const extraBedAvailable = unassignedRoom || (hotel.extraBedAvailable ?? (hotel.extraBedPrice ?? 0) > 0)
  const roomControls = onRoomsChange && <><NumberStepper label="Number of rooms" name="roomCount" min={minimum} max={100} value={rooms ?? minimum} onChange={onRoomsChange} /><small>Room type, capacity and availability will be confirmed with the hotel.</small></>

  function update(nextBreakfast: boolean, nextDinner: boolean, nextExtraBed: boolean, nextRoom = selectedRoom?.roomType) {
    setBreakfast(nextBreakfast)
    setDinner(nextDinner)
    setExtraBed(nextExtraBed)
    onChange?.(nextBreakfast, nextDinner, 0, nextRoom, nextExtraBed)
  }

  return <div className={`hotel-rates${compact ? ' hotel-rates-compact' : ''}`}>
    {!unassignedRoom && <><strong>Tell us your price. Let's bargain.</strong><span>Request our best available rate, including taxes.</span></>}
    {showRooms && hotel.roomRates && <label className="hotel-room-select">Room type<select aria-label="Room type" value={selectedRoom?.roomType} onChange={(event) => { setRoom(event.target.value); update(breakfast, dinner, Boolean(extraBed), event.target.value) }}>{hotel.roomRates.map((room) => <option key={room.roomType} value={room.roomType}>{room.roomType}</option>)}</select></label>}
    {unassignedRoom && <><div className="hotel-preferences-heading"><DoorOpen size={18} aria-hidden="true" /><strong>Room preferences</strong></div>{roomControls}</>}
    {!compact && mealOptions && <fieldset className={`hotel-meal-options${unassignedRoom ? ' hotel-meal-options-compact' : ''}`}><legend>Meals</legend>
      <label><input type="checkbox" checked={breakfast} onChange={(event) => update(event.target.checked, dinner, Boolean(extraBed))} /><Coffee size={18} aria-hidden="true" /> Breakfast</label>
      <label><input type="checkbox" checked={dinner} onChange={(event) => update(breakfast, event.target.checked, Boolean(extraBed))} /><UtensilsCrossed size={18} aria-hidden="true" /> Dinner</label>
      {!unassignedRoom && <small>Meal availability and charges will be confirmed with your quote{selectedRoom?.roomType !== roomDetailsOnRequest ? ` for ${hotelRoomOccupancy(selectedRoom?.roomType)} people per room` : ''}.</small>}
    </fieldset>}
    {!compact && !mealOptions && <span>{hotel.mealPlan === 'Room only' ? 'Ask about meal options.' : hotel.mealPlan}</span>}
    {!compact && !unassignedRoom && extraBedAvailable && <fieldset className="hotel-meal-options hotel-extra-bed"><legend>Extra bed</legend><label><input type="checkbox" checked={extraBed} onChange={(event) => update(breakfast, dinner, event.target.checked)} /><BedDouble size={18} aria-hidden="true" /> Request one extra bed per room</label><small>Subject to availability and quoted separately.</small></fieldset>}
    {unassignedRoom && onExtraBedRoomsChange && Number.isInteger(roomCount) && roomCount >= 1 && roomCount <= 100 && <fieldset className="hotel-meal-options hotel-room-extras"><legend>Extra beds</legend><div className="hotel-room-extra-list">{Array.from({ length: roomCount }, (_, index) => {
      const roomNumber = index + 1
      return <label key={roomNumber} className="hotel-room-extra"><span>Room {roomNumber}</span><span><input type="checkbox" aria-label={`Extra bed for room ${roomNumber}`} checked={extraBedRooms.includes(roomNumber)} onChange={(event) => onExtraBedRoomsChange(event.target.checked ? [...extraBedRooms, roomNumber].sort((first, second) => first - second) : extraBedRooms.filter((room) => room !== roomNumber))} /><BedDouble size={18} aria-hidden="true" /> Extra bed</span></label>
    })}</div></fieldset>}
    {!unassignedRoom && roomControls}
    <span className="hotel-ac-status" role="img" aria-label={`Hot & cold AC ${hotel.hotColdAc ? 'available' : 'not available'}`}>{hotel.hotColdAc ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}<span>Hot &amp; cold AC</span></span>
  </div>
}