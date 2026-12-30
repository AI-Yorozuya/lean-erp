package auth

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"

	"lean-backend/core/errs"
)

const testSecret = "test-secret-at-least-32-bytes-long!!"

func newTokens(t *testing.T) *Tokens {
	t.Helper()
	tokens, err := New(testSecret, false, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	return tokens
}

func TestShortSecretIsRefused(t *testing.T) {
	if _, err := New("too-short", false, nil, nil); err == nil || !strings.Contains(err.Error(), "JWT_SECRET") || !strings.Contains(err.Error(), "openssl") {
		t.Errorf("金鑰太短要拒絕，訊息要寫怎麼產生一個：%v", err)
	}
}

func TestBadAccessTokensAreRejected(t *testing.T) {
	tokens := newTokens(t)
	subject := jwt.RegisteredClaims{Subject: strconv.Itoa(7), Audience: jwt.ClaimStrings{"staff"}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))}
	sign := func(method jwt.SigningMethod, key any, change func(*jwt.RegisteredClaims)) string {
		claims := subject
		change(&claims)
		raw, err := jwt.NewWithClaims(method, claims).SignedString(key)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	same := func(*jwt.RegisteredClaims) {}
	secret := []byte(testSecret)

	if id, ok := tokens.verify("staff", sign(jwt.SigningMethodHS256, secret, same)); !ok || id != 7 {
		t.Fatalf("對的 token 要過，下面的才測得出東西：%d %v", id, ok)
	}
	bad := map[string]string{
		"過期的":      sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Second)) }),
		"沒有過期時間的":  sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.ExpiresAt = nil }),
		"簽章不對的":    sign(jwt.SigningMethodHS256, []byte("another-secret-at-least-32-bytes-long"), same),
		"沒寫演算法的":   sign(jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, same),
		"換了演算法的":   sign(jwt.SigningMethodHS512, secret, same),
		"發給別種人的":   sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.Audience = jwt.ClaimStrings{"member"} }),
		"沒寫對象的":    sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.Audience = nil }),
		"id 不是數字的": sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.Subject = "amy" }),
		"id 不是正數的": sign(jwt.SigningMethodHS256, secret, func(c *jwt.RegisteredClaims) { c.Subject = "0" }),
		"亂寫的":      "not-a-token",
	}
	for name, raw := range bad {
		if id, ok := tokens.verify("staff", raw); ok {
			t.Errorf("%s token 不能過：%d", name, id)
		}
	}
}

func TestKindsHaveTheirOwnCookiesAndPaths(t *testing.T) {
	staff, member := Kind("staff"), Kind("member")
	if staff.AccessCookie() == member.AccessCookie() || staff.RefreshCookie() == member.RefreshCookie() || staff.Path() == member.Path() {
		t.Error("不同種類的人 cookie 和路徑都要分開，不然同一個瀏覽器兩邊都登入會互相蓋掉")
	}
	if staff.AccessCookie() != "staff_access" || staff.RefreshCookie() != "staff_refresh" || staff.Path() != "/staff/auth" {
		t.Errorf("名字照 kind 組：%s %s %s", staff.AccessCookie(), staff.RefreshCookie(), staff.Path())
	}
}

func TestBadKindPanics(t *testing.T) {
	for _, kind := range []Kind{"", "Staff", "staff_x", "staff/../x"} {
		func() {
			defer func() {
				if recover() == nil {
					t.Errorf("%q 會變成 cookie 名字和網址，要在啟動時就擋下", kind)
				}
			}()
			newTokens(t).Require(kind)
		}()
	}
}

func TestIDOnlyAnswersForTheSameKind(t *testing.T) {
	ctx := context.WithValue(context.Background(), ctxKey{}, identity{kind: "staff", id: 7})
	if ID(ctx, "staff") != 7 || ID(ctx, "member") != 0 || ID(context.Background(), "staff") != 0 {
		t.Error("ID 只回同一種人的 id，沒登入或種類不對回 0")
	}
}

func TestPasswordLength(t *testing.T) {
	for password, code := range map[string]string{
		"short12":               "PASSWORD_TOO_SHORT",
		"短短短短短短短":               "PASSWORD_TOO_SHORT",
		strings.Repeat("a", 73): "PASSWORD_TOO_LONG",
		strings.Repeat("密", 25): "PASSWORD_TOO_LONG",
	} {
		_, err := HashPassword(password)
		var e *errs.Error
		if !errors.As(err, &e) || e.Status != 400 || e.Code != code {
			t.Errorf("%q 要回 400 %s：%v", password, code, err)
		}
	}
	hash, err := HashPassword("八個中文字八個字")
	if err != nil || CheckPassword(hash, "八個中文字八個字") != nil {
		t.Errorf("八個字（不管中英）就夠，雜湊要比對得回去：%v", err)
	}
}

func TestWrongPasswordAndUnknownAccountLookTheSame(t *testing.T) {
	hash, err := HashPassword("pass-1234")
	if err != nil {
		t.Fatal(err)
	}
	wrong, unknown := CheckPassword(hash, "nope-1234"), CheckPassword("", "pass-1234")
	if wrong == nil || unknown == nil || wrong.Error() != unknown.Error() {
		t.Errorf("密碼錯和帳號不存在要回一模一樣的錯：%v / %v", wrong, unknown)
	}
}

func TestDecoyHashCostsTheSameAsARealOne(t *testing.T) {
	real, err := HashPassword("pass-1234")
	if err != nil {
		t.Fatal(err)
	}
	realCost, _ := bcrypt.Cost([]byte(real))
	decoyCost, err := bcrypt.Cost([]byte(decoyHash))
	if err != nil || decoyCost != realCost {
		t.Errorf("decoyHash 的強度要跟真的帳號一樣，不然回應快慢會透露帳號存不存在：%d %d %v", decoyCost, realCost, err)
	}
}

func TestOnlyTestsUseTheFastHash(t *testing.T) {
	if hashCost != bcrypt.MinCost {
		t.Errorf("go test 裡要用最低強度，登入的測試才不會跑好幾分鐘：%d", hashCost)
	}
}
