package staff

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/gen/refreshtoken"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

const testSecret = "test-secret-at-least-32-bytes-long!!"

var ctx = context.Background()

type fixture struct {
	db      *dbx.DB
	svc     *Service
	tokens  *auth.Tokens
	handler http.Handler
}

func setup(t *testing.T) (*fixture, *StaffOut) {
	t.Helper()
	db := testkit.DB(t, migrations.FS)
	f := &fixture{db: db, svc: &Service{DB: db, Ent: store.Client(db)}}
	f.tokens, f.handler = f.serve(t, testSecret)
	amy, err := f.svc.Create(ctx, CreateParams{Username: "amy", Password: "pass-1234", DisplayName: "Amy", Role: Boss})
	if err != nil {
		t.Fatal(err)
	}
	return f, amy
}
func (f *fixture) serve(t *testing.T, secret string) (*auth.Tokens, http.Handler) {
	t.Helper()
	tokens, err := auth.New(secret, false, f.db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	return tokens, web.New(web.Options{Title: "test", Apps: []app.App{App(f.svc, tokens)}})
}
func call(handler http.Handler, method, path, body string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}
func issuedCookie(t *testing.T, rec *httptest.ResponseRecorder, name string) *http.Cookie {
	t.Helper()
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	t.Fatalf("回應裡沒有 %s 這個 cookie：%d %s", name, rec.Code, rec.Body)
	return nil
}
func login(t *testing.T, handler http.Handler) (access, refresh *http.Cookie) {
	t.Helper()
	rec := call(handler, "POST", "/staff/auth/login", `{"username":"amy","password":"pass-1234"}`)
	if rec.Code != 200 {
		t.Fatalf("登入要成功：%d %s", rec.Code, rec.Body)
	}
	return issuedCookie(t, rec, Kind.AccessCookie()), issuedCookie(t, rec, Kind.RefreshCookie())
}

func TestLoginFlow(t *testing.T) {
	f, _ := setup(t)
	client := testkit.NewClient(t, f.handler)

	var failure struct{ Detail, Code string }
	if status, _ := client.Do("GET", "/api/v1/staff/auth/me", nil, &failure); status != 401 || failure.Code != "NOT_AUTHENTICATED" {
		t.Errorf("沒登入要回 401：%d %+v", status, failure)
	}
	status, _ := client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": "amy", "password": "wrong"}, &failure)
	if status != 401 || failure.Code != "INVALID_CREDENTIALS" {
		t.Errorf("密碼不對要回 401：%d %+v", status, failure)
	}
	status, _ = client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": "nobody", "password": "x"}, &failure)
	if status != 401 || failure.Detail != "帳號或密碼不對" {
		t.Errorf("沒這個帳號也回一樣的 401，不透露帳號存不存在：%d %+v", status, failure)
	}

	var me StaffOut
	if status, raw := client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": "amy", "password": "pass-1234"}, &me); status != 200 || me.Username != "amy" {
		t.Fatalf("帳密對了要登入成功：%d %s", status, raw)
	}
	if status, _ := client.Do("GET", "/api/v1/staff/auth/me", nil, &me); status != 200 || me.DisplayName != "Amy" {
		t.Errorf("登入後要拿得到自己：%d %+v", status, me)
	}
	if status, _ := client.Do("POST", "/api/v1/staff/auth/refresh", nil, nil); status != 200 {
		t.Errorf("登入後要換得到 token：%d", status)
	}
	if status, _ := client.Do("GET", "/api/v1/staff/auth/me", nil, &me); status != 200 {
		t.Errorf("換完 token 還是登入的：%d", status)
	}
	if status, _ := client.Do("POST", "/api/v1/staff/auth/logout", nil, nil); status != 200 {
		t.Errorf("登出要成功：%d", status)
	}
	if status, _ := client.Do("GET", "/api/v1/staff/auth/me", nil, nil); status != 401 {
		t.Errorf("登出後瀏覽器要把 cookie 丟掉，回 401：%d", status)
	}
	if status, _ := client.Do("POST", "/api/v1/staff/auth/refresh", nil, nil); status != 401 {
		t.Errorf("登出後不能再換 token：%d", status)
	}
}

