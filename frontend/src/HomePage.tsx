import { Badge, Box, Button, Card, Container, List, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router'
import MainHeading from './MainHeading'

export default function HomePage() {
  return (
    <Box
      mih="100%"
      style={{ background: 'linear-gradient(135deg, var(--mantine-color-blue-1), var(--mantine-color-yellow-1))' }}
    >
      <Container size="lg" py={64}>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing={48}>
          <Stack align="flex-start" gap="lg">
            <Badge variant="white" color="dark" size="lg">
              Запись за минуту
            </Badge>
            <MainHeading fz={48}>Запись на звонок</MainHeading>
            {/* gray.7, not dimmed: dimmed is too pale on the gradient for WCAG AA */}
            <Text size="lg" c="gray.7">
              Хватит переписываться в поисках удобного времени: откройте календарь, выберите свободное окно — и звонок
              назначен.
            </Text>
            <Button
              component={Link}
              to="/book"
              size="md"
              color="yellow"
              autoContrast
              rightSection={<span aria-hidden>→</span>}
            >
              Записаться на звонок
            </Button>
          </Stack>
          <Card withBorder radius="lg" padding="xl">
            <Title order={2} size="h4">
              Почему это удобно
            </Title>
            <List mt="md" spacing="xs" c="gray.7">
              <List.Item>Свободное время на 14 дней вперёд</List.Item>
              <List.Item>Длительность звонка под вашу задачу</List.Item>
              <List.Item>Записи не пересекаются: одно время — одна запись</List.Item>
            </List>
          </Card>
        </SimpleGrid>
      </Container>
    </Box>
  )
}
