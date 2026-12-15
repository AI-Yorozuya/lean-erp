package outbox

import (
	"context"
	"errors"
	"strings"
	"testing"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/dbx"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

var ctx = context.Background()

func service(t *testing.T, recordOnly bool) (*Service, *dbx.DB) {
	t.Helper()
	db := testkit.DB(t, migrations.FS)
	return &Service{Ent: store.Client(db), RecordOnly: recordOnly}, db
}

func TestRecordOnlyDoesNotDeliver(t *testing.T) {
	svc, _ := service(t, true)
	delivered := false
	err := svc.Send(ctx, SendParams{System: "mail", To: "a@example.com", Subject: "標題", Body: "你的訂單寄出了", Deliver: func(context.Context) error {
		delivered = true
		return nil
	}})
	if err != nil || delivered {
		t.Fatalf("本機和測試環境只記下來，不能真的送：delivered %v，%v", delivered, err)
	}
	row := svc.Ent.OutboxMessage.Query().OnlyX(ctx)
	if row.Sent || row.Body != "你的訂單寄出了" || row.To != "a@example.com" || row.System != "mail" || row.Subject != "標題" {
		t.Errorf("要記下送什麼、送給誰，而且標成沒有真的送：%+v", row)
	}
}

func TestRealSendDeliversAndMarksSent(t *testing.T) {
	svc, _ := service(t, false)
	times := 0
	err := svc.Send(ctx, SendParams{System: "mail", To: "a@example.com", Body: "內容", Deliver: func(context.Context) error {
		times++
		if svc.Ent.OutboxMessage.Query().CountX(ctx) != 1 {
			t.Error("要先記下來再送：送到一半當掉才查得到")
		}
		return nil
	}})
	if row := svc.Ent.OutboxMessage.Query().OnlyX(ctx); err != nil || times != 1 || !row.Sent || row.Error != "" {
		t.Errorf("要真的送一次、標成送出去了：%d 次，%+v，%v", times, row, err)
	}
}

func TestFailedSendIsRecordedAndReturned(t *testing.T) {
	svc, _ := service(t, false)
	down := errors.New("寄信服務不通" + strings.Repeat("長", 2000))
	limited, cancel := context.WithCancel(ctx)
	err := svc.Send(limited, SendParams{System: "mail", To: "a@example.com", Body: "內容", Deliver: func(context.Context) error {
		cancel()
		return down
	}})
	if !errors.Is(err, down) {
		t.Errorf("沒送成要把錯誤回給呼叫的人：%v", err)
	}
	row := svc.Ent.OutboxMessage.Query().OnlyX(ctx)
	if row.Sent || !strings.HasPrefix(row.Error, "寄信服務不通") || len([]rune(row.Error)) != errorMax {
		t.Errorf("沒送成的原因要記下來（最多 %d 個字），請求被取消了也要記：sent %v，%d 個字", errorMax, row.Sent, len([]rune(row.Error)))
	}
}

func TestOnlyBossReadsOutbox(t *testing.T) {
	svc, db := service(t, true)
	people := &staff.Service{DB: db, Ent: svc.Ent}
	if err := people.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	tokens, err := auth.New("test-secret-at-least-32-bytes-long!!", false, db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	serve := func(svc *Service) func(username string) *testkit.Client {
		handler := web.New(web.Options{Title: "test", Apps: []app.App{staff.App(people, tokens), App(svc, staff.Require(people, tokens, staff.Boss))}})
		return func(username string) *testkit.Client {
			client := testkit.NewClient(t, handler)
			if username != "" {
				client.Do("POST", "/api/v1/staff/auth/login", map[string]string{"username": username, "password": username + "1234"}, nil)
			}
			return client
		}
	}
	for _, p := range []SendParams{{System: "mail", To: "a@example.com", Body: "一"}, {System: "sms", To: "0900000000", Body: "二"}} {
		if err := svc.Send(ctx, p); err != nil {
			t.Fatal(err)
		}
	}

	as := serve(svc)
	for username, want := range map[string]int{"": 401, "xiaomei": 403, "boss": 200, "admin": 200} {
		if status, _ := as(username).Do("GET", "/api/v1/outbox", nil, nil); status != want {
			t.Errorf("%q 讀寄件匣要回 %d：%d", username, want, status)
		}
	}
	for query, want := range map[string]string{"": "二一", "?to=a@example.com": "一", "?system=sms": "二", "?to=nobody": ""} {
		var rows []MessageOut
		as("boss").Do("GET", "/api/v1/outbox"+query, nil, &rows)
		got := ""
		for _, row := range rows {
			got += row.Body
		}
		if got != want || rows == nil {
			t.Errorf("GET /outbox%s 要列出 %q（新的在前面，沒有就回空陣列）：%q", query, want, got)
		}
	}

	real := serve(&Service{Ent: svc.Ent, RecordOnly: false})
	if status, _ := real("boss").Do("GET", "/api/v1/outbox", nil, nil); status != 404 {
		t.Errorf("正式環境沒有這支端點：%d", status)
	}
}
