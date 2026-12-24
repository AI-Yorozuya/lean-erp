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
		return "改狀態"
	case Cancelled:
		return "作廢"
	case Printed:
		return "列印"
	}
	return string(action)
}

type Field struct {
	Name  string
	Value string
}

type Change struct {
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
}

type logRow struct {
	ID        int       `db:"id"`
	Time      time.Time `db:"create_time"`
	Action    Action    `db:"action"`
	StaffName string    `db:"staff_name"`
	Changes   []byte    `db:"changes"`
}
