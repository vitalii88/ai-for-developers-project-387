package main

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// The rules and texts match frontend/src/validation.ts; api/validation-cases.json holds the cases both pass

var slug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// trim strips what JavaScript's String.prototype.trim strips: unicode.IsSpace without U+0085, plus U+FEFF
func trim(s string) string {
	return strings.TrimFunc(s, func(r rune) bool {
		return r == '\ufeff' || (unicode.IsSpace(r) && r != '\u0085')
	})
}

// textFits reports whether s holds 1 to maxChars characters; the caller trims it first
func textFits(s string, maxChars int) bool {
	n := utf8.RuneCountInString(s)
	return n >= 1 && n <= maxChars
}

// validationFailed is the 422 body: every field error at once, keyed by the JSON field name
func validationFailed(fields map[string]string) api.ApiError {
	return api.ApiError{Code: "validation_failed", Message: "Проверьте поля", Fields: &fields}
}

// A repeated id needs the database, so the handler checks it
func validateEventType(t api.EventType) (api.EventType, map[string]string) {
	t.Id = trim(t.Id)
	t.Title = trim(t.Title)
	t.Description = trim(t.Description)

	fields := map[string]string{}
	if !slug.MatchString(t.Id) || len(t.Id) > 50 {
		fields["id"] = "Только строчные латинские буквы, цифры и дефис между ними, до 50 символов"
	}
	if !textFits(t.Title, 100) {
		fields["title"] = "Введите название, до 100 символов"
	}
	if !textFits(t.Description, 500) {
		fields["description"] = "Введите описание, до 500 символов"
	}
	if t.DurationMinutes < 5 || t.DurationMinutes > 1260 {
		fields["durationMinutes"] = "Целое число минут от 5 до 1260"
	}
	return t, fields
}

// An empty comment or phone becomes none; whether start gives a slot needs the database, so the handler checks it
func validateBooking(b api.BookingInput) (api.BookingInput, map[string]string) {
	b.Name = trim(b.Name)
	b.Email = trim(b.Email)
	if b.Phone != nil {
		phone := trim(*b.Phone)
		b.Phone = &phone
		if phone == "" {
			b.Phone = nil
		}
	}
	if b.Comment != nil {
		comment := trim(*b.Comment)
		b.Comment = &comment
		if comment == "" {
			b.Comment = nil
		}
	}

	fields := map[string]string{}
	if !textFits(b.Name, 100) {
		fields["name"] = "Введите имя, до 100 символов"
	}
	// The pattern takes only ASCII, so its length in bytes is its length in characters
	if len(b.Email) > 254 || !email.MatchString(b.Email) {
		fields["email"] = "Введите email вида name@example.com"
	}
	if b.Phone != nil && !validPhone(*b.Phone) {
		fields["phone"] = "Введите телефон, например +1 555 123-4567"
	}
	if b.Comment != nil && !textFits(*b.Comment, 500) {
		fields["comment"] = "Комментарий — до 500 символов"
	}
	return b, fields
}

// The phone rules match frontend/src/validation.ts: up to 30 characters, allowed symbols and at least 5 digits
func validPhone(s string) bool {
	if utf8.RuneCountInString(s) > 30 || !phoneChars.MatchString(s) {
		return false
	}
	digits := 0
	for _, r := range s {
		if r >= '0' && r <= '9' {
			digits++
		}
	}
	return digits >= 5
}

var phoneChars = regexp.MustCompile(`^[0-9 +()-]+$`)

// The browser's (WHATWG) email rule, with at least two domain labels; a backtick is in it, so it is not a raw string
var email = regexp.MustCompile("^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$")

var (
	weekdays = []api.Weekday{api.Mon, api.Tue, api.Wed, api.Thu, api.Fri, api.Sat, api.Sun}
	// HH:MM on :00 or :30; 24:00, the end of the day, only as the end
	halfHour      = regexp.MustCompile(`^([01][0-9]|2[0-3]):[03]0$`)
	halfHourOrEnd = regexp.MustCompile(`^(([01][0-9]|2[0-3]):[03]0|24:00)$`)
)

// Unknown days are dropped here: the handler answers them with bad_request first
func validateWorkingTime(w api.WorkingTimeInput) (api.WorkingTimeInput, map[string]string) {
	w.Days = slices.DeleteFunc(slices.Clone(weekdays), func(d api.Weekday) bool { return !slices.Contains(w.Days, d) })

	fields := map[string]string{}
	if len(w.Days) == 0 {
		fields["days"] = "Выберите хотя бы один день"
	}
	// Zero-padded HH:MM strings compare in time order, so no parsing
	fromOK := halfHour.MatchString(w.From) && w.From >= "03:00"
	if !fromOK {
		fields["from"] = "Время от 03:00 до 23:30 с шагом 30 минут"
	}
	// A wrong from has its own error, so to is not compared with it
	if !halfHourOrEnd.MatchString(w.To) || fromOK && w.To <= w.From {
		fields["to"] = "Время позже начала, до 24:00 с шагом 30 минут"
	}
	return w, fields
}