func TestLoginCookiesKeepTokensAwayFromJavaScript(t *testing.T) {
	f, _ := setup(t)
	rec := call(f.handler, "POST", "/staff/auth/login", `{"username":"amy","password":"pass-1234"}`)
	access, refresh := issuedCookie(t, rec, Kind.AccessCookie()), issuedCookie(t, rec, Kind.RefreshCookie())
	if len(rec.Result().Cookies()) != 2 {
		t.Errorf("登入要發兩個 cookie：%v", rec.Result().Cookies())
	}
	for _, c := range []*http.Cookie{access, refresh} {
		if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode {
			t.Errorf("%s 要是 HttpOnly 和 SameSite=Lax：JavaScript 讀不到、別的網站發起的請求帶不到。得到 %+v", c.Name, c)
		}
		if strings.Contains(rec.Body.String(), c.Value) {
			t.Errorf("%s 不能出現在回應的內容裡：%s", c.Name, rec.Body)
		}
	}
	if access.Path != "/" || access.MaxAge != int(auth.AccessLifetime.Seconds()) {
		t.Errorf("access token 的 cookie 每支端點都要帶、%v 後過期：%+v", auth.AccessLifetime, access)
	}
	if refresh.Path != "/api/v1/staff/auth" {
		t.Errorf("refresh token 的 cookie 只在登入那幾支端點才帶：%q", refresh.Path)
	}

	rec = call(f.handler, "POST", "/staff/auth/refresh", "", refresh)
	if rec.Code != 200 || len(rec.Result().Cookies()) != 2 || strings.Contains(rec.Body.String(), issuedCookie(t, rec, Kind.RefreshCookie()).Value) {
		t.Errorf("換 token 也是發兩個 cookie、不放在內容裡：%d %s", rec.Code, rec.Body)
	}

	secure, err := auth.New(testSecret, true, f.db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	rec = call(web.New(web.Options{Title: "test", Apps: []app.App{App(f.svc, secure)}}), "POST", "/staff/auth/login", `{"username":"amy","password":"pass-1234"}`)
	for _, c := range rec.Result().Cookies() {
		if !c.Secure {
			t.Errorf("正式環境的 %s 只能走 https", c.Name)
		}
	}
}
func TestOnlyStaffTokensPass(t *testing.T) {
	f, amy := setup(t)
	staffCookie, err := f.tokens.CookieFor(Kind, amy.ID)
	if err != nil {
		t.Fatal(err)
	}
	if rec := call(f.handler, "GET", "/staff/auth/me", "", staffCookie); rec.Code != 200 {
		t.Fatalf("員工的 token 要過，下面的才測得出東西：%d %s", rec.Code, rec.Body)
	}
	memberCookie, err := f.tokens.CookieFor(auth.Kind("member"), amy.ID)
	if err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]*http.Cookie{
		"會員的 cookie":             memberCookie,
		"會員的 token 改放員工的 cookie": {Name: Kind.AccessCookie(), Value: memberCookie.Value},
		"亂寫的":                    {Name: Kind.AccessCookie(), Value: "not-a-token"},
	} {
		rec := call(f.handler, "GET", "/staff/auth/me", "", c)
		if rec.Code != 401 || !strings.Contains(rec.Body.String(), "NOT_AUTHENTICATED") {
			t.Errorf("%s 打員工的端點要回 401：%d %s", name, rec.Code, rec.Body)
		}
	}
}

func TestRefreshTokenIsUsedOnce(t *testing.T) {
	f, _ := setup(t)
	_, first := login(t, f.handler)

	rec := call(f.handler, "POST", "/staff/auth/refresh", "", first)
	if rec.Code != 200 {
		t.Fatalf("換 token 要成功：%d %s", rec.Code, rec.Body)
	}
	second := issuedCookie(t, rec, Kind.RefreshCookie())
	if second.Value == first.Value {
		t.Error("每換一次要發一張新的 refresh token")
	}
	if rec := call(f.handler, "GET", "/staff/auth/me", "", issuedCookie(t, rec, Kind.AccessCookie())); rec.Code != 200 {
		t.Errorf("換來的 access token 要能用：%d", rec.Code)
	}

	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", first); rec.Code != 200 {
		t.Errorf("剛用過的 refresh token 在寬限時間內再拿來換，要照樣換給它：%d %s", rec.Code, rec.Body)
	}
	long := time.Now().Add(-auth.ReuseGrace - time.Second)
	if err := f.svc.Ent.RefreshToken.Update().Where(refreshtoken.TokenHash(hashToken(first.Value))).SetUsedTime(long).Exec(ctx); err != nil {
		t.Fatal(err)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", first); rec.Code != 401 {
		t.Errorf("過了寬限時間、用過的 refresh token 又被拿來用，要回 401：%d", rec.Code)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", second); rec.Code != 401 {
		t.Errorf("舊的被重複使用代表被偷了：整個家族作廢，連最新那一張也不能用：%d", rec.Code)
	}
	if left := f.svc.Ent.RefreshToken.Query().CountX(ctx); left != 0 {
		t.Errorf("作廢要真的從資料庫刪掉（回 401 的那個交易不能 rollback）：還剩 %d 筆", left)
	}
}

func TestRefreshingAtTheSameTimeDoesNotLogOut(t *testing.T) {
	f, _ := setup(t)
	_, refresh := login(t, f.handler)

	codes := make([]int, 20)
	var wg sync.WaitGroup
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = call(f.handler, "POST", "/staff/auth/refresh", "", refresh).Code
		}()
	}
	wg.Wait()
	for _, code := range codes {
		if code != 200 {
			t.Fatalf("同時拿同一張 refresh token 來換（token 剛過期時前端一次發好幾個請求），每一個都要成功：%v", codes)
		}
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", refresh); rec.Code != 200 {
		t.Errorf("同時換完之後不能被登出：%d", rec.Code)
	}
}

