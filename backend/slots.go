package main

import (
	"slices"
	"strconv"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

const (
	windowDays = 14 // the booking window, from today by the owner's date
	startStep  = 30 // minutes between the allowed starts, the same for every event type
)

// ownerLocation is ownerTimeZone from the time zone database; without it the server must not start
var ownerLocation = func() *time.Location {
	loc, err := time.LoadLocation(ownerTimeZone)
	if err != nil {
		panic(err)
	}
	return loc
}()

// interval is a span of time, end not included
type interval struct{ start, end time.Time }

// overlaps is the one rule of busy time, for busy slots and for conflicts alike; intervals that only touch do not overlap
func (a interval) overlaps(b interval) bool {
	return a.start.Before(b.end) && b.start.Before(a.end)
}

func bookingWindow(w api.WorkingTime, eventType api.EventType, bookings []interval, now time.Time) []api.Day {
	from, to, length := minuteOfDay(w.From), minuteOfDay(w.To), int(eventType.DurationMinutes)
	y, m, d := now.In(ownerLocation).Date()
	days := make([]api.Day, windowDays)
	for i := range days {
		// time.Date, not added hours, which would shift on clock-change days; hours start at 03:00, after the night change
		at := func(minute int) time.Time { return time.Date(y, m, d+i, 0, minute, 0, 0, ownerLocation) }
		date := at(0)
		days[i] = api.Day{Date: openapi_types.Date{Time: date}, Slots: []api.Slot{}}
		if !slices.Contains(w.Days, weekdays[(date.Weekday()+6)%7]) { // weekdays starts on Monday, time.Weekday on Sunday
			continue
		}
		for start := from; start+length <= to; start += startStep {
			s := api.Slot{Start: at(start), End: at(start + length)}
			if !s.Start.After(now) {
				continue
			}
			s.Free = !slices.ContainsFunc(bookings, interval{s.Start, s.End}.overlaps)
			days[i].Slots = append(days[i].Slots, s)
		}
	}
	return days
}

// Asks bookingWindow, busy slots included, so slot_unavailable and the listed slots cannot disagree
func offersStart(w api.WorkingTime, eventType api.EventType, now, start time.Time) bool {
	return slices.ContainsFunc(bookingWindow(w, eventType, nil, now), func(d api.Day) bool {
		return slices.ContainsFunc(d.Slots, func(s api.Slot) bool { return s.Start.Equal(start) })
	})
}

// Only validated HH:MM gets here, 24:00 included, so the parse errors are ignored
func minuteOfDay(hhmm string) int {
	h, _ := strconv.Atoi(hhmm[:2])
	m, _ := strconv.Atoi(hhmm[3:])
	return h*60 + m
}
