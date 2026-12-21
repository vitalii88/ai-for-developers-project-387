package main

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

type server struct {
	db  *sql.DB
	now func() time.Time
}

var (
	notFound  = api.ApiError{Code: "not_found", Message: "Не найдено"}
	malformed = api.ApiError{Code: "bad_request", Message: "Некорректный запрос"}
)

func (s server) ListEventTypes(ctx context.Context, _ api.ListEventTypesRequestObject) (api.ListEventTypesResponseObject, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id, title, description, duration_minutes FROM event_types ORDER BY rowid")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	list := api.ListEventTypes200JSONResponse{} // [] rather than null when there are no types
	for rows.Next() {
		var t api.EventType
		if err := rows.Scan(&t.Id, &t.Title, &t.Description, &t.DurationMinutes); err != nil {
			return nil, err
		}
		list = append(list, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return list, nil
}

func (s server) CreateEventType(ctx context.Context, req api.CreateEventTypeRequestObject) (api.CreateEventTypeResponseObject, error) {
	t, fields := validateEventType(*req.Body)

	// One transaction, so a type with the same id cannot be inserted between the check and the insert
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	// Checked next to the other fields, so every field error comes in one answer
	if _, bad := fields["id"]; !bad {
		var taken bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM event_types WHERE id = ?)", t.Id).Scan(&taken); err != nil {
			return nil, err
		}
		if taken {
			fields["id"] = "Тип с id «" + t.Id + "» уже есть"
		}
	}
	if len(fields) > 0 {
		return api.CreateEventType422JSONResponse(validationFailed(fields)), nil
	}

	if _, err := tx.ExecContext(ctx,
		"INSERT INTO event_types (id, title, description, duration_minutes) VALUES (?, ?, ?, ?)",
		t.Id, t.Title, t.Description, t.DurationMinutes,
	); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return api.CreateEventType201JSONResponse(t), nil
}

func (s server) GetEventType(ctx context.Context, req api.GetEventTypeRequestObject) (api.GetEventTypeResponseObject, error) {
	t, err := loadEventType(ctx, s.db, req.Id)
	if errors.Is(err, sql.ErrNoRows) {
		return api.GetEventType404JSONResponse(notFound), nil
	}
	if err != nil {
		return nil, err
	}
	return api.GetEventType200JSONResponse(t), nil
}

func (s server) ListSlots(ctx context.Context, req api.ListSlotsRequestObject) (api.ListSlotsResponseObject, error) {
	t, err := loadEventType(ctx, s.db, req.Id)
	if errors.Is(err, sql.ErrNoRows) {
		return api.ListSlots404JSONResponse(notFound), nil
	}
	if err != nil {
		return nil, err
	}
	w, err := loadWorkingTime(ctx, s.db)
	if err != nil {
		return nil, err
	}
	now := s.now()
	booked, err := loadBookedTime(ctx, s.db, now)
	if err != nil {
		return nil, err
	}
	return api.ListSlots200JSONResponse(bookingWindow(w, t, booked, now)), nil
}

func (s server) CreateBooking(ctx context.Context, req api.CreateBookingRequestObject) (api.CreateBookingResponseObject, error) {
	// Types are never deleted, so this read needs no transaction
	t, err := loadEventType(ctx, s.db, req.Id)
	if errors.Is(err, sql.ErrNoRows) {
		return api.CreateBooking404JSONResponse(notFound), nil
	}
	if err != nil {
		return nil, err
	}
	b, fields := validateBooking(*req.Body)
	if len(fields) > 0 {
		return api.CreateBooking422JSONResponse(validationFailed(fields)), nil
	}
	end := b.Start.Add(time.Duration(t.DurationMinutes) * time.Minute)

	// The slot, the overlap and the insert in one transaction; every query goes through tx, which holds the one connection
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	now := s.now()
	w, err := loadWorkingTime(ctx, tx)
	if err != nil {
		return nil, err
	}
	if !offersStart(w, t, now, b.Start) {
		return api.CreateBooking422JSONResponse{Code: "slot_unavailable", Message: "Этот слот недоступен, выберите свободный слот из окна записи"}, nil
	}
	booked, err := loadBookedTime(ctx, tx, now)
	if err != nil {
		return nil, err
	}
	if slices.ContainsFunc(booked, interval{b.Start, end}.overlaps) {
		return api.CreateBooking409JSONResponse{Code: "conflict", Message: "Это время уже занято другой записью"}, nil
	}

	if err := saveBooking(ctx, tx, t.Id, b, end); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return api.CreateBooking201JSONResponse{
		Start: b.Start.In(ownerLocation), End: end.In(ownerLocation), EventType: t, Name: b.Name, Email: b.Email, Phone: b.Phone, Comment: b.Comment,
	}, nil
}

func (s server) ListUpcomingBookings(ctx context.Context, _ api.ListUpcomingBookingsRequestObject) (api.ListUpcomingBookingsResponseObject, error) {
	list, err := loadUpcomingBookings(ctx, s.db, s.now())
	if err != nil {
		return nil, err
	}
	return api.ListUpcomingBookings200JSONResponse(list), nil
}

func (s server) GetWorkingTime(ctx context.Context, _ api.GetWorkingTimeRequestObject) (api.GetWorkingTimeResponseObject, error) {
	w, err := loadWorkingTime(ctx, s.db)
	if err != nil {
		return nil, err
	}
	return api.GetWorkingTime200JSONResponse(w), nil
}

func (s server) UpdateWorkingTime(ctx context.Context, req api.UpdateWorkingTimeRequestObject) (api.UpdateWorkingTimeResponseObject, error) {
	// The decoder takes any string as a weekday; an unknown one is a malformed request, as a wrong type is
	if slices.ContainsFunc(req.Body.Days, func(d api.Weekday) bool { return !d.Valid() }) {
		return api.UpdateWorkingTime400JSONResponse(malformed), nil
	}
	w, fields := validateWorkingTime(*req.Body)
	if len(fields) > 0 {
		return api.UpdateWorkingTime422JSONResponse(validationFailed(fields)), nil
	}
	if err := saveWorkingTime(ctx, s.db, w); err != nil {
		return nil, err
	}
	return api.UpdateWorkingTime200JSONResponse{Days: w.Days, From: w.From, To: w.To, TimeZone: ownerTimeZone}, nil
}
