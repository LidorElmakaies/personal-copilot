// Package di says how long what a factory builds lives: one for the whole service, or a new one for each use.
package di

import "sync"

// Provider gives a T. Who asks doesn't know whether it's shared.
type Provider[T any] func() T

// Singleton builds one T, at its first use, and gives that one to everyone, from any goroutine.
func Singleton[T any](build func() T) Provider[T] { return sync.OnceValue(build) }

// Transient builds a new T each time it's asked for.
func Transient[T any](build func() T) Provider[T] { return build }
