import { Anchor, Container, Group } from '@mantine/core'
import { Link, Outlet, useMatch } from 'react-router'

function AdminLink({ to, children }: { to: string; children: string }) {
  // useMatch, not NavLink: NavLink with `end` misses /admin/ with a trailing slash
  const current = useMatch(to) !== null
  return (
    <Anchor
      component={Link}
      to={to}
      aria-current={current ? 'page' : undefined}
      c={current ? undefined : 'dimmed'}
      fw={current ? 700 : undefined}
    >
      {children}
    </Anchor>
  )
}

export default function AdminLayout() {
  return (
    <Container size="lg" py="xl">
      <Group component="nav" aria-label="Админка" gap="lg" mb="md">
        <AdminLink to="/admin">Предстоящие записи</AdminLink>
        <AdminLink to="/admin/event-types">Типы событий</AdminLink>
        <AdminLink to="/admin/working-time">Рабочее время</AdminLink>
      </Group>
      <Outlet />
    </Container>
  )
}
