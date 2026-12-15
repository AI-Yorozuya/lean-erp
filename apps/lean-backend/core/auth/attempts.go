package auth

import (
	"context"
	"strings"
	"time"

	"lean-backend/core/errs"
	"lean-backend/core/ratelimit"
	"lean-backend/core/web"
)

// 登入的次數上限，規則在 core/intent/rule.md 的「限流」。
// 只擋「從某個 IP 來的」，不會不分 IP 把整個帳號鎖住：那樣攻擊者故意猜錯就能把本人鎖在外面（Auth0 預設也不鎖整個帳號）。
const (
	// 同一個 IP 對同一個帳號失敗太多次，擋這個 IP 對這個帳號；本人從別的地方照樣登得進去。
	LoginFailMax    = 5
	LoginFailWindow = 15 * time.Minute
	// 同一個 IP 不分帳號的登入次數（成功的也算）：擋每個帳號只猜一兩次的撒密碼，和拿 bcrypt 耗 CPU。數字照 Supabase 的預設值。
	LoginIPMax    = 150
	LoginIPWindow = 5 * time.Minute
)

type loginAttempts struct {
	failPerAccountIP *ratelimit.Limiter
	loginPerIP       *ratelimit.Limiter
}

func newLoginAttempts() loginAttempts {
	return loginAttempts{
		failPerAccountIP: ratelimit.New(LoginFailMax, LoginFailWindow),
		loginPerIP:       ratelimit.New(LoginIPMax, LoginIPWindow),
	}
}

// CheckLogin 在查帳號密碼之前呼叫：記一次嘗試，超過上限回 429。account 是送來的帳號。
// 帳號密碼對了要接著呼叫 ClearLogin，這幾次就不算失敗。
//
//	if err := h.tokens.CheckLogin(ctx, Kind, in.Body.Username); err != nil { return nil, err }
//	found, err := h.svc.Authenticate(ctx, ...)
//	if err != nil { return nil, err }
//	h.tokens.ClearLogin(ctx, Kind, in.Body.Username)
//
// 先記再查，不是失敗了才記：同時送進來的一大批猜測，才不會在還沒記到失敗前全部放行。
func (t *Tokens) CheckLogin(ctx context.Context, kind Kind, account string) error {
	ip := web.ClientIP(ctx)
	if !t.attempts.loginPerIP.Allow(ctx, string(kind)+"|"+ip) {
		return errs.TooManyRequests("這個網路送出的登入太多次，請 5 分鐘後再試", "TOO_MANY_LOGIN_ATTEMPTS")
	}
	if !t.attempts.failPerAccountIP.Allow(ctx, accountIPKey(kind, account, ip)) {
		return errs.TooManyRequests("登入失敗太多次，請 15 分鐘後再試", "TOO_MANY_LOGIN_ATTEMPTS")
	}
	return nil
}

// ClearLogin 在帳號密碼對了之後呼叫：清掉這個 IP 對這個帳號的失敗次數。
// 別的 IP 對這個帳號的不清：真的本人登入了，不能順便替正在猜密碼的人歸零。
func (t *Tokens) ClearLogin(ctx context.Context, kind Kind, account string) {
	t.attempts.failPerAccountIP.Reset(ctx, accountIPKey(kind, account, web.ClientIP(ctx)))
}

// accountIPKey 的帳號不分大小寫、去掉頭尾空白：換大小寫重猜也要算在同一個帳號上。
func accountIPKey(kind Kind, account, ip string) string {
	return string(kind) + ":" + strings.ToLower(strings.TrimSpace(account)) + "|" + ip
}
