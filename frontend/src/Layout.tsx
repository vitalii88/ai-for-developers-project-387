import '@mantine/core/styles.css'

import { Anchor, Box, Button, Container, Group, Loader, MantineProvider, type CSSVariablesResolver } from '@mantine/core'
import { useLayoutEffect, useRef } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router'

// Mantine's defaults fail WCAG AA on white: error red.6 3.3:1, dimmed gray.6 3.3:1, links and filled blue buttons blue.6 3.6:1
const accessibleColors: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-error': 'var(--mantine-color-red-8)',
    '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
    '--mantine-color-anchor': 'var(--mantine-color-blue-8)',
    '--mantine-color-blue-filled': 'var(--mantine-color-blue-8)',
    '--mantine-color-blue-filled-hover': 'var(--mantine-color-blue-9)',
  },
  dark: {},
})

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden>
      <g stroke="var(--mantine-color-blue-6)" strokeLinecap="round">
        <rect x="2" y="4" width="16" height="15" rx="2" />
        <path d="M2 8.5h16M6 2v4M14 2v4" />
      </g>
      <rect x="13.5" y="10.5" width="8" height="12.5" rx="1.5" fill="var(--mantine-color-yellow-5)" stroke="var(--mantine-color-blue-6)" />
      <path d="M16.5 21h2" stroke="var(--mantine-color-blue-6)" strokeLinecap="round" />
    </svg>
  )
}

export default function Layout() {
  const navigation = useNavigation()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const focusedPath = useRef(pathname)

  // A new path moves the focus to its main heading in the same commit; the first load, a submit and a revalidation keep the path
  useLayoutEffect(() => {
    if (focusedPath.current === pathname) return
    focusedPath.current = pathname
    // preventScroll: ScrollRestoration has already put the page at the top or where «Назад» left it
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <MantineProvider cssVariablesResolver={accessibleColors}>
      {/* The grid gives <main> all the height left under the header, whatever the header's height */}
      <Box mih="100dvh" style={{ display: 'grid', gridTemplateRows: 'auto 1fr' }}>
        <header style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
          <Container size="lg">
            <Group justify="space-between" h={60}>
              {/* The label keeps the link's name on a narrow screen, where the text is hidden and the logo is aria-hidden */}
              <Anchor component={Link} to="/" fw={700} underline="never" aria-label="Запись на звонок">
                <Group gap="xs">
                  <Logo />
                  {/* Checked in Chromium: with the text, the header row needs about 470 px, so it shows from xs (576 px) */}
                  <Box component="span" visibleFrom="xs">
                    Запись на звонок
                  </Box>
                </Group>
              </Anchor>
              {/* md, not lg: at 320 px the row still fits while the loader is shown */}
              <Group component="nav" gap="md">
                {/* The old page stays until the next one's loader finishes; this shows it is on the way */}
                {navigation.state === 'loading' && <Loader size="xs" />}
                <Button component={Link} to="/book" color="yellow" autoContrast>
                  Записаться
                </Button>
                <Anchor component={Link} to="/admin">
                  Админка
                </Anchor>
              </Group>
            </Group>
          </Container>
        </header>
        <main ref={main}>
          <Outlet />
        </main>
      </Box>
      <ScrollRestoration />
    </MantineProvider>
  )
}
