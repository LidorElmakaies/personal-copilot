package otel

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel/trace"
)

func TestConsoleLinesCarryTheTraceID(t *testing.T) {
	var out bytes.Buffer
	logger := slog.New(consoleHandler(&out)).With("service", "users")
	logger.InfoContext(t.Context(), "outside a trace")
	if strings.Contains(out.String(), "trace_id") {
		t.Errorf("a trace id without a trace: %s", &out)
	}

	out.Reset()
	span := trace.NewSpanContext(trace.SpanContextConfig{TraceID: trace.TraceID{1}, SpanID: trace.SpanID{2}})
	logger.InfoContext(trace.ContextWithSpanContext(t.Context(), span), "in a trace")
	for _, want := range []string{`"trace_id":"01000000000000000000000000000000"`, `"service":"users"`} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("no %s in %s", want, &out)
		}
	}
}

func TestStart(t *testing.T) {
	tests := map[string]string{
		"without a collector":          "",
		"with a collector that's down": "http://127.0.0.1:1",
	}
	for name, address := range tests {
		t.Run(name, func(t *testing.T) {
			previous := slog.Default()
			t.Cleanup(func() { slog.SetDefault(previous) })
			t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", address)
			stop, err := Start(t.Context(), "test", nil)
			if err != nil {
				t.Fatal(err)
			}
			slog.InfoContext(t.Context(), "a line to flush")

			ctx, cancel := context.WithTimeout(t.Context(), 200*time.Millisecond)
			defer cancel()
			started := time.Now()
			_ = stop(ctx)
			if took := time.Since(started); took > 2*time.Second {
				t.Errorf("stop took %s, past its deadline", took)
			}
		})
	}
}
