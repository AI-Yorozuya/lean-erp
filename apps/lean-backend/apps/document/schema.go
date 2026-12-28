package document

import "time"

type DocType string

const Quote DocType = "QUOTE"

type Action string

const (
	Created   Action = "CREATE"
	Updated   Action = "UPDATE"
	Deleted   Action = "DELETE"
	Moved     Action = "STATUS"
	Cancelled Action = "CANCEL"
	Printed   Action = "PRINT"
)

func actionLabel(action Action) string {
	switch action {
	case Created:
		return "新增"
	case Updated:
		return "修改"
	case Deleted:
		return "刪除"
	case Moved:
		return "變更狀態"
	case Cancelled:
		return "作廢"
	}
	return string(action)
}

type Field struct {
	Name  string
	Value string
}

type Item struct {
	Name    string
	Detail  string
	Summary string
	Keys    []string
	Fields  []Field
}

type Kind string

const (
	Edited  Kind = "EDIT"
	Added   Kind = "ADD"
	Removed Kind = "REMOVE"
)

type Change struct {
	Kind   Kind   `json:"kind" doc:"EDIT 改了一欄；ADD 新增一個品項；REMOVE 刪除一個品項"`
	Item   string `json:"item" doc:"哪個品項；空的是單據本身的欄位"`
	Field  string `json:"field"`
	Before string `json:"before"`
	After  string `json:"after"`
}

type LogOut struct {
	ID          int       `json:"id"`
	Time        time.Time `json:"time"`
	Action      Action    `json:"action"`
	ActionLabel string    `json:"action_label"`
	StaffName   string    `json:"staff_name"`
	Changes     []Change  `json:"changes"`
	Total       *int      `json:"total" doc:"做完之後的總計，單位是元；沒記到的是 null"`
	TotalBefore *int      `json:"total_before" doc:"上一筆紀錄的總計；沒有的是 null"`
	Comparable  bool      `json:"comparable" doc:"有存完整內容，可以拿來比對"`
}

type logRow struct {
	ID         int       `db:"id"`
	Time       time.Time `db:"create_time"`
	Action     Action    `db:"action"`
	StaffName  string    `db:"staff_name"`
	Changes    []byte    `db:"changes"`
	Total      *int      `db:"total"`
	Before     *int      `db:"total_before"`
	Comparable bool      `db:"comparable"`
}

type Version struct {
	ID        int       `db:"id"`
	Time      time.Time `db:"create_time"`
	StaffName string    `db:"staff_name"`
	Snapshot  []byte    `db:"snapshot"`
}

type Pair struct {
	Before int `json:"before" doc:"舊版的第幾個品項，從 0 開始；-1 是新增的"`
	After  int `json:"after" doc:"新版的第幾個品項，從 0 開始；-1 是刪除的"`
}
