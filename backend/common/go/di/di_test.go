package di_test

import (
	"sync"
	"sync/atomic"
	"testing"

	"personal-copilot/common/go/di"
)

func TestLifetimes(t *testing.T) {
	cases := []struct {
		name  string
		life  func(func() *int) di.Provider[*int]
		built int64
	}{
		{"singleton", di.Singleton[*int], 1},
		{"transient", di.Transient[*int], 20},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var built atomic.Int64
			get := c.life(func() *int { built.Add(1); return new(int) })
			if built.Load() != 0 {
				t.Error("built before its first use")
			}
			var asking sync.WaitGroup
			for range 20 {
				asking.Go(func() { get() })
			}
			asking.Wait()
			if built.Load() != c.built {
				t.Errorf("built %d times", built.Load())
			}
		})
	}
}
