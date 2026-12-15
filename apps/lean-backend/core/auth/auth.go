// Package auth 是登入：簽和驗 access token（JWT）、發 cookie、refresh token 用一次換一張、被偷就整次登入作廢。
//
// 好幾種人會登入（員工、會員），每一種是一個 Kind。Kind 寫進 token 的 aud、cookie 的名字、登入端點的路徑，
// 所以員工的 token 打不了會員的端點，兩種人的 cookie 也不會互相蓋掉。
//
// core 不認識任何 app：這個人是誰由 app 自己查（帳號密碼、手機驗證碼、別家的登入），查到了把那個人的 id 交給 Login；
// refresh token 存在哪張表，由專案實作 Store。
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/golang-jwt/jwt/v5"

	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/logx"
	"lean-backend/core/web"
)

const (
	// AccessLifetime 是 access token 的有效期。驗的時候不查資料庫，所以作廢一個登入最慢這麼久才生效。
	AccessLifetime = 10 * time.Minute
	// RefreshIdle 是 refresh token 多久沒用就失效；每換一次重新算。
	RefreshIdle = 7 * 24 * time.Hour
	// LoginMax 是同一次登入最長多久，到了就要重新登入。
	LoginMax = 30 * 24 * time.Hour
	// ReuseGrace 是用過的 refresh token 還能再換的時間：token 剛過期時前端同時發出的好幾個請求，
	// 會拿同一張來換，晚到的那幾個不能當成被偷。
	ReuseGrace = 10 * time.Second
	// secretMinBytes 是金鑰最短的長度，HS256 至少要 256 個 bit。
	secretMinBytes = 32
)

// Kind 是哪一種會登入的人，例如 "staff"、"member"：只能是小寫英文字母。
type Kind string

var validKind = regexp.MustCompile(`^[a-z]+$`)

// AccessCookie 是放 access token 的 cookie 名字，例如 staff_access。
func (k Kind) AccessCookie() string { return string(k) + "_access" }

// RefreshCookie 是放 refresh token 的 cookie 名字，例如 staff_refresh。
func (k Kind) RefreshCookie() string { return string(k) + "_refresh" }

// Path 是這種人的登入端點放的地方，例如 /staff/auth。refresh token 的 cookie 只在這底下才帶，
// 所以 login、refresh、logout 都要登記在這個路徑底下。
func (k Kind) Path() string { return "/" + string(k) + "/auth" }

func (k Kind) mustBeValid() {
	if !validKind.MatchString(string(k)) {
		panic(fmt.Sprintf("登入的種類 %q 不行：只能用小寫英文字母，例如 staff、member（它會變成 cookie 的名字和網址）", k))
	}
}

// Token 是存起來的一張 refresh token。Hash 是 token 的 SHA-256，原本的字不存。
type Token struct {
	ID         int
	Kind       Kind
	SubjectID  int
	Hash       string
	Family     string // 同一次登入換出來的都是同一個 family；一張被偷，整個 family 作廢
	LoginTime  time.Time
	ExpireTime time.Time
	UsedTime   *time.Time // 用過（換過下一張）的時間；沒用過是 nil
}

// Store 是 refresh token 存在哪裡，由專案實作。每個方法都在 Tokens 開的交易裡跑，tx 就是那個交易。
type Store interface {
	Create(ctx context.Context, tx *sql.Tx, t Token) error
	// Find 用雜湊找一張；找不到回 nil。forUpdate 為 true 時鎖住那一列到交易結束。
	Find(ctx context.Context, tx *sql.Tx, hash string, forUpdate bool) (*Token, error)
	MarkUsed(ctx context.Context, tx *sql.Tx, id int, at time.Time) error
	DeleteFamily(ctx context.Context, tx *sql.Tx, family string) error
	DeleteExpired(ctx context.Context, tx *sql.Tx, now time.Time) error
}

// Tokens 簽發和驗證 token、組登入用的 cookie。整個程式只建一個。
type Tokens struct {
	secret   []byte
	secure   bool
	db       *dbx.DB
	store    Store
	attempts loginAttempts
}

// New 的 secret 是簽 access token 的金鑰（設定裡的 JWT_SECRET）；secure 為 true 時 cookie 只走 https。
// 換金鑰不用做別的事：舊的 access token 失效，前端會拿 refresh token 換一張新的。
func New(secret string, secure bool, db *dbx.DB, store Store) (*Tokens, error) {
	if len(secret) < secretMinBytes {
		return nil, fmt.Errorf("JWT_SECRET 太短：至少要 %d 個字，現在是 %d 個。用 openssl rand -base64 48 產生一個", secretMinBytes, len(secret))
	}
	return &Tokens{secret: []byte(secret), secure: secure, db: db, store: store, attempts: newLoginAttempts()}, nil
}

