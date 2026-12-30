// Package ratelimit 是限流：同一個 key 在一段時間內最多幾次。
//
// 計數放在記憶體（用 go-limiter 的 memorystore），重啟會歸零，所以只用在一小時以內的上限；
// 也只算這一個程序自己的，後端開好幾個時每個各算各的。
//
// 「每次都算」就是每次呼叫 Allow；「只算失敗」是先 Allow 再做事，成功了 Reset。
// 先算再做，而不是失敗了才算：同時湧進來的請求才不會在還沒記到失敗前全部放行。
package ratelimit

import (
	"context"
	"time"

	"github.com/sethvargo/go-limiter"
	"github.com/sethvargo/go-limiter/memorystore"
)

// Limiter 是一種上限，例如「15 分鐘 5 次」。不同的 key 各算各的。
type Limiter struct {
	store  limiter.Store
	max    uint64
	window time.Duration
}

// New 建一種上限：每個 key 在 window 內最多 max 次。從一個 key 第一次被算的時候開始計時，
// 時間到了次數整個歸零。
func New(max int, window time.Duration) *Limiter {
	store, err := memorystore.New(&memorystore.Config{
		Tokens:        uint64(max),
		Interval:      window,
		SweepInterval: window,
		SweepMinTTL:   window, // 過了一個 window 沒被用到的 key 才清掉，不會在還該鎖的時候被清
	})
	if err != nil {
		panic(err) // memorystore.New 不會回錯；真的回了是套件改了行為
	}
	return &Limiter{store: store, max: uint64(max), window: window}
}

// Allow 算 key 一次：還沒超過上限回 true，超過了回 false。
func (l *Limiter) Allow(ctx context.Context, key string) bool {
	_, _, _, ok, err := l.store.Take(ctx, key)
	return ok && err == nil
}

// Reset 把 key 的次數清掉。
func (l *Limiter) Reset(ctx context.Context, key string) {
	_ = l.store.Set(ctx, key, l.max, l.window) // 只有 Close 之後才會回錯，Limiter 不會被 Close
}