func TestRefreshTokenExpires(t *testing.T) {
	f, _ := setup(t)
	if rec := call(f.handler, "POST", "/staff/auth/refresh", ""); rec.Code != 401 {
		t.Errorf("沒帶 refresh token 要回 401：%d", rec.Code)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", &http.Cookie{Name: Kind.RefreshCookie(), Value: "made-up"}); rec.Code != 401 {
		t.Errorf("不認得的 refresh token 要回 401：%d", rec.Code)
	}
	_, refresh := login(t, f.handler)
	if _, err := f.db.Q().ExecContext(ctx, `UPDATE refresh_tokens SET login_time = now() - make_interval(secs => $1)`, (auth.LoginMax - time.Hour).Seconds()); err != nil {
		t.Fatal(err)
	}
	rec := call(f.handler, "POST", "/staff/auth/refresh", "", refresh)
	next := issuedCookie(t, rec, Kind.RefreshCookie())
	if rec.Code != 200 || next.MaxAge > int(time.Hour.Seconds()) || next.MaxAge < int((time.Hour-time.Minute).Seconds()) {
		t.Errorf("登入快滿 %v 時換到的 refresh token 只能再活 1 小時：%d，MaxAge %d 秒", auth.LoginMax, rec.Code, next.MaxAge)
	}
	if _, err := f.db.Q().ExecContext(ctx, `UPDATE refresh_tokens SET expire_time = now() - interval '1 second'`); err != nil {
		t.Fatal(err)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", next); rec.Code != 401 {
		t.Errorf("過期的 refresh token 要回 401：%d", rec.Code)
	}
	login(t, f.handler)
	if expired := f.svc.Ent.RefreshToken.Query().Where(refreshtoken.ExpireTimeLT(time.Now())).CountX(ctx); expired != 0 {
		t.Errorf("登入時要順手清掉過期的 refresh token：還剩 %d 筆", expired)
	}
}

func TestNewRefreshTokenLastsSevenDays(t *testing.T) {
	f, _ := setup(t)
	_, refresh := login(t, f.handler)
	week := int(auth.RefreshIdle.Seconds())
	if refresh.MaxAge > week || refresh.MaxAge < week-60 {
		t.Errorf("剛登入的 refresh token 要活 %v：MaxAge %d 秒", auth.RefreshIdle, refresh.MaxAge)
	}
	next := issuedCookie(t, call(f.handler, "POST", "/staff/auth/refresh", "", refresh), Kind.RefreshCookie())
	if next.MaxAge > week || next.MaxAge < week-60 {
		t.Errorf("每換一次重新算 %v：MaxAge %d 秒", auth.RefreshIdle, next.MaxAge)
	}
}

func TestLogoutOnlyEndsThisDevice(t *testing.T) {
	f, _ := setup(t)
	_, phone := login(t, f.handler)
	_, laptop := login(t, f.handler)
	rec := call(f.handler, "POST", "/staff/auth/logout", "", phone)
	if rec.Code != 200 {
		t.Fatalf("登出要成功：%d %s", rec.Code, rec.Body)
	}
	for _, c := range rec.Result().Cookies() {
		if c.MaxAge >= 0 {
			t.Errorf("登出要叫瀏覽器把 %s 丟掉：%+v", c.Name, c)
		}
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", phone); rec.Code != 401 {
		t.Errorf("登出的那個裝置不能再換 token：%d", rec.Code)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", laptop); rec.Code != 200 {
		t.Errorf("別的裝置的登入不受影響：%d", rec.Code)
	}
	if rec := call(f.handler, "POST", "/staff/auth/logout", ""); rec.Code != 200 {
		t.Errorf("沒帶 token 的登出也回成功，cookie 照樣清掉：%d", rec.Code)
	}
}

func TestDeletingAccountDeletesItsRefreshTokens(t *testing.T) {
	f, amy := setup(t)
	_, refresh := login(t, f.handler)
	if err := f.svc.Ent.Staff.DeleteOneID(amy.ID).Exec(ctx); err != nil {
		t.Fatalf("有 refresh token 的帳號要刪得掉：%v", err)
	}
	if left := f.svc.Ent.RefreshToken.Query().CountX(ctx); left != 0 {
		t.Errorf("刪掉帳號，他的 refresh token 要跟著刪：還剩 %d 筆", left)
	}
	if rec := call(f.handler, "POST", "/staff/auth/refresh", "", refresh); rec.Code != 401 {
		t.Errorf("帳號刪掉之後不能再換 token：%d", rec.Code)
	}
}

