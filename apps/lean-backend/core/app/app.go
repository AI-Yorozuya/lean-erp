// Package app 是一個 app 能掛進框架的東西，和設定怎麼讀。
package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/joho/godotenv"
	"github.com/spf13/cobra"
)

// App 是一個 app 交給框架的東西。用不到的欄位留空。
// 每個 app 在 main.go 明寫一行掛上去，框架不會自己去找。
type App struct {
	Name     string
	Routes   func(api huma.API)              // 登記這個 app 的端點
	Commands []*cobra.Command                // 這個 app 自己的子指令
	Seed     func(ctx context.Context) error // seed 指令照 main.go 的順序呼叫
	// ExternalPosts 是別的網站會 POST 過來的路徑（例如金流的付款通知、付完款把客人送回來），寫成 "POST /api/v1/..."。
	// 跨站檢查不擋這幾條，所以這些端點不能靠登入的 cookie 認人：要自己驗送來的資料（例如金流的雜湊），或只轉址不改資料。
	ExternalPosts []string
}

// Env 讀環境變數。DEBUG=1 是本機開發：沒設的用本機的預設值。
// DEBUG 沒開時，沒設的必要設定會被記下來，Check 一次全部列出、拒絕啟動。
type Env struct {
	Debug   bool
	missing []string
}

// LoadEnv 開始讀設定。目前的資料夾有 .env 就先把它讀進環境變數：本機要改預設值或放秘密時寫在那裡。
// 已經設好的環境變數不會被 .env 蓋掉。image 裡沒有 .env（列在 dockerignore），正式環境的值由 compose 給。
func LoadEnv() *Env {
	e := &Env{}
	if err := godotenv.Load(); err != nil && !errors.Is(err, fs.ErrNotExist) {
		e.missing = append(e.missing, fmt.Sprintf(".env：讀不了，照「名字=值」一行一個的格式改好（%v）", err))
	}
	e.Debug = os.Getenv("DEBUG") == "1"
	return e
}

// Required 是正式環境一定要設的值，設成 devDefault 也不收；本機沒設時用 devDefault。hint 寫這個值要填什麼。
func (e *Env) Required(key, devDefault, hint string) string {
	v := os.Getenv(key)
	if e.Debug {
		if v == "" {
			return devDefault
		}
		return v
	}
	if v != "" && v == devDefault {
		e.missing = append(e.missing, fmt.Sprintf("%s：還是本機開發的預設值，誰都看得到，不能拿來上線。%s", key, hint))
		return ""
	}
	if v != "" {
		return v
	}
	e.missing = append(e.missing, fmt.Sprintf("%s：%s", key, hint))
	return ""
}

// Optional 是沒設也能跑的值。
func (e *Env) Optional(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// Int 是沒設也能跑的整數；設了但不是數字就記成缺設定。
func (e *Env) Int(key string, fallback int) int {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		e.missing = append(e.missing, fmt.Sprintf("%s：要是整數，現在是 %q", key, raw))
		return fallback
	}
	return n
}

// Bool 是沒設也能跑的開關：1 是開、0 是關；寫成別的就記成缺設定，不猜。
func (e *Env) Bool(key string, fallback bool) bool {
	switch raw := os.Getenv(key); raw {
	case "":
		return fallback
	case "1":
		return true
	case "0":
		return false
	default:
		e.missing = append(e.missing, fmt.Sprintf("%s：只收 1（開）或 0（關），現在是 %q", key, raw))
		return fallback
	}
}

// List 是逗號分隔的清單。
func (e *Env) List(key string) []string {
	var out []string
	for _, v := range strings.Split(os.Getenv(key), ",") {
		if v = strings.TrimSpace(v); v != "" {
			out = append(out, v)
		}
	}
	return out
}

// Check 在缺必要設定時記一筆 ERROR 的 log，列出每一個缺的，然後結束程式。
// main.go 在 logx.Setup 之後、讀完設定時呼叫一次：logger 已經建好，所以走 slog，正式環境才是 JSON。
func (e *Env) Check() {
	if !e.report() {
		return
	}
	os.Exit(1)
}

// report 有缺的設定就記下來、回 true。
func (e *Env) report() bool {
	if len(e.missing) == 0 {
		return false
	}
	slog.Error("缺必要的設定，不啟動：設好這些環境變數再跑（本機開發設 DEBUG=1 就會用預設值）",
		"missing", strings.Join(e.missing, " | "))
	return true
}
