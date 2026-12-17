import { Card, Container, SimpleGrid, Text, Title } from '@mantine/core'
import { Link, useLoaderData } from 'react-router'
import type { EventType } from './client'
import MainHeading from './MainHeading'

export default function EventTypesPage() {
  const eventTypes = useLoaderData<EventType[]>()

  return (
    <Container size="lg" py="xl">
      <MainHeading>Выберите тип события</MainHeading>
      {eventTypes.length === 0 ? (
        <Text mt="md">Владелец ещё не создал ни одного типа события.</Text>
      ) : (
        <SimpleGrid mt="lg" cols={{ base: 1, sm: 2, md: 3 }}>
          {eventTypes.map((eventType) => (
            <Card key={eventType.id} component={Link} to={`/book/${eventType.id}`} td="none" withBorder radius="lg" padding="lg">
              <Title order={2} size="h4">
                {eventType.title}
              </Title>
              {/* pre-line keeps the owner's line breaks; gray.7, not dimmed, for WCAG AA on white */}
              <Text mt="xs" c="gray.7" style={{ whiteSpace: 'pre-line' }}>
                {eventType.description}
              </Text>
              <Text mt="sm" fw={500}>
                {eventType.durationMinutes} мин
              </Text>
            </Card>
          ))}
        </SimpleGrid>
      )}
    </Container>
  )
}