func TestDatabaseStoresOnlyTheHash(t *testing.T) {
	f, _ := setup(t)
	_, refresh := login(t, f.handler)
	var stored string
	if err := f.db.Pool().QueryRowContext(ctx, `SELECT token_hash FROM refresh_tokens`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored == refresh.Value || stored != hashToken(refresh.Value) || len(stored) != 64 {
		t.Errorf("資料庫只能存 refresh token 的 SHA-256，不存原本的字：%q", stored)
	}
	var whole string
	if err := f.db.Pool().QueryRowContext(ctx, `SELECT row_to_json(t)::text FROM refresh_tokens t`).Scan(&whole); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(whole, refresh.Value) {
		t.Errorf("整列都不能出現原本的 token：%s", whole)
	}
}

func TestChangingTheSecretKeepsPeopleLoggedIn(t *testing.T) {
	f, _ := setup(t)
	access, refresh := login(t, f.handler)
	_, rotated := f.serve(t, "a-new-secret-at-least-32-bytes-long!")

	if rec := call(rotated, "GET", "/staff/auth/me", "", access); rec.Code != 401 {
		t.Errorf("換了金鑰，舊的 access token 要失效：%d", rec.Code)
	}
	rec := call(rotated, "POST", "/staff/auth/refresh", "", refresh)
	if rec.Code != 200 {
		t.Fatalf("換了金鑰，refresh token 照樣能換：%d %s", rec.Code, rec.Body)
	}
	if rec := call(rotated, "GET", "/staff/auth/me", "", issuedCookie(t, rec, Kind.AccessCookie())); rec.Code != 200 {
		t.Errorf("換來的 access token 是用新金鑰簽的，要能用：%d", rec.Code)
	}
}

func TestDisplayNameLimitCountsCharacters(t *testing.T) {
	f, _ := setup(t)
	name := strings.Repeat("長", 50)
	if created, err := f.svc.Create(ctx, CreateParams{Username: "long", Password: "pass-1234", DisplayName: name, Role: Sales}); err != nil || created.DisplayName != name {
		t.Errorf("中文名字也要填得到 50 個字：%v", err)
	}
}

func TestCreateTrimsUsernameAndDisplayName(t *testing.T) {
	f, _ := setup(t)
	svc := f.svc
	created, err := svc.Create(context.Background(), CreateParams{Username: "  bob  ", Password: "pass-1234", DisplayName: " Bob ", Role: Sales})
	if err != nil || created.Username != "bob" || created.DisplayName != "Bob" {
		t.Errorf("Hook 要把帳號和顯示名稱頭尾的空白去掉：%+v %v", created, err)
	}
	_, err = svc.Create(context.Background(), CreateParams{Username: "   ", Password: "pass-1234", DisplayName: "空白", Role: Sales})
	var e *errs.Error
	if !errors.As(err, &e) || e.Status != 400 {
		t.Errorf("只有空白的帳號要回 400：%v", err)
	}
}
func createAdmin(svc *Service, stdin string, args ...string) (string, error) {
	var out bytes.Buffer
	cmd := createAdminCmd(svc)
	cmd.SetArgs(args)
	cmd.SetIn(strings.NewReader(stdin))
	cmd.SetOut(&out)
	cmd.SetErr(io.Discard)
	err := cmd.ExecuteContext(context.Background())
	return out.String(), err
}

func TestCreateAdminCommand(t *testing.T) {
	f, _ := setup(t)
	svc := f.svc
	if _, err := svc.Ent.Staff.Delete().Exec(ctx); err != nil {
		t.Fatal(err)
	}

	out, err := createAdmin(svc, "pass-1234\n", "--username", "amy", "--display-name", "Amy")
	if err != nil || !strings.Contains(out, "建好了：amy") {
		t.Fatalf("帳號用參數給、密碼用管線餵，要建得起來：%q %v", out, err)
	}
	if found, err := svc.Authenticate(ctx, AuthenticateParams{Username: "amy", Password: "pass-1234"}); err != nil || found.DisplayName != "Amy" || found.Role != Admin {
		t.Errorf("建好的帳號要是管理員、能用那組密碼登入：%+v %v", found, err)
	}

	if out, err := createAdmin(svc, "bob\npass-5678\n"); err != nil || !strings.Contains(out, "帳號：") || !strings.Contains(out, "建好了：bob") {
		t.Errorf("沒給 --username 要問帳號：%q %v", out, err)
	}

	if _, err := createAdmin(svc, "pass-1234\n", "--username", "amy"); err == nil || !strings.Contains(err.Error(), "已經有人用了") {
		t.Errorf("帳號重複要說已經有了：%v", err)
	}
	if _, err := createAdmin(svc, "short\n", "--username", "carl"); err == nil || !strings.Contains(err.Error(), "至少") {
		t.Errorf("密碼太短要拒絕：%v", err)
	}
	if _, err := createAdmin(svc, strings.Repeat("密", 25)+"\n", "--username", "dora"); err == nil || !strings.Contains(err.Error(), "太長") {
		t.Errorf("密碼超過 72 個位元組要拒絕，不能讓 bcrypt 悄悄截掉：%v", err)
	}
	if _, err := createAdmin(svc, "", "--username", "erin"); err == nil {
		t.Error("沒有輸入密碼要拒絕")
	}
}

func TestLoginRejectsBadInput(t *testing.T) {
	f, _ := setup(t)
	client := testkit.NewClient(t, f.handler)
	var failure struct {
		Code   string
		Errors []struct{ Location string }
	}
	status, raw := client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": ""}, &failure)
	if status != 400 || failure.Code != "INVALID_INPUT" || len(failure.Errors) == 0 {
		t.Errorf("送來的格式不對要回 400、INVALID_INPUT 和哪個欄位錯：%d %s", status, raw)
	}
}
func hashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}
func loginFrom(handler http.Handler, ip, password string) (int, string) {
	req := httptest.NewRequest("POST", "/api/v1/staff/auth/login", strings.NewReader(`{"username":"amy","password":"`+password+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Real-IP", ip)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	var e errs.Error
	_ = json.Unmarshal(rec.Body.Bytes(), &e)
	return rec.Code, e.Code
}
func behindProxy(t *testing.T, f *fixture) http.Handler {
	t.Helper()
	tokens, err := auth.New(testSecret, false, f.db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	return web.New(web.Options{Title: "test", ClientIPHeader: "X-Real-IP", Apps: []app.App{App(f.svc, tokens)}})
}

func TestLoginLocksAfterFiveFailuresFromOneIP(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for i := 1; i <= auth.LoginFailMax; i++ {
		if status, code := loginFrom(handler, "203.0.113.1", "wrong"); status != 401 {
			t.Fatalf("第 %d 次猜錯要回 401：%d %s", i, status, code)
		}
	}
	if status, code := loginFrom(handler, "203.0.113.1", "pass-1234"); status != 429 || code != "TOO_MANY_LOGIN_ATTEMPTS" {
		t.Errorf("同一個 IP 猜錯 %d 次之後，密碼對了也要回 429：%d %s", auth.LoginFailMax, status, code)
	}
	if status, code := loginFrom(handler, "203.0.113.2", "pass-1234"); status != 200 {
		t.Errorf("別的 IP 不受影響，要登得進去：%d %s", status, code)
	}
}

func TestManyIPsCannotLockOutTheOwner(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for i := 1; i <= 10; i++ {
		for range auth.LoginFailMax + 1 {
			loginFrom(handler, fmt.Sprintf("203.0.113.%d", i), "wrong")
		}
	}
	if status, code := loginFrom(handler, "198.51.100.1", "pass-1234"); status != 200 {
		t.Errorf("10 個 IP 各自猜錯被擋（加起來 60 次），不能連帶把從別的 IP 登入的本人鎖住：%d %s", status, code)
	}
}
func loginAs(handler http.Handler, ip, username, password string) (int, string) {
	req := httptest.NewRequest("POST", "/api/v1/staff/auth/login", strings.NewReader(`{"username":"`+username+`","password":"`+password+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Real-IP", ip)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	var e errs.Error
	_ = json.Unmarshal(rec.Body.Bytes(), &e)
	return rec.Code, e.Code
}

func TestOneIPIsCappedAcrossAccounts(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for i := 1; i <= auth.LoginIPMax; i++ {
		if status, code := loginAs(handler, "203.0.113.1", fmt.Sprintf("nobody%d", i), "wrong-pass"); status != 401 {
			t.Fatalf("同一個 IP 第 %d 次登入（每次換帳號）還沒到上限，要回 401：%d %s", i, status, code)
		}
	}
	if status, code := loginAs(handler, "203.0.113.1", "amy", "pass-1234"); status != 429 || code != "TOO_MANY_LOGIN_ATTEMPTS" {
		t.Errorf("同一個 IP 不分帳號登入 %d 次之後要回 429，帳號密碼對了也一樣：%d %s", auth.LoginIPMax, status, code)
	}
	if status, code := loginAs(handler, "198.51.100.1", "amy", "pass-1234"); status != 200 {
		t.Errorf("別的 IP 不受影響：%d %s", status, code)
	}
}

func TestLoginLockIgnoresUsernameCase(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for i := range auth.LoginFailMax {
		if status, code := loginAs(handler, "203.0.113.1", []string{"amy", "Amy", " AMY "}[i%3], "wrong-pass"); status != 401 {
			t.Fatalf("第 %d 次猜錯要回 401：%d %s", i+1, status, code)
		}
	}
	if status, code := loginAs(handler, "203.0.113.1", "amy", "pass-1234"); status != 429 || code != "TOO_MANY_LOGIN_ATTEMPTS" {
		t.Errorf("換大小寫、加空白猜也算同一個帳號，%d 次之後要回 429：%d %s", auth.LoginFailMax, status, code)
	}
}

func TestSuccessfulLoginClearsFailures(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for range auth.LoginFailMax - 1 {
		loginFrom(handler, "203.0.113.1", "wrong")
	}
	if status, code := loginFrom(handler, "203.0.113.1", "pass-1234"); status != 200 {
		t.Fatalf("還沒到上限，密碼對了要登得進去：%d %s", status, code)
	}
	for i := 1; i <= auth.LoginFailMax; i++ {
		if status, code := loginFrom(handler, "203.0.113.1", "wrong"); status != 401 {
			t.Fatalf("登入成功後次數要歸零：歸零後第 %d 次猜錯就回了 %d %s", i, status, code)
		}
	}
}

func TestSuccessDoesNotClearOtherIPs(t *testing.T) {
	f, _ := setup(t)
	handler := behindProxy(t, f)
	for range auth.LoginFailMax {
		loginFrom(handler, "203.0.113.66", "wrong")
	}
	if status, _ := loginFrom(handler, "203.0.113.1", "pass-1234"); status != 200 {
		t.Fatalf("本人從自己的 IP 要登得進去：%d", status)
	}
	if status, _ := loginFrom(handler, "203.0.113.66", "pass-1234"); status != 429 {
		t.Errorf("本人登入不能順便替猜密碼的 IP 解鎖：%d", status)
	}
}
func requestLog(t *testing.T) func(path string) map[string]any {
	t.Helper()
	var out bytes.Buffer
	before := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&out, nil)))
	t.Cleanup(func() { slog.SetDefault(before) })
	return func(path string) map[string]any {
		t.Helper()
		var found map[string]any
		for line := range strings.Lines(out.String()) {
			var entry map[string]any
			if json.Unmarshal([]byte(line), &entry) == nil && entry["msg"] == "請求" && entry["path"] == "/api/v1"+path {
				found = entry
			}
		}
		if found == nil {
			t.Fatalf("沒有打 %s 的請求 log：%s", path, out.String())
		}
		return found
	}
}

func TestRequestLogSaysWhoAndFromWhere(t *testing.T) {
	f, amy := setup(t)
	handler := behindProxy(t, f)
	lastLog := requestLog(t)
	from := func(method, path, ip string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(`{"username":"amy","password":"pass-1234"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Real-IP", ip)
		for _, c := range cookies {
			req.AddCookie(c)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}
	wantWho := func(what, path, ip string) {
		t.Helper()
		entry := lastLog(path)
		if entry["ip"] != ip || entry["user_kind"] != string(Kind) || entry["user_id"] != float64(amy.ID) {
			t.Errorf("%s的請求 log 要記 IP %s、是員工 %d：%v", what, ip, amy.ID, entry)
		}
	}

	if rec := from("GET", "/staff/auth/me", "203.0.113.5"); rec.Code != 401 {
		t.Fatalf("沒登入打 me 要 401：%d", rec.Code)
	}
	if entry := lastLog("/staff/auth/me"); entry["ip"] != "203.0.113.5" || entry["user_kind"] != nil || entry["user_id"] != nil {
		t.Errorf("沒登入的請求 log 要有 IP、不能有是誰：%v", entry)
	}

	rec := from("POST", "/staff/auth/login", "203.0.113.6")
	wantWho("登入", "/staff/auth/login", "203.0.113.6")
	access, refresh := issuedCookie(t, rec, Kind.AccessCookie()), issuedCookie(t, rec, Kind.RefreshCookie())

	from("GET", "/staff/auth/me", "203.0.113.7", access)
	wantWho("登入後打端點", "/staff/auth/me", "203.0.113.7")

	from("POST", "/staff/auth/refresh", "203.0.113.8", refresh)
	wantWho("換 token", "/staff/auth/refresh", "203.0.113.8")
}
func TestStaffEndpointsNeedLogin(t *testing.T) {
	f, amy := setup(t)
	for _, c := range []struct{ method, path string }{
		{"GET", "/staff"},
		{"POST", "/staff"},
		{"GET", fmt.Sprintf("/staff/%d", amy.ID)},
		{"PUT", fmt.Sprintf("/staff/%d", amy.ID)},
		{"POST", fmt.Sprintf("/staff/%d/deactivate", amy.ID)},
		{"POST", fmt.Sprintf("/staff/%d/activate", amy.ID)},
	} {
		if rec := call(f.handler, c.method, c.path, ""); rec.Code != 401 {
			t.Errorf("沒登入打 %s %s 要回 401：%d", c.method, c.path, rec.Code)
		}
	}
}

func as(t *testing.T, f *fixture, username, password string) *testkit.Client {
	t.Helper()
	client := testkit.NewClient(t, f.handler)
	if status, raw := client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": username, "password": password}, nil); status != 200 {
		t.Fatalf("%s 要登得進去：%d %s", username, status, raw)
	}
	return client
}

func (f *fixture) add(t *testing.T, username, name string, role Role) *StaffOut {
	t.Helper()
	created, err := f.svc.Create(ctx, CreateParams{Username: username, Password: "pass-1234", DisplayName: name, Role: role})
	if err != nil {
		t.Fatal(err)
	}
	return created
}

func TestMeSaysNameAndRole(t *testing.T) {
	f, _ := setup(t)
	f.add(t, "mei", "小美", Sales)
	f.add(t, "root", "管理員", Admin)
	for _, want := range []StaffOut{
		{Username: "amy", DisplayName: "Amy", Role: Boss, RoleLabel: "老闆"},
		{Username: "mei", DisplayName: "小美", Role: Sales, RoleLabel: "業務"},
		{Username: "root", DisplayName: "管理員", Role: Admin, RoleLabel: "管理員"},
	} {
		var me StaffOut
		if status, raw := as(t, f, want.Username, "pass-1234").Do("GET", "/api/v1/staff/auth/me", nil, &me); status != 200 {
			t.Fatalf("登入後要拿得到自己：%d %s", status, raw)
		}
		if me.Username != want.Username || me.DisplayName != want.DisplayName || me.Role != want.Role || me.RoleLabel != want.RoleLabel {
			t.Errorf("名字和角色要對：要 %+v，得到 %+v", want, me)
		}
	}
}

func TestOnlyBossAndAdminManageStaff(t *testing.T) {
	f, amy := setup(t)
	f.add(t, "mei", "小美", Sales)
	f.add(t, "root", "管理員", Admin)
	sales, boss, admin := as(t, f, "mei", "pass-1234"), as(t, f, "amy", "pass-1234"), as(t, f, "root", "pass-1234")
	one := fmt.Sprintf("/api/v1/staff/%d", amy.ID)
	for _, c := range []struct {
		method, path string
		body         any
	}{
		{"GET", "/api/v1/staff", nil},
		{"GET", one, nil},
		{"POST", "/api/v1/staff", map[string]string{"username": "lin", "password": "pass-1234", "display_name": "小林", "role": "SALES"}},
		{"PUT", one, map[string]string{"display_name": "改名", "role": "BOSS"}},
		{"POST", one + "/deactivate", nil},
		{"POST", one + "/activate", nil},
	} {
		var failure struct{ Detail, Code string }
		if status, _ := sales.Do(c.method, c.path, c.body, &failure); status != 403 || failure.Detail != "你的角色不能做這件事" {
			t.Errorf("業務打 %s %s 要回 403：%d %+v", c.method, c.path, status, failure)
		}
	}
	for who, client := range map[string]*testkit.Client{"老闆": boss, "管理員": admin} {
		if status, raw := client.Do("GET", "/api/v1/staff", nil, nil); status != 200 {
			t.Errorf("%s要看得到員工：%d %s", who, status, raw)
		}
	}
}

func TestAdminIsNotAnEmployee(t *testing.T) {
	f, _ := setup(t)
	root := f.add(t, "root", "管理員", Admin)
	client := as(t, f, "amy", "pass-1234")
	var list struct{ Count int }
	if client.Do("GET", "/api/v1/staff?status=all", nil, &list); list.Count != 1 {
		t.Errorf("名單裡不能有管理員：%d 筆", list.Count)
	}
	one := fmt.Sprintf("/api/v1/staff/%d", root.ID)
	for _, c := range []struct {
		method, path string
		body         any
	}{
		{"GET", one, nil},
		{"PUT", one, map[string]string{"display_name": "改名", "role": "SALES"}},
		{"POST", one + "/deactivate", nil},
	} {
		if status, _ := client.Do(c.method, c.path, c.body, nil); status != 404 {
			t.Errorf("老闆動不到管理員的帳號，%s %s 要回 404：%d", c.method, c.path, status)
		}
	}
	if status, _ := client.Do("POST", "/api/v1/staff", map[string]string{"username": "x", "password": "pass-1234", "display_name": "x", "role": "ADMIN"}, nil); status != 400 {
		t.Errorf("後台不能建管理員：%d", status)
	}
}

func TestListStaff(t *testing.T) {
	f, _ := setup(t)
	carl := f.add(t, "carl", "阿凱", Sales)
	f.add(t, "bob", "小明", Sales)
	if _, err := f.svc.SetActive(ctx, SetActiveParams{ID: carl.ID, Active: false}); err != nil {
		t.Fatal(err)
	}
	client := as(t, f, "amy", "pass-1234")
	for query, want := range map[string]string{
		"":                 "amy,bob",
		"?status=inactive": "carl",
		"?status=all":      "amy,bob,carl",
		"?search=BO":       "bob",
		"?search=%20BO%20": "bob",
		"?search=小明":       "bob",
	} {
		var res struct{ Results []StaffOut }
		if status, raw := client.Do("GET", "/api/v1/staff"+query, nil, &res); status != 200 {
			t.Fatalf("列表要成功：%d %s", status, raw)
		}
		var names []string
		for _, person := range res.Results {
			names = append(names, person.Username)
		}
		if got := strings.Join(names, ","); got != want {
			t.Errorf("GET /staff%s 要列出 %s（預設只列在職的，在職的排前面）：%s", query, want, got)
		}
	}
	if status, _ := client.Do("GET", "/api/v1/staff?status=nope", nil, nil); status != 400 {
		t.Errorf("status 只收 active、inactive、all：%d", status)
	}
}

func TestCreateStaffThenLogIn(t *testing.T) {
	f, _ := setup(t)
	client := as(t, f, "amy", "pass-1234")
	var created StaffOut
	status, raw := client.Do("POST", "/api/v1/staff", map[string]string{"username": "lin", "password": "pass-5678", "display_name": "小林", "role": "SALES"}, &created)
	if status != 200 || !created.Active || created.RoleLabel != "業務" {
		t.Fatalf("新增員工要成功、預設在職：%d %s", status, raw)
	}
	as(t, f, "lin", "pass-5678")

	for _, c := range []struct {
		username, password, name, role string
		status                         int
		detail                         string
	}{
		{"lin", "pass-5678", "同帳號", "SALES", 409, "這個帳號已經有人用了"},
		{" lin ", "pass-5678", "同帳號", "SALES", 409, "這個帳號已經有人用了"},
		{"new", "short", "小林", "SALES", 400, "密碼至少要 8 個字"},
		{"new", "pass-5678", "  ", "SALES", 400, "名字要填"},
		{"  ", "pass-5678", "小林", "SALES", 400, "帳號要填"},
		{"new", "pass-5678", "小林", "ACCOUNTANT", 400, "送出的資料格式不對"},
	} {
		var failure struct{ Detail string }
		body := map[string]string{"username": c.username, "password": c.password, "display_name": c.name, "role": c.role}
		if status, _ := client.Do("POST", "/api/v1/staff", body, &failure); status != c.status || failure.Detail != c.detail {
			t.Errorf("%v 要回 %d「%s」：%d %+v", body, c.status, c.detail, status, failure)
		}
	}
}

func TestUpdateStaff(t *testing.T) {
	f, _ := setup(t)
	bob := f.add(t, "bob", "小明", Sales)
	client := as(t, f, "amy", "pass-1234")
	path := fmt.Sprintf("/api/v1/staff/%d", bob.ID)
	var updated StaffOut
	if status, raw := client.Do("PUT", path, map[string]string{"display_name": " 大明 ", "role": "BOSS"}, &updated); status != 200 || updated.DisplayName != "大明" || updated.Role != Boss || updated.Username != "bob" {
		t.Errorf("改名字、角色要成功，帳號不變：%d %s", status, raw)
	}
	if status, _ := as(t, f, "bob", "pass-1234").Do("GET", "/api/v1/staff", nil, nil); status != 200 {
		t.Errorf("改成老闆就看得到員工：%d", status)
	}
	var failure struct{ Detail string }
	if status, _ := client.Do("PUT", path, map[string]string{"display_name": " ", "role": "BOSS"}, &failure); status != 400 || failure.Detail != "名字要填" {
		t.Errorf("名字不能改成空的：%d %+v", status, failure)
	}
	if status, _ := client.Do("PUT", "/api/v1/staff/99999", map[string]string{"display_name": "x", "role": "SALES"}, nil); status != 404 {
		t.Errorf("改不存在的員工要回 404：%d", status)
	}
	if status, _ := client.Do("DELETE", path, nil, nil); status != 405 {
		t.Errorf("員工不能刪，只能離職：%d", status)
	}
}

func TestRoleChangeTakesEffectRightAway(t *testing.T) {
	f, _ := setup(t)
	bob := f.add(t, "bob", "小明", Boss)
	client := as(t, f, "bob", "pass-1234")
	if status, _ := client.Do("GET", "/api/v1/staff", nil, nil); status != 200 {
		t.Fatalf("老闆看得到員工：%d", status)
	}
	if _, err := f.svc.Update(ctx, UpdateParams{ID: bob.ID, DisplayName: "小明", Role: Sales}); err != nil {
		t.Fatal(err)
	}
	if status, _ := client.Do("GET", "/api/v1/staff", nil, nil); status != 403 {
		t.Errorf("改成業務之後，手上還沒過期的登入也不能再看員工：%d", status)
	}
}

func TestDeactivatedStaffIsOutRightAway(t *testing.T) {
	f, amy := setup(t)
	bob := f.add(t, "bob", "小明", Sales)
	boss, his := as(t, f, "amy", "pass-1234"), as(t, f, "bob", "pass-1234")
	path := fmt.Sprintf("/api/v1/staff/%d", bob.ID)

	var out StaffOut
	if status, raw := boss.Do("POST", path+"/deactivate", nil, &out); status != 200 || out.Active {
		t.Fatalf("設成離職要成功：%d %s", status, raw)
	}
	if status, _ := his.Do("GET", "/api/v1/staff/auth/me", nil, nil); status != 401 {
		t.Errorf("離職當下，手上還沒過期的登入就要失效：%d", status)
	}
	if status, _ := his.Do("POST", "/api/v1/staff/auth/refresh", nil, nil); status != 401 {
		t.Errorf("離職的人換不到新的 token：%d", status)
	}
	for _, password := range []string{"pass-1234", "wrong-pass"} {
		rec := call(f.handler, "POST", "/staff/auth/login", `{"username":"bob","password":"`+password+`"}`)
		if rec.Code != 401 || !strings.Contains(rec.Body.String(), "帳號或密碼不對") {
			t.Errorf("離職的人登不進來，密碼對不對都回一樣的話：%d %s", rec.Code, rec.Body)
		}
	}
	if status, _ := boss.Do("GET", path, nil, &out); status != 200 || out.Active {
		t.Errorf("離職的人紀錄要留著：%d %+v", status, out)
	}

	if status, raw := boss.Do("POST", path+"/activate", nil, &out); status != 200 || !out.Active {
		t.Fatalf("復職要成功：%d %s", status, raw)
	}
	as(t, f, "bob", "pass-1234")

	var failure struct{ Detail string }
	if status, _ := boss.Do("POST", fmt.Sprintf("/api/v1/staff/%d/deactivate", amy.ID), nil, &failure); status != 400 || failure.Detail != "不能把自己離職" {
		t.Errorf("不能把自己離職：%d %+v", status, failure)
	}
	if status, _ := boss.Do("POST", "/api/v1/staff/99999/deactivate", nil, nil); status != 404 {
		t.Errorf("設不存在的員工離職要回 404：%d", status)
	}
}

func TestSeedCanRunAgain(t *testing.T) {
	f, _ := setup(t)
	for range 2 {
		if err := f.svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if count := f.svc.Ent.Staff.Query().CountX(ctx); count != 5 {
		t.Errorf("重跑不能重複建：amy 加 4 個種子帳號，得到 %d 個", count)
	}
	as(t, f, "boss", "boss1234")
	as(t, f, "admin", "admin1234")
}
