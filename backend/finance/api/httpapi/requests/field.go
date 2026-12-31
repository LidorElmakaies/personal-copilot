// Package requests is what each route takes: its JSON, as the types of models.
package requests

import "encoding/json"

// Field is a value that may be left out: Set when it was sent, with a nil Value for null.
type Field[T any] struct {
	Set   bool
	Value *T
}

// UnmarshalJSON runs only for a field that was sent.
func (f *Field[T]) UnmarshalJSON(raw []byte) error {
	f.Set = true
	return json.Unmarshal(raw, &f.Value)
}

// orZero is what was sent. Null is the zero value, which the rules of models refuse.
func (f Field[T]) orZero() *T {
	if f.Set && f.Value == nil {
		return new(T)
	}
	return f.Value
}
