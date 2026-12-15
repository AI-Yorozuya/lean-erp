package cli

import (
	"bytes"
	"context"
	"database/sql"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/spf13/cobra"

	"lean-backend/core/app"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
)

type okOutput struct {
	Body struct {
		OK bool `json:"ok"`
	}
}

// run 跑一支子指令，不讓它讀測試程式自己的參數、不印東西。
func run(ctx context.Context, cmd *cobra.Command, args ...string) error {
	cmd.SetArgs(args)
	cmd.SetOut(io.Discard)
	cmd.SetErr(io.Discard)
	return cmd.ExecuteContext(ctx)
}

func TestServeWaitsForRequestsInFlight(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := listener.Addr().String()
	listener.Close()

	started := make(chan struct{})
	var finished atomic.Bool
	slow := func(context.Context, *struct{}) (*okOutput, error) {
		close(started)
		time.Sleep(300 * time.Millisecond)
		finished.Store(true)
		return &okOutput{}, nil
	}
	project := Project{Name: "test", Addr: addr, Apps: []app.App{{Name: "test", Routes: func(api huma.API) {
		// 公開：測試用的端點。
		huma.Get(api, "/slow", slow, web.Public)
	}}}}

	logs := captureLog(t)
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	returned := make(chan error, 1)
	go func() { returned <- run(ctx, serveCmd(project)) }()

	// 每個請求用完就關連線：留著的閒置連線，Shutdown 會多等它 5 秒。
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	base := "http://" + addr + web.Prefix
	for deadline := time.Now().Add(3 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		if resp, err := client.Get(base + "/health/live"); err == nil {
			resp.Body.Close()
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("伺服器沒起來")
		}
	}

	status := make(chan int, 1)
	go func() {
		resp, err := client.Get(base + "/slow")
		if err != nil {
			status <- 0
			return
		}
		resp.Body.Close()
		status <- resp.StatusCode
	}()
	<-started
	stop() // 等於收到停止訊號

	if err := <-returned; err != nil {
		t.Fatalf("serve 要正常結束：%v", err)
	}
	if !finished.Load() {
		t.Error("serve 回傳時手上的請求還沒做完：要等 Shutdown 回來才結束")
	}
	if code := <-status; code != 200 {
		t.Errorf("手上的請求要拿到完整的回應：%d", code)
	}
	for _, msg := range []string{`"msg":"開始聽"`, `"msg":"收到停止訊號，等手上的請求做完"`, `"msg":"手上的請求都做完了，結束"`} {
		if !strings.Contains(logs.String(), msg) {
			t.Errorf("serve 的訊息要走 slog（正式環境才是 JSON），少了 %s：\n%s", msg, logs.String())
		}
	}
}

func TestServeFailureGoesToLog(t *testing.T) {
	taken, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer taken.Close()
	logs := captureLog(t)
	cmd := serveCmd(Project{Name: "test", Addr: taken.Addr().String()})
	if err := run(context.Background(), cmd); err == nil {
		t.Fatal("埠被佔走了，serve 要回錯")
	}
	if !strings.Contains(logs.String(), `"level":"ERROR","msg":"伺服器停了"`) {
		t.Errorf("serve 起不來要記成 ERROR 的 log：\n%s", logs.String())
	}
	if !cmd.SilenceErrors {
		t.Error("serve 的錯已經記進 log，cobra 不能再印一行純文字")
	}
}

// captureLog 讓這支測試的 slog 印成 JSON 寫進 buffer，測完換回來。
func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &buf
}

func TestSeedOnlyInDebug(t *testing.T) {
	seeded := false
	apps := []app.App{{Name: "test", Seed: func(context.Context) error { seeded = true; return nil }}}

	err := run(context.Background(), seedCmd(Project{Apps: apps}))
	if err == nil || !strings.Contains(err.Error(), "DEBUG=1") || seeded {
		t.Errorf("沒開 DEBUG 時 seed 要拒絕、不建資料：err=%v seeded=%v", err, seeded)
	}
	if err := run(context.Background(), seedCmd(Project{Debug: true, Apps: apps})); err != nil || !seeded {
		t.Errorf("開了 DEBUG 要建資料：err=%v seeded=%v", err, seeded)
	}
}

func TestResetRefusesWithoutDebugOrConfirm(t *testing.T) {
	err := run(context.Background(), resetCmd(Project{Name: "shop"}), "--confirm", "shop")
	if err == nil || !strings.Contains(err.Error(), "DEBUG=1") {
		t.Errorf("沒開 DEBUG 時 reset 要拒絕：%v", err)
	}
	err = run(context.Background(), resetCmd(Project{Name: "shop", Debug: true}))
	if err == nil || !strings.Contains(err.Error(), "--confirm shop") {
		t.Errorf("沒打專案名字時 reset 要拒絕，並說怎麼確認：%v", err)
	}
}

func TestDataCommandWritesOnlyWithApply(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	fix := func(ctx context.Context, tx *sql.Tx, out io.Writer) error {
		if _, err := tx.ExecContext(ctx, "CREATE TABLE lean_cli_test (n int)"); err != nil {
			return err
		}
		_, err := io.WriteString(out, "會改 1 筆\n")
		return err
	}
	written := func() bool {
		var name sql.NullString
		rows, err := db.Q().QueryContext(context.Background(), "SELECT to_regclass('lean_cli_test')::text")
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		if rows.Next() {
			if err := rows.Scan(&name); err != nil {
				t.Fatal(err)
			}
		}
		return name.Valid
	}
	execute := func(args ...string) string {
		var out bytes.Buffer
		cmd := DataCommand(db, "test-fix", "測試用", fix)
		cmd.SetArgs(args)
		cmd.SetOut(&out)
		cmd.SetErr(io.Discard)
		if err := cmd.ExecuteContext(context.Background()); err != nil {
			t.Fatalf("%v：%v", args, err)
		}
		return out.String()
	}

	if out := execute(); !strings.Contains(out, "會改 1 筆") || !strings.Contains(out, "--apply") || written() {
		t.Errorf("沒加 --apply 要印出會改什麼、說怎麼真的寫，而且不能寫進去：%q written=%v", out, written())
	}
	if out := execute("--apply"); !strings.Contains(out, "寫進去了") || !written() {
		t.Errorf("加了 --apply 要真的寫進去：%q written=%v", out, written())
	}
}

func TestServerHasEveryTimeout(t *testing.T) {
	server := newServer(Project{Name: "test"})
	for name, timeout := range map[string]time.Duration{
		"ReadHeaderTimeout": server.ReadHeaderTimeout,
		"ReadTimeout":       server.ReadTimeout,
		"WriteTimeout":      server.WriteTimeout,
		"IdleTimeout":       server.IdleTimeout,
	} {
		if timeout <= 0 {
			t.Errorf("%s 沒設：慢的連線會一直佔著", name)
		}
	}
	if server.WriteTimeout <= web.RequestTimeout {
		t.Errorf("WriteTimeout（%v）要比 web.RequestTimeout（%v）長：不然請求逾時的 504 還沒寫出去，連線就被切了",
			server.WriteTimeout, web.RequestTimeout)
	}
}
