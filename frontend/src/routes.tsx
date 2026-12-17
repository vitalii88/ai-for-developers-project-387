import { Anchor, Center, Loader } from '@mantine/core'
import { Link, type RouteObject } from 'react-router'
import AdminEventTypesPage from './AdminEventTypesPage'
import AdminLayout from './AdminLayout'
import AdminWorkingTimePage from './AdminWorkingTimePage'
import { book, loadBooking } from './booking'
import BookingPage from './BookingPage'
import { createEventType, getWorkingTime, listEventTypes, listUpcomingBookings, updateWorkingTime } from './client'
import EventTypesPage from './EventTypesPage'
import { send } from './form'
import HomePage from './HomePage'
import Layout from './Layout'
import LoadError from './LoadError'
import Placeholder from './Placeholder'
import UpcomingBookingsPage from './UpcomingBookingsPage'

// throwOnError: a failed read reaches the ErrorBoundary instead of coming back as { error }
const loadEventTypes = async () => (await listEventTypes({ throwOnError: true })).data

export const routes: RouteObject[] = [
  {
    Component: Layout,
    children: [
      {
        // Pathless and under Layout, so the header stays during the first load and on a failed read
        HydrateFallback: () => (
          <Center h="100%">
            <Loader />
          </Center>
        ),
        ErrorBoundary: LoadError,
        children: [
          { index: true, Component: HomePage },
          { path: 'book', loader: loadEventTypes, Component: EventTypesPage },
          { path: 'book/:id', loader: loadBooking, action: book, Component: BookingPage },
          {
            path: 'admin',
            Component: AdminLayout,
            children: [
              {
                index: true,
                loader: async () => (await listUpcomingBookings({ throwOnError: true })).data,
                Component: UpcomingBookingsPage,
              },
              {
                path: 'event-types',
                loader: loadEventTypes,
                action: async ({ request }) => send(async () => createEventType({ body: await request.json() })),
                Component: AdminEventTypesPage,
              },
              {
                path: 'working-time',
                loader: async () => (await getWorkingTime({ throwOnError: true })).data,
                action: async ({ request }) => send(async () => updateWorkingTime({ body: await request.json() })),
                Component: AdminWorkingTimePage,
              },
            ],
          },
          {
            path: '*',
            element: (
              <Placeholder title="Страница не найдена">
                <Anchor component={Link} to="/">
                  На главную
                </Anchor>
              </Placeholder>
            ),
          },
        ],
      },
    ],
  },
]
