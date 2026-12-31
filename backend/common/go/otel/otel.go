// Package otel starts a service's telemetry: traces, metrics and logs to the Collector.
package otel

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"time"

	"go.opentelemetry.io/contrib/bridges/otelslog"
	"go.opentelemetry.io/contrib/instrumentation/runtime"
	api "go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploggrpc"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetricgrpc"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracegrpc"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/log"
	"go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
)

// Start sets up slog, tracing and metrics for the whole process. Call it first in main, and stop last: stop sends what's
// still waiting. Without a Collector's address, logs go to stdout only. A Collector that's down never fails the service.
func Start(ctx context.Context, service string, version *string) (stop func(context.Context) error, err error) {
	console := consoleHandler(os.Stdout)
	slog.SetDefault(slog.New(console))
	// The exporters read the address from this variable themselves.
	if os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT") == "" {
		slog.WarnContext(ctx, "no telemetry: OTEL_EXPORTER_OTLP_ENDPOINT is not set")
		return func(context.Context) error { return nil }, nil
	}

	attributes := []attribute.KeyValue{attribute.String("service.name", service)}
	if version != nil {
		attributes = append(attributes, attribute.String("service.version", *version))
	}
	if host, err := os.Hostname(); err == nil {
		attributes = append(attributes, attribute.String("service.instance.id", host))
	}
	about := resource.NewSchemaless(attributes...)

	spans, err := otlptracegrpc.New(ctx)
	if err != nil {
		return nil, fmt.Errorf("trace exporter: %w", err)
	}
	metrics, err := otlpmetricgrpc.New(ctx)
	if err != nil {
		return nil, fmt.Errorf("metric exporter: %w", err)
	}
	logs, err := otlploggrpc.New(ctx)
	if err != nil {
		return nil, fmt.Errorf("log exporter: %w", err)
	}
	tracing := sdktrace.NewTracerProvider(sdktrace.WithResource(about), sdktrace.WithBatcher(spans))
	metering := metric.NewMeterProvider(metric.WithResource(about),
		metric.WithReader(metric.NewPeriodicReader(metrics, metric.WithInterval(15*time.Second))))
	logging := log.NewLoggerProvider(log.WithResource(about), log.WithProcessor(log.NewBatchProcessor(logs)))

	// To the console only: the Collector is what failed.
	failures := slog.New(console)
	api.SetErrorHandler(api.ErrorHandlerFunc(func(err error) { //nolint:contextcheck // the SDK gives it none
		failures.LogAttrs(context.Background(), slog.LevelWarn, "telemetry lost", slog.Any("error", err))
	}))
	api.SetTracerProvider(tracing)
	api.SetMeterProvider(metering)
	api.SetTextMapPropagator(propagation.TraceContext{})
	slog.SetDefault(slog.New(slog.NewMultiHandler(console, otelslog.NewHandler(service, otelslog.WithLoggerProvider(logging)))))
	if err := runtime.Start(); err != nil {
		return nil, fmt.Errorf("runtime metrics: %w", err)
	}

	return func(ctx context.Context) error {
		return errors.Join(tracing.Shutdown(ctx), metering.Shutdown(ctx), logging.Shutdown(ctx))
	}, nil
}

func consoleHandler(w io.Writer) slog.Handler {
	return traced{slog.NewJSONHandler(w, nil)}
}

// traced adds the current trace's id to a console line; the OpenTelemetry handler does it by itself.
type traced struct{ slog.Handler }

func (h traced) Handle(ctx context.Context, record slog.Record) error {
	if span := trace.SpanContextFromContext(ctx); span.IsValid() {
		record = record.Clone()
		record.AddAttrs(slog.String("trace_id", span.TraceID().String()))
	}
	return h.Handler.Handle(ctx, record)
}

func (h traced) WithAttrs(attrs []slog.Attr) slog.Handler { return traced{h.Handler.WithAttrs(attrs)} }
func (h traced) WithGroup(name string) slog.Handler       { return traced{h.Handler.WithGroup(name)} }
