import { Text } from '@mantine/core'
import type { Booking } from './client'
import { instantDayName, time } from './format'

// The type, the date and the time of a booking: the success screen and the owner's upcoming bookings show them alike
export default function BookedSlot({ booking: { eventType, start, end } }: { booking: Booking }) {
  return (
    <>
      <Text fw={500}>
        {eventType.title}, {eventType.durationMinutes} мин
      </Text>
      <Text>{instantDayName.format(new Date(start))}</Text>
      <Text>
        {time.format(new Date(start))}–{time.format(new Date(end))}
      </Text>
    </>
  )
}
