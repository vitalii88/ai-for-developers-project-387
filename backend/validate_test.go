package main

import (
	"cmp"
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"strings"
	"testing"

	"github.com/vitalii88/ai-for-developers-project-386/backend/api"
)

// validators decode a form's request body as the server does and return its field errors
var validators = map[string]func(body []byte) (map[string]string, error){
	"eventType": func(body []byte) (map[string]string, error) {
		var t api.EventType
		if err := json.Unmarshal(body, &t); err != nil {
			return nil, err
		}
		_, fields := validateEventType(t)
		return fields, nil
	},
	"workingTime": func(body []byte) (map[string]string, error) {
		var w api.WorkingTimeInput
		if err := json.Unmarshal(body, &w); err != nil {
			return nil, err
		}
		_, fields := validateWorkingTime(w)
		return fields, nil
	},
	"booking": func(body []byte) (map[string]string, error) {
		var b api.BookingInput
		if err := json.Unmarshal(body, &b); err != nil {
			return nil, err
		}
		_, fields := validateBooking(b)
		return fields, nil
	},
}

// The frontend runs the same table against its own validation, so the rules and texts cannot drift apart
func TestValidationCases(t *testing.T) {
	raw, err := os.ReadFile("../api/validation-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var table struct {
		Valid map[string]map[string]json.RawMessage
		Cases []struct {
			Form, Field, Result string
			Value               json.RawMessage
			With                map[string]json.RawMessage
			Repeat              int
			ClientOnly          bool
		}
	}
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatal(err)
	}

	for _, c := range table.Cases {
		name := fmt.Sprintf("%s.%s=%s", c.Form, c.Field, c.Value)
		value := c.Value
		if c.Repeat > 0 {
			name += fmt.Sprintf("×%d", c.Repeat)
			var s string
			if err := json.Unmarshal(value, &s); err != nil {
				t.Fatalf("%s: repeat needs a string value: %v", name, err)
			}
			value, _ = json.Marshal(strings.Repeat(s, c.Repeat))
		}
		if c.With != nil {
			with, _ := json.Marshal(c.With)
			name += " with " + string(with)
		}
		t.Run(name, func(t *testing.T) {
			input := maps.Clone(table.Valid[c.Form])
			maps.Copy(input, c.With)
			input[c.Field] = value
			body, _ := json.Marshal(input)

			fields, err := validators[c.Form](body)
			if c.ClientOnly {
				if err == nil {
					t.Fatalf("the body decoded, want a decode error (a 400 on the server)")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if got := cmp.Or(fields[c.Field], "ok"); got != c.Result {
				t.Fatalf("got %q, want %q", got, c.Result)
			}
		})
	}
}
