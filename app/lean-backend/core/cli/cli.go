// Package cli 是程式的子指令，像 Django 的 manage.py：
// serve、migrate、makemigrations、seed、reset、check，加上每個 app 自己的指令。
package cli

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"entgo.io/ent/dialect/sql/schema"
	"github.com/spf13/cobra"

	"lean-backend/core/app"
	"lean-backend/core/check"
	"lean-backend/core/dbx"
	"lean-backend/core/migration"
	"lean-backend/core/web"
)

// Project 是 main.go 交給框架的全部東西。
type Project struct {
	Name           string
	Debug          bool   // 本機開發：開 API 文件、能跑 reset
	E2E            bool   // 這是 E2E 專用的那一套：能跑 e2e-reset
	Addr           string // serve 聽的位址
	DB             *dbx.DB
	DevDatabaseURL string   // makemigrations 比對用的空資料庫，每次會被清空
	CORSOrigins    []string // 正式環境允許的前端網址
	ClientIPHeader string   // 前面的代理放訪客 IP 的標頭；空的就用連線的來源
	Apps           []app.App
	Tables         []*schema.Table // ent 產生的 db/gen/migrate.Tables
	Migrations     fs.FS           // 編進執行檔的 migration 檔，migrate 套用這份
	// ProdEnvFiles 是正式環境的設定寫在哪些檔（範例檔、compose），路徑相對於專案的根。
	// check 會確認正式環境一定要設的每個設定都出現在裡面。
	ProdEnvFiles []string
}

// 這些指令要在專案的根（main.go 那一層）跑，路徑都相對於它。
const (
	migrationsDir = "db/migrations"
	modelDir      = "db/model"
	genDir        = "db/gen"
)

// Execute 跑使用者打的子指令；出錯時印出來、結束碼 1。
func Execute(p Project) {
	root := &cobra.Command{Use: p.Name, SilenceUsage: true}
	root.AddCommand(serveCmd(p), migrateCmd(p), makemigrationsCmd(p), seedCmd(p), resetCmd(p), e2eResetCmd(p), checkCmd(p))
	for _, a := range p.Apps {
		root.AddCommand(a.Commands...)
	}
	if err := root.Execute(); err != nil {
		os.Exit(1)
	}
}

func serveCmd(p Project) *cobra.Command {
	return &cobra.Command{
		Use:   "serve",
		Short: "起 HTTP 伺服器",
		// serve 的訊息全部走 slog，正式環境的 log 才每一行都是 JSON。出錯也由 slog 記，cobra 不另外印一行純文字。
		SilenceErrors: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if err := serve(cmd.Context(), p); err != nil {
				slog.Error("伺服器停了", "error", err)
				return err
			}
			return nil
		},
	}
}

// serve 起伺服器，收到停止訊號後等手上的請求做完才回傳。
func serve(parent context.Context, p Project) error {
	server := newServer(p)
	ctx, stop := signal.NotifyContext(parent, os.Interrupt, syscall.SIGTERM)
	defer stop()
	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	slog.Info("開始聽", "addr", p.Addr)
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	stop() // 不再接停止訊號：等請求做完的這段時間，再來一次訊號就直接結束
	slog.Info("收到停止訊號，等手上的請求做完", "max_wait", shutdownTimeout.String())
	// Shutdown 回來才算做完：ListenAndServe 在 Shutdown 一開始就回傳了，不能拿它當結束。
	shutdown, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := server.Shutdown(shutdown); err != nil {
		return fmt.Errorf("等了 %v 還有請求沒做完，直接結束：%w", shutdownTimeout, err)
	}
	slog.Info("手上的請求都做完了，結束")
	return nil
}

// shutdownTimeout 是收到停止訊號後，最多等手上的請求多久。
// 要比 web.RequestTimeout 長：剛進來的請求跑到上限也等得到它做完。
const shutdownTimeout = web.RequestTimeout + 5*time.Second

