package migrations

import (
	"context"
	"strings"
	"testing"

	"lean-backend/core/testkit"
)

func TestMigrationsApplyFromScratch(t *testing.T) {
	testkit.DB(t, FS)
}

func TestItemSimpleKeepsOldData(t *testing.T) {
	ctx := context.Background()
	pool := testkit.DB(t, FS).Pool()
	run := func(sql string) {
		t.Helper()
		for statement := range strings.SplitSeq(sql, ";\n") {
			if strings.TrimSpace(statement) == "" {
				continue
			}
			if _, err := pool.ExecContext(ctx, statement); err != nil {
				t.Fatalf("%v\n%s", err, statement)
			}
		}
	}
	file, err := FS.ReadFile("20261228070744_item_simple.sql")
	if err != nil {
		t.Fatal(err)
	}
	up, down, _ := strings.Cut(string(file), "-- +goose Down\n")
	run(down)
	run(`INSERT INTO items (create_time, update_time, code, name, drawing_no, drawing_rev, material) VALUES (now(), now(), 'P-1', '支架', 'A-001', 'B', 'SUS304'), (now(), now(), 'P-2', '墊片', '', '', '');
INSERT INTO staff (id, create_time, update_time, username, password_hash, display_name, role) VALUES (1, now(), now(), 'a', 'x', '甲', 'BOSS');
INSERT INTO customers (id, create_time, update_time, name) VALUES (1, now(), now(), '乙');
INSERT INTO quotes (id, create_time, update_time, number, quote_date, customer_id, staff_id) VALUES (1, now(), now(), 'Q1', now(), 1, 1);
INSERT INTO quote_items (quote_id, create_time, update_time, name, drawing_no, material, quantity, unit_price_cents, position) VALUES (1, now(), now(), '支架', 'A-001', 'SUS304', 3, 1250, 1);
`)
	run(up)
	var got string
	if err := pool.QueryRowContext(ctx, `SELECT (SELECT string_agg(spec || '/' || pricing || '/' || unit_price_cents, ',' ORDER BY id) FROM items) || ' ' ||
		(SELECT spec || '/' || pricing || '/' || quantity_hundredths FROM quote_items) || ' ' || (SELECT cai_mm2 FROM quotes)`).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if want := "SUS304 A-001 B/COUNT/0,/COUNT/0 SUS304 A-001/COUNT/300 90000"; got != want {
		t.Errorf("圖號、版次要併進規格，數量 3 變 300：%s", got)
	}
}
