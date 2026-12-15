package app

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"os"
	"strings"
	"testing"
)

// captureLog 讓這支測試的 slog 印成 JSON 寫進 buffer，測完換回來。
func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &buf
}

func TestMissingSettingsGoToLog(t *testing.T) {
	t.Setenv("DEBUG", "")
	t.Setenv("LEAN_TEST_URL", "")
	t.Setenv("LEAN_TEST_SECRET", "")
	t.Setenv("LEAN_TEST_CONNS", "ten")
	logs := captureLog(t)

	env := LoadEnv()
	env.Required("LEAN_TEST_URL", "dev", "資料庫的網址")
	env.Required("LEAN_TEST_SECRET", "dev", "簽 token 的金鑰")
	env.Int("LEAN_TEST_CONNS", 10)
	if !env.report() {
		t.Fatal("缺設定時要回報")
	}

	var got map[string]any
	if err := json.Unmarshal(logs.Bytes(), &got); err != nil {
		t.Fatalf("缺設定要走 slog，正式環境才是一行 JSON：%s", logs.String())
	}
	missing, _ := got["missing"].(string)
	if got["level"] != "ERROR" || !strings.Contains(got["msg"].(string), "缺必要的設定") {
		t.Errorf("要記成 ERROR，訊息說缺設定：%s", logs.String())
	}
	for _, want := range []string{"LEAN_TEST_URL：資料庫的網址", "LEAN_TEST_SECRET：簽 token 的金鑰", `LEAN_TEST_CONNS：要是整數，現在是 "ten"`} {
		if !strings.Contains(missing, want) {
			t.Errorf("每個缺的設定和怎麼補都要列出來，少了 %q：%s", want, missing)
		}
	}
}

func TestNothingMissingLogsNothing(t *testing.T) {
	t.Setenv("DEBUG", "")
	t.Setenv("LEAN_TEST_URL", "postgres://example")
	logs := captureLog(t)

	env := LoadEnv()
	env.Required("LEAN_TEST_URL", "dev", "資料庫的網址")
	if env.report() || logs.Len() != 0 {
		t.Errorf("設定都齊了就不回報、不記 log：%s", logs.String())
	}
}

func TestDotEnvFillsWhatIsNotSet(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile(".env", []byte("LEAN_TEST_FROM_FILE=file\nLEAN_TEST_BOTH=file\nDEBUG=1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Unsetenv("LEAN_TEST_FROM_FILE") })
	t.Setenv("LEAN_TEST_BOTH", "real")
	t.Setenv("DEBUG", "")

	env := LoadEnv()
	if got := env.Optional("LEAN_TEST_FROM_FILE", ""); got != "file" {
		t.Errorf("沒設的環境變數要從 .env 補上：%q", got)
	}
	if got := env.Optional("LEAN_TEST_BOTH", ""); got != "real" {
		t.Errorf("已經設好的環境變數不能被 .env 蓋掉：%q", got)
	}
	if env.Debug {
		t.Error("環境變數把 DEBUG 設成空的，.env 的 DEBUG=1 不能蓋過它")
	}
}

func TestNoDotEnvIsFine(t *testing.T) {
	t.Chdir(t.TempDir())
	logs := captureLog(t)
	if LoadEnv().report() || logs.Len() != 0 {
		t.Errorf("沒有 .env 是正常的（正式環境就沒有），不能當成缺設定：%s", logs.String())
	}
}

func TestBrokenDotEnvRefusesToStart(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile(".env", []byte("這一行不是設定\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	logs := captureLog(t)
	if !LoadEnv().report() || !strings.Contains(logs.String(), ".env：讀不了") {
		t.Errorf(".env 格式壞掉要拒絕啟動、說是它壞了：%s", logs.String())
	}
}

func TestDevDefaultIsRefusedInProduction(t *testing.T) {
	t.Setenv("LEAN_TEST_SECRET", "dev")
	logs := captureLog(t)

	t.Setenv("DEBUG", "0")
	env := LoadEnv()
	env.Required("LEAN_TEST_SECRET", "dev", "簽 token 的金鑰")
	if !env.report() || !strings.Contains(logs.String(), "還是本機開發的預設值") {
		t.Errorf("正式環境拿本機的預設值當金鑰要拒絕啟動：%s", logs.String())
	}

	t.Setenv("DEBUG", "1")
	env = LoadEnv()
	if got := env.Required("LEAN_TEST_SECRET", "dev", "簽 token 的金鑰"); got != "dev" || env.report() {
		t.Errorf("本機照樣能用預設值：%q", got)
	}
}

func TestBoolTakesOnlyOneAndZero(t *testing.T) {
	logs := captureLog(t)
	for raw, want := range map[string]bool{"": true, "1": true, "0": false} {
		t.Setenv("LEAN_TEST_SWITCH", raw)
		env := LoadEnv()
		if got := env.Bool("LEAN_TEST_SWITCH", true); got != want || env.report() {
			t.Errorf("%q 要當成 %v：%v", raw, want, got)
		}
	}
	t.Setenv("LEAN_TEST_SWITCH", "True")
	env := LoadEnv()
	env.Bool("LEAN_TEST_SWITCH", false)
	if !env.report() || !strings.Contains(logs.String(), "只收 1（開）或 0（關）") {
		t.Errorf("看不懂的值要拒絕啟動，不能猜：%s", logs.String())
	}
}