// 伺服器的逾時：對方太慢就斷線，慢的連線才不會一直佔著。
const (
	readHeaderTimeout = 10 * time.Second  // 等請求的標頭送完
	readTimeout       = 30 * time.Second  // 等整個請求送完
	writeTimeout      = 60 * time.Second  // 從讀完請求到回應寫完；要比 web.RequestTimeout 長，逾時的回應才寫得出去
	idleTimeout       = 120 * time.Second // keep-alive 的連線閒著多久就關掉
)

// newServer 組出 serve 用的伺服器。
func newServer(p Project) *http.Server {
	options := web.Options{
		Title: p.Name, Debug: p.Debug, CORSOrigins: p.CORSOrigins, ClientIPHeader: p.ClientIPHeader, Apps: p.Apps,
	}
	if p.DB != nil {
		options.Ping = p.DB.Pool().PingContext
	}
	return &http.Server{
		Addr:              p.Addr,
		Handler:           web.New(options),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}
}

func migrateCmd(p Project) *cobra.Command {
	return &cobra.Command{
		Use:   "migrate",
		Short: "套用還沒套過的 migration",
		RunE: func(cmd *cobra.Command, _ []string) error {
			return migrate(cmd.Context(), p)
		},
	}
}

func migrate(ctx context.Context, p Project) error {
	applied, err := migration.Apply(ctx, p.DB.Pool(), p.Migrations)
	for _, name := range applied {
		fmt.Println("套用", name)
	}
	if err == nil && len(applied) == 0 {
		fmt.Println("沒有要套用的 migration")
	}
	return err
}

func makemigrationsCmd(p Project) *cobra.Command {
	var empty, hash bool
	cmd := &cobra.Command{
		Use:   "makemigrations [名字]",
		Short: "比對 model 和現有 migration，把差異寫成新的 SQL 檔",
		Long: "比對 model 和現有 migration，把差異寫成新的 SQL 檔。\n" +
			"--empty 產生空的檔讓人手寫 SQL（開擴充功能、搬資料）；手寫完跑 --hash 更新指紋。",
		Args: cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			name := "auto"
			if len(args) == 1 {
				name = args[0]
			}
			switch {
			case hash:
				return migration.Rehash(migrationsDir)
			case empty:
				file, err := migration.MakeEmpty(migrationsDir, name)
				if err == nil {
					fmt.Printf("產生了 %s：寫好 SQL 之後跑 makemigrations --hash\n", file)
				}
				return err
			}
			dev := dbx.Open(p.DevDatabaseURL, 2)
			defer dev.Pool().Close()
			err := migration.Make(cmd.Context(), dev.Pool(), migrationsDir, name, p.Tables)
			if errors.Is(err, migration.ErrNoChanges) {
				fmt.Println("沒有變動")
				return nil
			}
			if err == nil {
				fmt.Printf("寫好了，在 %s/：看過 SQL，重新編譯，再 migrate\n", migrationsDir)
			}
			return err
		},
	}
	cmd.Flags().BoolVar(&empty, "empty", false, "產生空的 migration 檔讓人手寫")
	cmd.Flags().BoolVar(&hash, "hash", false, "手寫或手改 migration 之後，更新 atlas.sum 的指紋")
	return cmd
}

func seedCmd(p Project) *cobra.Command {
	return &cobra.Command{
		Use:   "seed",
		Short: "建假資料（照 main.go 掛 app 的順序；只在本機 DEBUG=1 能跑）",
		RunE: func(cmd *cobra.Command, _ []string) error {
			if !p.Debug {
				return errors.New("seed 只在本機（DEBUG=1）能跑：它建的是假資料，帳號的密碼寫在程式碼裡")
			}
			return seed(cmd.Context(), p)
		},
	}
}

func seed(ctx context.Context, p Project) error {
	for _, a := range p.Apps {
		if a.Seed == nil {
			continue
		}
		if err := a.Seed(ctx); err != nil {
			return fmt.Errorf("%s：%w", a.Name, err)
		}
		fmt.Println("建好", a.Name)
	}
	return nil
}

