package main

import (
	"log/slog"
	"os"
	"strings"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/delivery"
	"lean-backend/apps/item"
	"lean-backend/apps/outbox"
	"lean-backend/apps/production"
	"lean-backend/apps/quote"
	"lean-backend/apps/receivable"
	"lean-backend/apps/salesorder"
	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/cli"
	"lean-backend/core/dbx"
	"lean-backend/core/logx"
	"lean-backend/db/gen/migrate"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

func main() {
	env := app.LoadEnv()
	logx.Setup(env.Debug)
	databaseURL := env.Required("DATABASE_URL", "postgres://postgres:postgres@localhost:5434/lean_erp?sslmode=disable", "Postgres 的連線網址")
	devDatabaseURL := env.Optional("DEV_DATABASE_URL", "postgres://postgres:postgres@localhost:5434/lean_erp_dev?sslmode=disable")
	addr := env.Optional("ADDR", ":8000")
	maxConns := env.Int("DB_MAX_CONNS", 10)
	jwtSecret := env.Required("JWT_SECRET", "dev-only-secret-do-not-use-in-production", "簽登入 token 的金鑰，至少 32 個字；用 openssl rand -base64 48 產生")
	outboxOnly := env.Bool("OUTBOX_ONLY", env.Debug)
	e2e := env.Bool("LEAN_E2E", false)
	siteAddress := env.Optional("SITE_ADDRESS", "")
	env.Check()

	db := dbx.Open(databaseURL, maxConns)
	client := store.Client(db)
	tokens, err := auth.New(jwtSecret, onHTTPS(siteAddress), db, store.RefreshTokens{})
	if err != nil {
		slog.Error("不啟動", "error", err)
		os.Exit(1)
	}

	people := &staff.Service{DB: db, Ent: client}
	boss := staff.Require(people, tokens, staff.Boss)
	sales := staff.Require(people, tokens, staff.Boss, staff.Sales)
	floor := staff.Require(people, tokens, staff.Boss, staff.Sales, staff.Worker)
	books := staff.Require(people, tokens, staff.Boss, staff.Accountant)
	money := staff.Require(people, tokens, staff.Boss, staff.Accountant, staff.Sales)
	cli.Execute(cli.Project{
		Name:           "lean-backend",
		Debug:          env.Debug,
		E2E:            e2e,
		Addr:           addr,
		DB:             db,
		DevDatabaseURL: devDatabaseURL,
		CORSOrigins:    env.List("CORS_ALLOWED_ORIGINS"),
		ClientIPHeader: env.Optional("CLIENT_IP_HEADER", ""),
		Tables:         migrate.Tables,
		Migrations:     migrations.FS,
		ProdEnvFiles:   []string{"../../infra/.env.prod.example", "../../infra/docker/docker-compose.prod.yml"},
		Apps: []app.App{
			staff.App(people, tokens),
			company.App(&company.Service{Ent: client}, boss),
			customer.App(&customer.Service{DB: db, Ent: client}, sales),
			item.App(&item.Service{Ent: client}, sales),
			quote.App(&quote.Service{DB: db, Ent: client}, sales),
			salesorder.App(&salesorder.Service{DB: db, Ent: client}, sales),
			production.App(&production.Service{DB: db, Ent: client}, production.Logins{Boss: boss, Sales: sales, Floor: floor}),
			delivery.App(&delivery.Service{DB: db, Ent: client}, sales),
			receivable.App(&receivable.Service{DB: db, Ent: client}, receivable.Logins{Viewers: money, Books: books, Boss: boss}),
			outbox.App(&outbox.Service{Ent: client, RecordOnly: outboxOnly}, boss),
		},
	})
}

func onHTTPS(siteAddress string) bool {
	return siteAddress != "" && !strings.HasPrefix(siteAddress, ":")
}
