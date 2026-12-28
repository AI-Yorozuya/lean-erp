package company

import (
	"bytes"
	"context"
	"encoding/base64"
	"image"
	"image/color"
	"image/gif"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

const path = "/api/v1/company-profile"

var ctx = context.Background()

func setup(t *testing.T) (*Service, *testkit.Client, func(role staff.Role)) {
	t.Helper()
	db := testkit.DB(t, migrations.FS)
	client := store.Client(db)
	people := &staff.Service{DB: db, Ent: client}
	tokens, err := auth.New("test-secret-at-least-32-bytes-long!!", false, db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	svc := &Service{Ent: client}
	api := testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{
		App(svc, staff.Require(people, tokens, staff.Boss)),
	}}))
	return svc, api, func(role staff.Role) {
		who, err := people.Create(ctx, staff.CreateParams{Username: string(role), Password: "pass-1234", DisplayName: string(role), Role: role})
		if err != nil {
			t.Fatal(err)
		}
		cookie, err := tokens.CookieFor(staff.Kind, who.ID)
		if err != nil {
			t.Fatal(err)
		}
		api.SetCookie(cookie)
	}
}

func picture(t *testing.T, format string) []byte {
	t.Helper()
	var out bytes.Buffer
	img := image.NewPaletted(image.Rect(0, 0, 2, 2), color.Palette{color.Black})
	encode := map[string]func() error{
		"png":  func() error { return png.Encode(&out, img) },
		"jpeg": func() error { return jpeg.Encode(&out, img, nil) },
		"gif":  func() error { return gif.Encode(&out, img, nil) },
	}[format]
	if err := encode(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func dataURL(claimed string, content []byte) string {
	return "data:" + claimed + ";base64," + base64.StdEncoding.EncodeToString(content)
}

func TestOnlyBossSetsProfile(t *testing.T) {
	_, api, loginAs := setup(t)
	if status, _ := api.Do("GET", path, nil, nil); status != 401 {
		t.Errorf("沒登入不能看：%d", status)
	}
	loginAs(staff.Sales)
	if status, _ := api.Do("GET", path, nil, nil); status != 403 {
		t.Errorf("業務不能看設定頁：%d", status)
	}
	if status, _ := api.Do("PUT", path, ProfileBody{Name: "甲公司"}, nil); status != 403 {
		t.Errorf("業務不能改：%d", status)
	}

	loginAs(staff.Boss)
	var empty ProfileOut
	if status, raw := api.Do("GET", path, nil, &empty); status != 200 || empty != (ProfileOut{CaiMM2: CaiDefault}) {
		t.Errorf("還沒填過要回空的：%d %s", status, raw)
	}
	body := ProfileBody{
		Name: " 甲公司 ", TaxID: "12345678", Phone: "02-1111", Address: "甲路 1 號", Terms: "第一行\n第二行\n", CaiMM2: 91809,
		Stamp: dataURL("image/png", picture(t, "png")),
	}
	want := ProfileOut{Name: "甲公司", TaxID: "12345678", Phone: "02-1111", Address: "甲路 1 號", Terms: "第一行\n第二行", CaiMM2: 91809, Stamp: body.Stamp}
	var saved, found ProfileOut
	if status, raw := api.Do("PUT", path, body, &saved); status != 200 || saved != want {
		t.Errorf("存進去的要跟填的一樣、頭尾空白去掉、換行留著：%d %s", status, raw)
	}
	if api.Do("GET", path, nil, &found); found != want {
		t.Errorf("再讀要是剛存的：%+v", found)
	}
}

func TestEverySaveKeepsTheOldOne(t *testing.T) {
	svc, _, _ := setup(t)
	stamp := dataURL("image/png", picture(t, "png"))
	for _, p := range []SaveParams{{Name: "舊名", CaiMM2: CaiDefault, Stamp: stamp}, {Name: "新名", CaiMM2: CaiDefault}} {
		if _, err := svc.Save(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	latest, err := svc.Get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if latest.Name != "新名" || latest.Stamp != "" {
		t.Errorf("讀到的要是最後存的那一筆，章拿掉了就沒有：%+v", latest)
	}
	first := svc.Ent.CompanyProfile.Query().Order().FirstX(ctx)
	if n := svc.Ent.CompanyProfile.Query().CountX(ctx); n != 2 || ToProfileOut(first).Stamp != stamp {
		t.Errorf("舊的那一筆和它的章要留著：共 %d 筆，第一筆 %+v", n, first)
	}
}

func TestProfileFieldsAreChecked(t *testing.T) {
	_, api, loginAs := setup(t)
	loginAs(staff.Boss)
	tooLarge := append(picture(t, "png"), make([]byte, stampMaxBytes)...)
	for name, c := range map[string]struct {
		body ProfileBody
		code string
	}{
		"名稱空白":       {ProfileBody{Name: "  ", CaiMM2: CaiDefault}, "NAME_REQUIRED"},
		"統編七碼":       {ProfileBody{Name: "甲", CaiMM2: CaiDefault, TaxID: "1234567"}, "TAX_ID_INVALID"},
		"統編有字母":      {ProfileBody{Name: "甲", CaiMM2: CaiDefault, TaxID: "1234567A"}, "TAX_ID_INVALID"},
		"章不是圖":       {ProfileBody{Name: "甲", CaiMM2: CaiDefault, Stamp: dataURL("image/png", []byte("<svg/>"))}, "STAMP_INVALID"},
		"章是 GIF":     {ProfileBody{Name: "甲", CaiMM2: CaiDefault, Stamp: dataURL("image/png", picture(t, "gif"))}, "STAMP_INVALID"},
		"章不是 base64": {ProfileBody{Name: "甲", CaiMM2: CaiDefault, Stamp: "data:image/png;base64,***"}, "STAMP_INVALID"},
		"章沒有內容":      {ProfileBody{Name: "甲", CaiMM2: CaiDefault, Stamp: "stamp"}, "STAMP_INVALID"},
		"章太大":        {ProfileBody{Name: "甲", CaiMM2: CaiDefault, Stamp: dataURL("image/png", tooLarge)}, "STAMP_TOO_LARGE"},
		"名稱超過上限":     {ProfileBody{Name: strings.Repeat("長", 101), CaiMM2: CaiDefault}, "INVALID_INPUT"},
		"一才多大亂填":     {ProfileBody{Name: "甲", CaiMM2: 1}, "INVALID_INPUT"},
	} {
		var failure struct{ Code string }
		if status, _ := api.Do("PUT", path, c.body, &failure); status != 400 || failure.Code != c.code {
			t.Errorf("%s要回 %s：%d %s", name, c.code, status, failure.Code)
		}
	}
}

func TestLimitsCountCharactersAndRealFormatWins(t *testing.T) {
	svc, _, _ := setup(t)
	saved, err := svc.Save(ctx, SaveParams{
		Name: strings.Repeat("長", 100), Address: strings.Repeat("路", 200), Terms: strings.Repeat("說", 500), CaiMM2: CaiDefault,
		Stamp: dataURL("image/png", picture(t, "jpeg")),
	})
	if err != nil {
		t.Fatalf("中文填到上限要存得進去：%v", err)
	}
	if !strings.HasPrefix(saved.Stamp, "data:image/jpeg;base64,") {
		t.Errorf("格式照圖檔的內容，不照送來時寫的：%.40s", saved.Stamp)
	}
}

func TestSeedRunsOnce(t *testing.T) {
	svc, _, _ := setup(t)
	for range 2 {
		if err := svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if n := svc.Ent.CompanyProfile.Query().CountX(ctx); n != 1 {
		t.Errorf("假公司只建一次：%d 筆", n)
	}
}
