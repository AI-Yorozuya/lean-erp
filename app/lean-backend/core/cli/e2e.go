package cli

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/spf13/cobra"
)

// e2eResetCmd 把 E2E 那一套的資料清空、重灌種子資料：每一支 E2E 都從同一份資料開始。
// 伺服器跑著也能清：只清資料、不動表，它手上的連線照樣能用。
func e2eResetCmd(p Project) *cobra.Command {
	return &cobra.Command{
		Use:   "e2e-reset",
		Short: "清空 E2E 那一套的資料、重灌種子資料（只在 DEBUG=1、LEAN_E2E=1、資料庫名 _e2e 結尾能跑）",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			var name string
			if err := p.DB.Pool().QueryRowContext(cmd.Context(), "SELECT current_database()").Scan(&name); err != nil {
				return err
			}
			if err := allowE2EReset(p, name); err != nil {
				return err
			}
			if err := truncateAll(cmd.Context(), p.DB.Pool()); err != nil {
				return err
			}
			return seed(cmd.Context(), p)
		},
	}
}

// allowE2EReset 是清資料之前的三道門：少一道都不清。name 是真的連到的資料庫。
func allowE2EReset(p Project, name string) error {
	if !p.Debug {
		return errors.New("e2e-reset 只在本機（DEBUG=1）能跑：它會清空整個資料庫的資料")
	}
	if !p.E2E {
		return errors.New("e2e-reset 只在 E2E 那一套跑（infra/docker/docker-compose.e2e.yml 設了 LEAN_E2E=1）：這一套是本機開發用的，資料不清。跑 E2E：cd e2e && npm run e2e")
	}
	if !strings.HasSuffix(name, "_e2e") {
		return fmt.Errorf("e2e-reset 只清名字 _e2e 結尾的資料庫，現在連的是 %s：不清", name)
	}
	return nil
}

// truncateAll 清空每張表的資料、id 從 1 重新開始；套過哪些 migration 的紀錄留著。
func truncateAll(ctx context.Context, db *sql.DB) error {
	rows, err := db.QueryContext(ctx, "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'goose_db_version'")
	if err != nil {
		return err
	}
	defer rows.Close()
	var tables []string
	for rows.Next() {
		var table string
		if err := rows.Scan(&table); err != nil {
			return err
		}
		tables = append(tables, pgx.Identifier{"public", table}.Sanitize())
	}
	if err := rows.Err(); err != nil || len(tables) == 0 {
		return err
	}
	_, err = db.ExecContext(ctx, "TRUNCATE "+strings.Join(tables, ", ")+" RESTART IDENTITY CASCADE")
	return err
}
