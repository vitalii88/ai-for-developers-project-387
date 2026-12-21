import { Anchor, Card, Stack, Text } from '@mantine/core'
import { useLoaderData } from 'react-router'
import BookedSlot from './BookedSlot'
import type { Booking } from './client'
import MainHeading from './MainHeading'

// Tel addresses keep only digits and a plus before the first digit; the visible text stays as the guest entered it
function telHref(phone: string) {
  const digits = phone.replace(/\D/g, '')
  return `tel:${/^[^0-9]*\+/.test(phone) ? '+' : ''}${digits}`
}

export default function UpcomingBookingsPage() {
  const bookings = useLoaderData<Booking[]>()

  return (
    <>
      <MainHeading>Предстоящие записи</MainHeading>
      <Text mt="xs" size="sm" c="gray.7">
        Время указано по Нью-Йорку
      </Text>
      {bookings.length === 0 ? (
        <Text mt="md">Предстоящих записей нет.</Text>
      ) : (
        <Stack component="ul" mt="lg" p={0} style={{ listStyle: 'none' }}>
          {bookings.map((booking) => (
            <Card
              component="li"
              // Bookings never overlap, so no two share a start
              key={booking.start}
              withBorder
              radius="lg"
              padding="lg"
              // Card hides overflow, so a long email or comment word would be cut off on a narrow screen
              style={{ overflowWrap: 'anywhere' }}
            >
              <Stack gap="xs">
                <BookedSlot booking={booking} />
                <Text fw={700}>{booking.name}</Text>
                <Anchor href={`mailto:${booking.email}`}>
                  {booking.email}
                </Anchor>
                {booking.phone && <Anchor href={telHref(booking.phone)}>{booking.phone}</Anchor>}
                {/* pre-line keeps the guest's line breaks; gray.7, not dimmed, for WCAG AA on white */}
                {booking.comment && (
                  <Text c="gray.7" style={{ whiteSpace: 'pre-line' }}>
                    {booking.comment}
                  </Text>
                )}
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </>
  )
}