type ctxKey struct{}

type identity struct {
	kind Kind
	id   int
}

// Require 是這種人的登入檢查（web.Auth）：cookie 裡有還沒過期、發給這種人的 access token 才放行。
// 例如 staff := web.Group(api, "", tokens.Require("staff"))。
func (t *Tokens) Require(kind Kind) web.Auth {
	kind.mustBeValid()
	return func(ctx huma.Context) (context.Context, error) {
		cookie, err := huma.ReadCookie(ctx, kind.AccessCookie())
		if err != nil {
			return nil, errs.Unauthorized("請先登入", "NOT_AUTHENTICATED")
		}
		id, ok := t.verify(kind, cookie.Value)
		if !ok {
			return nil, errs.Unauthorized("請先登入", "NOT_AUTHENTICATED")
		}
		logWho(ctx.Context(), kind, id)
		return context.WithValue(ctx.Context(), ctxKey{}, identity{kind: kind, id: id}), nil
	}
}

// logWho 在這個請求的 log 記下是誰：登入檢查過了、登入成功、換到新 token 時。
func logWho(ctx context.Context, kind Kind, id int) {
	logx.AddRequestAttrs(ctx, slog.String("user_kind", string(kind)), slog.Int("user_id", id))
}

// ID 是登入的那個人的 id。只在過了 Require(kind) 的端點裡有值；種類不對回 0。
func ID(ctx context.Context, kind Kind) int {
	who, _ := ctx.Value(ctxKey{}).(identity)
	if who.kind != kind {
		return 0
	}
	return who.id
}