func resetCmd(p Project) *cobra.Command {
	var confirm string
	cmd := &cobra.Command{
		Use:   "reset",
		Short: "清空資料庫，重新 migrate 和 seed（只在本機 DEBUG=1 能跑）",
		RunE: func(cmd *cobra.Command, _ []string) error {
			if !p.Debug {
				return errors.New("reset 只在本機（DEBUG=1）能跑：它會清空整個資料庫")
			}
			if confirm != p.Name {
				return fmt.Errorf("reset 會清空整個資料庫：確定要清就加 --confirm %s", p.Name)
			}
			if err := migration.Reset(cmd.Context(), p.DB.Pool()); err != nil {
				return err
			}
			fmt.Println("資料庫清空了")
			if err := migrate(cmd.Context(), p); err != nil {
				return err
			}
			return seed(cmd.Context(), p)
		},
	}
	cmd.Flags().StringVar(&confirm, "confirm", "", "打專案的名字，確認要清空")
	return cmd
}

func checkCmd(p Project) *cobra.Command {
	var cover string
	cmd := &cobra.Command{
		Use:   "check",
		Short: "把 core/intent/rule.md 裡標【檢查】的規則全部跑一次",
		Long: "把 core/intent/rule.md 裡標【檢查】的規則全部跑一次，包含 golangci-lint（規則在 .golangci.yml）和 govulncheck（查用到的套件有沒有已知漏洞）。\n" +
			"--cover 給 go test -coverprofile 產生的檔，會多檢查每個寫 SQL 的函式都被測試跑到。",
		RunE: func(cmd *cobra.Command, _ []string) error {
			problems, err := check.Source(".")
			if err != nil {
				return err
			}
			problems = append(problems, check.Tables(p.Tables)...)
			more, err := check.Migrations(migrationsDir)
			if err != nil {
				return err
			}
			problems = append(problems, more...)
			more, err = check.Env(".", p.ProdEnvFiles)
			if err != nil {
				return err
			}
			problems = append(problems, more...)

			dev := dbx.Open(p.DevDatabaseURL, 2)
			defer dev.Pool().Close()
			pending, err := migration.Pending(cmd.Context(), dev.Pool(), migrationsDir, p.Tables)
			if err != nil {
				return fmt.Errorf("比對 model 和 migration 失敗（docker compose up -d 了嗎？）：%w", err)
			}
			if pending {
				problems = append(problems, check.Problem{File: modelDir, Msg: "model 改了但還沒產生 migration：跑 makemigrations"})
			}

			stale, err := genStale()
			if err != nil {
				return err
			}
			if stale {
				problems = append(problems, check.Problem{File: genDir, Msg: "db/gen/ 跟 model 對不上（已經幫你重新產生了）：把 db/gen/ 的變動一起 commit，不要手改 gen/"})
			}

			for _, tool := range []func() ([]check.Problem, error){lint, vulns} {
				more, err = tool()
				if err != nil {
					return err
				}
				problems = append(problems, more...)
			}

			if cover != "" {
				more, err := check.Coverage(".", cover)
				if err != nil {
					return err
				}
				problems = append(problems, more...)
			}

			for _, problem := range problems {
				fmt.Println(problem)
			}
			if len(problems) > 0 {
				return fmt.Errorf("有 %d 個地方沒過", len(problems))
			}
			fmt.Println("檢查都過了")
			return nil
		},
	}
	cmd.Flags().StringVar(&cover, "cover", "", "go test -coverprofile 產生的檔")
	return cmd
}

