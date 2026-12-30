package entx

import (
	"context"
	"errors"
	"testing"

	"entgo.io/ent"
)

// fakeMutation 只做 Trim 會用到的 Field、SetField；其他方法被呼叫就會 panic。
type fakeMutation struct {
	ent.Mutation
	fields map[string]ent.Value
	setErr error
}

func (m *fakeMutation) Field(name string) (ent.Value, bool) {
	v, ok := m.fields[name]
	return v, ok
}

func (m *fakeMutation) SetField(name string, value ent.Value) error {
	if m.setErr != nil {
		return m.setErr
	}
	m.fields[name] = value
	return nil
}

func run(t *testing.T, m *fakeMutation, fields ...string) (called bool, err error) {
	t.Helper()
	next := ent.MutateFunc(func(context.Context, ent.Mutation) (ent.Value, error) {
		called = true
		return nil, nil
	})
	_, err = Trim(fields...)(next).Mutate(context.Background(), m)
	return called, err
}

func TestTrimRemovesSurroundingSpaces(t *testing.T) {
	m := &fakeMutation{fields: map[string]ent.Value{
		"name":         "  咖啡豆\t\n",
		"display_name": "　小明 ",
		"note":         "  不在清單裡  ",
	}}
	called, err := run(t, m, "name", "display_name")
	if err != nil || !called {
		t.Fatalf("要繼續交給下一個 mutator：called=%v err=%v", called, err)
	}
	if m.fields["name"] != "咖啡豆" {
		t.Errorf("name 頭尾的空白、tab、換行要去掉：%q", m.fields["name"])
	}
	if m.fields["display_name"] != "小明" {
		t.Errorf("全形空白也要去掉：%q", m.fields["display_name"])
	}
	if m.fields["note"] != "  不在清單裡  " {
		t.Errorf("沒列在 Trim 裡的欄位不能動：%q", m.fields["note"])
	}
}

func TestTrimKeepsInnerSpaces(t *testing.T) {
	m := &fakeMutation{fields: map[string]ent.Value{"name": " 冰 美式 "}}
	if _, err := run(t, m, "name"); err != nil {
		t.Fatal(err)
	}
	if m.fields["name"] != "冰 美式" {
		t.Errorf("中間的空白要留著：%q", m.fields["name"])
	}
}

func TestTrimSkipsFieldsNotInMutation(t *testing.T) {
	// 只改價格的更新不會帶 name：不能因此把 name 設成空字串。
	m := &fakeMutation{fields: map[string]ent.Value{"price": 100}}
	called, err := run(t, m, "name")
	if err != nil || !called {
		t.Fatalf("called=%v err=%v", called, err)
	}
	if _, ok := m.fields["name"]; ok {
		t.Errorf("這次沒改到的欄位不能被設值：%v", m.fields)
	}
}

func TestTrimIgnoresNonStringValues(t *testing.T) {
	m := &fakeMutation{fields: map[string]ent.Value{"name": 42}}
	if _, err := run(t, m, "name"); err != nil {
		t.Fatal(err)
	}
	if m.fields["name"] != 42 {
		t.Errorf("不是字串的值不能動：%v", m.fields["name"])
	}
}

func TestTrimStopsWhenSetFieldFails(t *testing.T) {
	want := errors.New("欄位設不進去")
	m := &fakeMutation{fields: map[string]ent.Value{"name": " x "}, setErr: want}
	called, err := run(t, m, "name")
	if !errors.Is(err, want) {
		t.Errorf("SetField 的錯要原樣傳回：%v", err)
	}
	if called {
		t.Error("SetField 失敗就不能存檔")
	}
}
