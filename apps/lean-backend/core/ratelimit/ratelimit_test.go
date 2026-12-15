package ratelimit

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestAllowUpToMaxThenRefuse(t *testing.T) {
	ctx := context.Background()
	l := New(3, time.Hour)
	for i := 1; i <= 3; i++ {
		if !l.Allow(ctx, "a") {
			t.Fatalf("第 %d 次就被擋了，上限是 3 次", i)
		}
	}
	if l.Allow(ctx, "a") {
		t.Fatal("第 4 次還放行：超過上限要擋")
	}
	if !l.Allow(ctx, "b") {
		t.Fatal("別的 key 被連累了：每個 key 要各算各的")
	}
}

func TestResetClearsTheCount(t *testing.T) {
	ctx := context.Background()
	l := New(2, time.Hour)
	l.Allow(ctx, "a")
	l.Allow(ctx, "a")
	l.Reset(ctx, "a")
	for i := 1; i <= 2; i++ {
		if !l.Allow(ctx, "a") {
			t.Fatalf("Reset 之後次數沒歸零：第 %d 次就被擋了", i)
		}
	}
}

func TestWindowEnds(t *testing.T) {
	ctx := context.Background()
	l := New(1, 50*time.Millisecond)
	l.Allow(ctx, "a")
	if l.Allow(ctx, "a") {
		t.Fatal("同一個時間內第 2 次還放行")
	}
	time.Sleep(80 * time.Millisecond)
	if !l.Allow(ctx, "a") {
		t.Fatal("時間過了次數沒歸零")
	}
}

func TestConcurrentCallsNeverExceedMax(t *testing.T) {
	ctx := context.Background()
	l := New(5, time.Hour)
	var allowed atomic.Int64
	var wg sync.WaitGroup
	for range 100 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if l.Allow(ctx, "a") {
				allowed.Add(1)
			}
		}()
	}
	wg.Wait()
	if got := allowed.Load(); got != 5 {
		t.Fatalf("100 個同時進來放行了 %d 個，要剛好 5 個", got)
	}
}