// lint 跑 golangci-lint（規則在 .golangci.yml），它找到的問題算成一個沒過的地方。
func lint() ([]check.Problem, error) {
	path, err := exec.LookPath("golangci-lint")
	if err != nil {
		return nil, errors.New("找不到 golangci-lint：先裝起來（brew install golangci-lint），再跑一次 check")
	}
	out, err := exec.Command(path, "run", "./...").CombinedOutput()
	var exit *exec.ExitError
	if errors.As(err, &exit) && exit.ExitCode() == 1 { // 結束碼 1 是「跑完了，有找到問題」
		hint := "照下面每一條的訊息改"
		if bytes.Contains(out, []byte("(gochecknoglobals)")) {
			hint += "。is a global variable：apps/ 不准有套件層級的變數——不會變的值改成 const，對照表改成用 switch 的函式，要放記憶體的（計數、快取）用現成的套件，鎖它自己會處理；重啟後還要在的存資料庫"
		}
		return []check.Problem{{File: "golangci-lint", Msg: hint + "\n" + strings.TrimSpace(string(out))}}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("golangci-lint 跑不起來：%w\n%s", err, out)
	}
	return nil, nil
}

// vulns 跑 govulncheck：用到的套件和 Go 本身有已知漏洞、而且程式真的呼叫得到，算成一個沒過的地方。
// 漏洞清單是連到 vuln.go.dev 查的，沒有網路會跑不起來。
func vulns() ([]check.Problem, error) {
	path, err := exec.LookPath("govulncheck")
	if err != nil {
		return nil, errors.New("找不到 govulncheck：先裝起來（brew install govulncheck），再跑一次 check")
	}
	out, err := exec.Command(path, "./...").CombinedOutput()
	var exit *exec.ExitError
	if errors.As(err, &exit) && exit.ExitCode() == 3 { // 結束碼 3 是「跑完了，有找到漏洞」
		return []check.Problem{{File: "govulncheck", Msg: "把下面每個漏洞寫的套件升到 Fixed in 的版本（go get 套件@版本；Go 本身的就升 Go）\n" + strings.TrimSpace(string(out))}}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("govulncheck 跑不起來：%w\n%s", err, out)
	}
	return nil, nil
}

// genStale 重新產生 db/gen/，回答內容有沒有變。
func genStale() (bool, error) {
	before, err := hashDir(genDir)
	if err != nil {
		return false, err
	}
	generate := exec.Command("go", "generate", "./"+modelDir+"/...")
	generate.Stderr = os.Stderr
	if err := generate.Run(); err != nil {
		return false, fmt.Errorf("go generate 失敗：%w", err)
	}
	after, err := hashDir(genDir)
	return before != after, err
}

func hashDir(dir string) (string, error) {
	h := sha256.New()
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		body, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		fmt.Fprintf(h, "%s %d\n", path, len(body))
		h.Write(body)
		return nil
	})
	return hex.EncodeToString(h.Sum(nil)), err
}

// DataCommand 產生一支會改資料的指令（修資料、回填、匯入）。
// fn 在一個交易裡跑；預設跑完 rollback，只印出會改什麼，加 --apply 才真的寫進去。
func DataCommand(db *dbx.DB, use, short string, fn func(ctx context.Context, tx *sql.Tx, out io.Writer) error) *cobra.Command {
	var apply bool
	errDryRun := errors.New("只看不寫")
	cmd := &cobra.Command{
		Use:   use,
		Short: short + "（預設只看不寫，加 --apply 才寫）",
		RunE: func(cmd *cobra.Command, _ []string) error {
			out := cmd.OutOrStdout()
			err := db.WithTx(cmd.Context(), func(tx *sql.Tx) error {
				if err := fn(cmd.Context(), tx, out); err != nil {
					return err
				}
				if !apply {
					return errDryRun
				}
				return nil
			})
			if errors.Is(err, errDryRun) {
				fmt.Fprintln(out, "沒有寫入：以上是會改的內容，確定要改就加 --apply")
				return nil
			}
			if err == nil {
				fmt.Fprintln(out, "寫進去了")
			}
			return err
		},
	}
	cmd.Flags().BoolVar(&apply, "apply", false, "真的寫進資料庫")
	return cmd
}
