package migrations

import (
	"context"
	"database/sql"
	"strings"
	"testing"

	"lean-backend/core/testkit"
)

func TestMigrationsApplyFromScratch(t *testing.T) {
	testkit.DB(t, FS)
}

func sections(t *testing.T, name string) (up, down string) {
	t.Helper()
	file, err := FS.ReadFile(name)
	if err != nil {
		t.Fatal(err)
	}
	up, down, _ = strings.Cut(string(file), "-- +goose Down\n")
	return up, down
}

func runner(t *testing.T, pool *sql.DB) func(statements string) {
	return func(statements string) {
		t.Helper()
		for statement := range strings.SplitSeq(statements, ";\n") {
			if strings.TrimSpace(statement) == "" {
				continue
			}
			if _, err := pool.ExecContext(context.Background(), statement); err != nil {
				t.Fatalf("%v\n%s", err, statement)
			}
		}
	}
}

func TestCustomerPageKeepsOldContact(t *testing.T) {
	pool := testkit.DB(t, FS).Pool()
	run := runner(t, pool)
	up, down := sections(t, "20261228073749_customer_page.sql")
	run(down)
	run(`INSERT INTO customers (id, create_time, update_time, name, contact) VALUES (1, now(), now(), '甲', '王小姐'), (2, now(), now(), '乙', '');
`)
	run(up)
	var got string
	if err := pool.QueryRowContext(context.Background(), `SELECT string_agg(customer_id || '/' || position || '/' || name, ',') FROM customer_contacts`).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if got != "1/1/王小姐" {
		t.Errorf("原本的聯絡人要變成第一位，沒填的不建：%s", got)
	}
	run(down)
	if err := pool.QueryRowContext(context.Background(), `SELECT string_agg(contact, ',' ORDER BY id) FROM customers`).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if got != "王小姐," {
		t.Errorf("退回去聯絡人還在：%s", got)
	}
}

func TestItemSimpleKeepsOldData(t *testing.T) {
	ctx := context.Background()
	pool := testkit.DB(t, FS).Pool()
	run := runner(t, pool)
	_, customerDown := sections(t, "20261228073749_customer_page.sql")
	run(customerDown)
	up, down := sections(t, "20261228070744_item_simple.sql")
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

func TestQuoteStatusKeepsOldQuotes(t *testing.T) {
	pool := testkit.DB(t, FS).Pool()
	run := runner(t, pool)
	schemaUp, schemaDown := sections(t, "20261229050252_quote_status.sql")
	up, down := sections(t, "20261229050254_quote_status_data.sql")
	run(down)
	run(schemaDown)
	run(`INSERT INTO staff (id, create_time, update_time, username, password_hash, display_name, role) VALUES (1, now(), now(), 'a', 'x', '甲', 'BOSS');
INSERT INTO customers (id, create_time, update_time, name) VALUES (1, now(), now(), '乙');
INSERT INTO company_profiles (id, create_time, update_time, name) VALUES (1, now(), now(), '丙');
INSERT INTO quotes (id, create_time, update_time, number, quote_date, customer_id, staff_id, status, cancel_reason, company_profile_id, customer_name) VALUES
	(1, now(), now(), 'Q1', now(), 1, 1, 'DRAFT', '', NULL, ''), (2, now(), now(), 'Q2', now(), 1, 1, 'SENT', '', 1, '乙'), (3, now(), now(), 'Q3', now(), 1, 1, 'LOST', '', 1, '乙'),
	(4, now(), now(), 'Q4', now(), 1, 1, 'WON', '', 1, '乙'), (5, now(), now(), 'Q5', now(), 1, 1, 'WON', '', 1, '乙'), (6, now(), now(), 'Q6', now(), 1, 1, 'CANCELLED', '打錯', NULL, '');
INSERT INTO sales_orders (create_time, update_time, draft_number, order_date, customer_id, staff_id, quote_id) VALUES (now(), now(), 'T1', now(), 1, 1, 5);
`)
	run(schemaUp)
	run(up)
	var got string
	if err := pool.QueryRowContext(context.Background(), `SELECT string_agg(status || '/' || cancel_reason || '/' || customer_name, ' ' ORDER BY id) FROM quotes`).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if want := "QUOTING// QUOTING// CANCELLED/未成交/乙 QUOTING// WON//乙 CANCELLED/打錯/"; got != want {
		t.Errorf("未成交的變作廢，有訂單的才是成交，其他是報價中：%s", got)
	}
}

func TestDeliveryNoteTotalComesFromLastLog(t *testing.T) {
	pool := testkit.DB(t, FS).Pool()
	run := runner(t, pool)
	up, down := sections(t, "20261229150442_delivery_note_total.sql")
	run(`INSERT INTO staff (id, create_time, update_time, username, password_hash, display_name, role) VALUES (1, now(), now(), 'a', 'x', '甲', 'BOSS');
INSERT INTO customers (id, create_time, update_time, name) VALUES (1, now(), now(), '乙');
INSERT INTO sales_orders (id, create_time, update_time, draft_number, order_date, customer_id, staff_id) VALUES (1, now(), now(), 'T1', now(), 1, 1);
INSERT INTO delivery_notes (id, create_time, update_time, number, sales_order_id, ship_date, customer_name) VALUES (1, now(), now(), 'D1', 1, now(), '乙'), (2, now(), now(), 'D2', 1, now(), '乙');
INSERT INTO audit_logs (doc_type, doc_id, action, staff_id, changes, total, create_time) VALUES
	('DELIVERY_NOTE', 1, 'CREATE', 1, '[]', 1000, '2026-12-29 10:00+08'), ('DELIVERY_NOTE', 1, 'UPDATE', 1, '[]', 800, '2026-12-29 11:00+08'), ('SALES_ORDER', 1, 'CREATE', 1, '[]', 5000, '2026-12-29 12:00+08');
`)
	run(up)
	var got string
	if err := pool.QueryRowContext(context.Background(), `SELECT string_agg(total::text, ',' ORDER BY id) FROM delivery_notes`).Scan(&got); err != nil {
		t.Fatal(err)
	}
	if got != "800,0" {
		t.Errorf("金額要照最後一筆異動紀錄，沒有紀錄的是 0：%s", got)
	}
	run(down)
}
