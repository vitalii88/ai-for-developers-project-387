import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { createBooking, getEventType, listSlots, type Day, type EventType } from './client'
import { send } from './form'

// null: the server has no type with this id
export type BookingData = { eventType: EventType; days: Day[] } | null

export async function loadBooking({ params }: LoaderFunctionArgs): Promise<BookingData> {
  const path = { id: params.id ?? '' }
  const [eventType, days] = await Promise.all([getEventType({ path }), listSlots({ path })])
  // An unknown type is a screen of the page; any other failure is a failed read for the ErrorBoundary
  if (eventType.error?.code === 'not_found') return null
  if (!eventType.data || !days.data) throw new Error('Не удалось загрузить тип события и его слоты')
  return { eventType: eventType.data, days: days.data }
}

// The refusals BookingPage explains to the guest; any other error is a failed send
const refusals = ['conflict', 'slot_unavailable']

export async function book({ request, params }: ActionFunctionArgs) {
  return send(async () => createBooking({ path: { id: params.id ?? '' }, body: await request.json() }), refusals)
}
