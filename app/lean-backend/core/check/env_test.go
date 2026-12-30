package check

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const envProject = `package main
func main() {
	env := app.LoadEnv()
	env.Required("DATABASE_URL", "dev", "資料庫")
	env.Required("JWT_SECRET", "dev", "金鑰")
	env.Optional("ADDR", ":8080")
	env.Int("DB_MAX_CONNS", 10)
	env.List("CORS_ALLOWED_ORIGINS")
	os.Getenv("DEBUG")
	field.Int("price")
}`

func envFixture(t *testing.T, files map[string]string) string {
	t.Helper()
	root := t.TempDir()
	files["main.go"] = envProject
	// 這兩個不能算：測試檔和 ent 產生的程式。
	files["main_test.go"] = "package main\nfunc f() { os.Getenv(\"ONLY_IN_TEST\") }"
	files["db/gen/x.go"] = "package gen\nfunc f() { os.Getenv(\"ONLY_IN_GEN\") }"
	for name, body := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

const envExampleOK = "# 說明\nDEBUG=1\nDATABASE_URL=postgres://x\n  # JWT_SECRET=\n# ADDR=:8080\n# DB_MAX_CONNS=10\n#CORS_ALLOWED_ORIGINS=\n"

func TestEnvPassesWhenEverythingIsListed(t *testing.T) {
	root := envFixture(t, map[string]string{
		".env.example":     envExampleOK,
		"prod.env.example": "JWT_SECRET=\n",
		"compose.yml":      "    environment:\n      DATABASE_URL: postgres://x\n",
	})
	problems, err := Env(root, []string{"prod.env.example", "compose.yml"})
	if err != nil || len(problems) != 0 {
		t.Errorf("都寫了就要過：%v %v", problems, err)
	}
}

func TestEnvCatchesPlantedMistakes(t *testing.T) {
	root := envFixture(t, map[string]string{
		".env.example":     strings.Replace(envExampleOK, "# ADDR=:8080\n", "OLD_SETTING=1\n", 1),
		"prod.env.example": "DATABASE_URL=\n",
	})
	problems, err := Env(root, []string{"prod.env.example"})
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, p := range problems {
		got = append(got, p.String())
	}
	all := strings.Join(got, "\n")
	for _, want := range []string{
		"程式讀了 ADDR（main.go:6），這裡沒有：加一行",
		"OLD_SETTING 沒有程式在讀：刪掉這一行",
		"JWT_SECRET 是正式環境一定要設的（main.go:5），這裡沒有：加一行",
	} {
		if !strings.Contains(all, want) {
			t.Errorf("要抓到「%s」：\n%s", want, all)
		}
	}
	if len(problems) != 3 {
		t.Errorf("只該有這三個，測試檔、db/gen 裡讀的和 field.Int(\"price\") 不算：\n%s", all)
	}
}

func TestEnvWithoutExampleFileSaysHowToFix(t *testing.T) {
	problems, err := Env(envFixture(t, map[string]string{}), nil)
	if err != nil || len(problems) != 1 || !strings.Contains(problems[0].Msg, "建一個") {
		t.Errorf("沒有 .env.example 要說怎麼補：%v %v", problems, err)
	}
}

func TestEnvPassesTheProject(t *testing.T) {
	problems, err := Env("../..", []string{"../../infra/.env.prod.example", "../../infra/docker/docker-compose.prod.yml"})
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range problems {
		t.Error(p)
	}
}