// sign 簽一張 access token，expires 是過期的時間。
func (t *Tokens) sign(kind Kind, id int, expires time.Time) (string, error) {
	claims := jwt.RegisteredClaims{
		Subject:   strconv.Itoa(id),
		Audience:  jwt.ClaimStrings{string(kind)},
		IssuedAt:  jwt.NewNumericDate(time.Now()),
		ExpiresAt: jwt.NewNumericDate(expires),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(t.secret)
}

// verify 驗一張 access token，回它是誰的。
// 演算法只認 HS256、一定要有過期時間、對象一定要是這種人；有一樣不對就不認。
func (t *Tokens) verify(kind Kind, raw string) (int, bool) {
	var claims jwt.RegisteredClaims
	_, err := jwt.ParseWithClaims(raw, &claims, func(*jwt.Token) (any, error) { return t.secret, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithAudience(string(kind)),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		return 0, false
	}
	id, err := strconv.Atoi(claims.Subject)
	return id, err == nil && id > 0
}

// Login 開一次新的登入（一個新的 family）。id 是 app 查到的那個人。
// 回要發給瀏覽器的兩個 cookie；token 只放 cookie，不放在回應的內容裡。
func (t *Tokens) Login(ctx context.Context, kind Kind, id int) ([]http.Cookie, error) {
	kind.mustBeValid()
	now := time.Now()
	var issued *issuedToken
	err := t.db.WithTx(ctx, func(tx *sql.Tx) error {
		// 順手清掉過期的：沒有背景任務在清，登入的時候清一次就夠。
		if err := t.store.DeleteExpired(ctx, tx, now); err != nil {
			return err
		}
		var err error
		issued, err = issue(ctx, tx, t.store, Token{Kind: kind, SubjectID: id, Family: rand.Text(), LoginTime: now, ExpireTime: now.Add(RefreshIdle)})
		return err
	})
	if err != nil {
		return nil, err
	}
	logWho(ctx, kind, id)
	return t.cookies(kind, issued)
}

// Refresh 拿一張 refresh token 換下一張，回新的兩個 cookie。規則：
//   - 找不到、過期、不是這種人的：401。
//   - 沒用過：標成用過，發下一張。
//   - ReuseGrace 內剛用過：當成同一批請求，照樣發。
//   - 更早以前用過：當成被偷，整個 family 作廢，401。
func (t *Tokens) Refresh(ctx context.Context, kind Kind, raw string) ([]http.Cookie, error) {
	var issued *issuedToken
	err := t.db.WithTx(ctx, func(tx *sql.Tx) error {
		// 鎖住這一列：同時拿同一張來換的請求一個一個來，後到的看得到前一個標的「用過」。
		found, err := t.store.Find(ctx, tx, hashToken(raw), true)
		if err != nil || found == nil || found.Kind != kind {
			return err
		}
		now := time.Now()
		if !now.Before(found.ExpireTime) {
			return nil
		}
		if found.UsedTime != nil && now.Sub(*found.UsedTime) > ReuseGrace {
			slog.WarnContext(ctx, "用過的 refresh token 又被拿來用，這次登入全部作廢", "kind", string(kind), "subject_id", found.SubjectID)
			return t.store.DeleteFamily(ctx, tx, found.Family)
		}
		if found.UsedTime == nil {
			if err := t.store.MarkUsed(ctx, tx, found.ID, now); err != nil {
				return err
			}
		}
		expires := now.Add(RefreshIdle)
		if deadline := found.LoginTime.Add(LoginMax); deadline.Before(expires) {
			expires = deadline
		}
		issued, err = issue(ctx, tx, t.store, Token{Kind: kind, SubjectID: found.SubjectID, Family: found.Family, LoginTime: found.LoginTime, ExpireTime: expires})
		return err
	})
	if err != nil {
		return nil, err
	}
	if issued == nil {
		return nil, errs.Unauthorized("請先登入", "NOT_AUTHENTICATED")
	}
	logWho(ctx, kind, issued.subjectID)
	return t.cookies(kind, issued)
}

// Logout 作廢這張 refresh token 所在的那一次登入；別的裝置的登入不動。token 不認得就什麼都不做。
// 不管有沒有作廢到，都回 LogoutCookies 讓瀏覽器把 cookie 丟掉。
func (t *Tokens) Logout(ctx context.Context, kind Kind, raw string) error {
	return t.db.WithTx(ctx, func(tx *sql.Tx) error {
		found, err := t.store.Find(ctx, tx, hashToken(raw), false)
		if err != nil || found == nil || found.Kind != kind {
			return err
		}
		return t.store.DeleteFamily(ctx, tx, found.Family)
	})
}

// LogoutCookies 讓瀏覽器把這種人的兩個 cookie 丟掉。
func (t *Tokens) LogoutCookies(kind Kind) []http.Cookie {
	return []http.Cookie{
		t.cookie(kind.AccessCookie(), "", "/", -1),
		t.cookie(kind.RefreshCookie(), "", web.Prefix+kind.Path(), -1),
	}
}

// CookieFor 直接發一個已經登入的 access token cookie，給測試「假裝是這個人登入」用。
func (t *Tokens) CookieFor(kind Kind, id int) (*http.Cookie, error) {
	access, err := t.sign(kind, id, time.Now().Add(AccessLifetime))
	if err != nil {
		return nil, err
	}
	return &http.Cookie{Name: kind.AccessCookie(), Value: access, Path: "/"}, nil
}

// issuedToken 是剛發的 refresh token。raw 是原本的字，只在這裡出現一次，資料庫只存它的雜湊。
type issuedToken struct {
	subjectID  int
	raw        string
	expireTime time.Time
}

// issue 發一張新的 refresh token，存它的雜湊。
func issue(ctx context.Context, tx *sql.Tx, store Store, t Token) (*issuedToken, error) {
	raw := rand.Text() + rand.Text()
	t.Hash = hashToken(raw)
	if err := store.Create(ctx, tx, t); err != nil {
		return nil, err
	}
	return &issuedToken{subjectID: t.SubjectID, raw: raw, expireTime: t.ExpireTime}, nil
}

func hashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// cookies 是登入、換 token 成功時要發的兩個 cookie。
func (t *Tokens) cookies(kind Kind, issued *issuedToken) ([]http.Cookie, error) {
	access, err := t.sign(kind, issued.subjectID, time.Now().Add(AccessLifetime))
	if err != nil {
		return nil, err
	}
	return []http.Cookie{
		t.cookie(kind.AccessCookie(), access, "/", int(AccessLifetime.Seconds())),
		t.cookie(kind.RefreshCookie(), issued.raw, web.Prefix+kind.Path(), int(time.Until(issued.expireTime).Seconds())),
	}, nil
}

// Cookie 組一個跟登入 cookie 一樣設定的 cookie（HttpOnly、SameSite=Lax、正式環境只走 https），
// 給 app 放登入過程裡的短期資料，例如接別家登入時要對的 state。maxAge 是秒，-1 是叫瀏覽器丟掉。
func (t *Tokens) Cookie(name, value, path string, maxAge int) http.Cookie {
	return t.cookie(name, value, path, maxAge)
}

// cookie 的 HttpOnly 讓瀏覽器的 JavaScript 讀不到 token。
// SameSite=Lax 是防跨站請求（CSRF）的第二層：別的網站發起的請求不會帶這個 cookie。第一層在 core/web 的 crossOriginProtection。
func (t *Tokens) cookie(name, value, path string, maxAge int) http.Cookie {
	return http.Cookie{
		Name: name, Value: value, Path: path, MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: t.secure,
	}
}
