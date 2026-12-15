// Package check 是 core/intent/rule.md 裡標【檢查】的規則。專案的 check 子指令會把它們全部跑一次。
// golangci-lint 做得到的規則（哪個檔不准 import 什麼、不准呼叫哪些函式）寫在 .golangci.yml，check 子指令一起跑；查套件漏洞的 govulncheck 也是。
//
// 每條檢查的訊息都寫怎麼修到過。
// 專案的資料夾要長這樣：apps/<名字>/{api.go, service.go, schema.go, sql.go}、db/model/、db/migrations/。
package check

import (
	"bufio"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"entgo.io/ent/dialect/sql/schema"
)

// Problem 是一個沒過的地方。
type Problem struct {
	File string
	Line int
	Msg  string
}

func (p Problem) String() string {
	if p.Line > 0 {
		return fmt.Sprintf("%s:%d：%s", p.File, p.Line, p.Msg)
	}
	return fmt.Sprintf("%s：%s", p.File, p.Msg)
}

// Source 檢查 apps/ 和 db/model/ 的程式寫法（不看測試檔）。
// 套件層級的變數、import sync 由 golangci-lint 擋（.golangci.yml）；struct 裡的 map、channel 在 stateProblems。
func Source(root string) ([]Problem, error) {
	var problems []Problem
	for _, dir := range []string{"apps", "db/model"} {
		err := filepath.WalkDir(filepath.Join(root, dir), func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				if os.IsNotExist(err) {
					return fs.SkipAll
				}
				return err
			}
			if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
				return nil
			}
			found, err := sourceFile(path, dir)
			problems = append(problems, found...)
			return err
		})
		if err != nil {
			return nil, err
		}
	}
	found, err := stateProblems(filepath.Join(root, "apps"))
	return append(problems, found...), err
}

// stateProblems 找 apps/ 裡有方法的 struct（Service、handlers 這類）放了 map 或 channel 的欄位。
// 這種 struct 整個程式共用一個，每個請求同時在用；map 同時改，Go 會直接讓程式當掉。
// 沒有方法的 struct（輸入、輸出、參數）是每個請求自己的，不管。
func stateProblems(apps string) ([]Problem, error) {
	dirs, err := os.ReadDir(apps)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var problems []Problem
	for _, dir := range dirs {
		if !dir.IsDir() {
			continue
		}
		names, err := filepath.Glob(filepath.Join(apps, dir.Name(), "*.go"))
		if err != nil {
			return nil, err
		}
		fset := token.NewFileSet()
		hasMethods := map[string]bool{}
		var structs []*ast.TypeSpec
		for _, name := range names {
			if strings.HasSuffix(name, "_test.go") {
				continue
			}
			file, err := parser.ParseFile(fset, name, nil, 0)
			if err != nil {
				return nil, err
			}
			for _, decl := range file.Decls {
				switch d := decl.(type) {
				case *ast.FuncDecl:
					if d.Recv != nil && len(d.Recv.List) == 1 {
						hasMethods[typeName(d.Recv.List[0].Type)] = true
					}
				case *ast.GenDecl:
					for _, spec := range d.Specs {
						if t, ok := spec.(*ast.TypeSpec); ok {
							structs = append(structs, t)
						}
					}
				}
			}
		}
		for _, t := range structs {
			s, ok := t.Type.(*ast.StructType)
			if !ok || !hasMethods[t.Name.Name] {
				continue
			}
			for _, field := range s.Fields.List {
				kind := ""
				switch unstar(field.Type).(type) {
				case *ast.MapType:
					kind = "map"
				case *ast.ChanType:
					kind = "channel"
				}
				if kind != "" {
					pos := fset.Position(field.Pos())
					problems = append(problems, Problem{File: pos.Filename, Line: pos.Line, Msg: t.Name.Name + " 不准放 " + kind + " 欄位：這個 struct 每個請求同時在用，同時改會壞。要放記憶體的（計數、快取）用現成的套件，鎖它自己會處理；重啟後還要在的存資料庫；固定的對照表改成用 switch 的函式"})
				}
			}
		}
	}
	return problems, nil
}

// unstar 拿掉型別前面的 *。
func unstar(e ast.Expr) ast.Expr {
	for {
		star, ok := e.(*ast.StarExpr)
		if !ok {
			return e
		}
		e = star.X
	}
}

// typeName 是 receiver 的型別名字：*Service 和 Service 都回 Service。
func typeName(e ast.Expr) string {
	if id, ok := unstar(e).(*ast.Ident); ok {
		return id.Name
	}
	return ""
}

var sqlCalls = map[string]bool{"QueryContext": true, "ExecContext": true, "QueryRowContext": true}

func sourceFile(path, dir string) ([]Problem, error) {
	src, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, path, src, 0)
	if err != nil {
		return nil, err
	}
	base := filepath.Base(path)
	consts := constNames(file)
	var problems []Problem
	add := func(pos token.Pos, msg string) {
		problems = append(problems, Problem{File: path, Line: fset.Position(pos).Line, Msg: msg})
	}

	ast.Inspect(file, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		sel, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		pkg := ""
		if id, ok := sel.X.(*ast.Ident); ok {
			pkg = id.Name
		}
		name := sel.Sel.Name

		if dir == "db/model" {
			if pkg == "field" && strings.HasPrefix(name, "Float") {
				add(call.Pos(), "model 不准用浮點數欄位：金額存整數（單位是元），其他小數用 field.Int 存最小單位")
			}
			if strings.HasSuffix(base, "_hook.go") && (name == "Client" || name == "Tx") {
				add(call.Pos(), "Hook 只准讀寫這一列自己的欄位：要動別張表、寄信、排任務，搬到 service 裡明寫")
			}
			return true
		}

		if base == "api.go" && pkg == "huma" && isRegister(name) && len(call.Args) >= 3 {
			if _, literal := call.Args[2].(*ast.FuncLit); literal {
				add(call.Args[2].Pos(), "路由表裡的 handler 要用具名函式：把這段搬成一個函式，這裡只寫函式的名字")
			}
		}

		queryArg := -1
		if sqlCalls[name] {
			queryArg = 1
		} else if pkg == "dbx" && name == "Select" {
			queryArg = 2
		}
		if queryArg >= 0 {
			if base != "sql.go" {
				add(call.Pos(), "SQL 只准寫在 sql.go：把這個查詢搬到這個 app 的 sql.go，寫成一個函式")
			} else if len(call.Args) > queryArg && !isConstString(call.Args[queryArg], consts) {
				add(call.Args[queryArg].Pos(), "SQL 要是寫死的字串，參數用 $1、$2 帶：不准拼字串；條件會變的查詢改用 ent 寫")
			}
		}
		return true
	})

	if dir == "db/model" {
		problems = append(problems, edgeProblems(fset, file, src, path)...)
	} else {
		problems = append(problems, txProblems(fset, file, path)...)
	}
	return problems, nil
}

// txProblems 找 WithTx(ctx, func(tx *sql.Tx) error { ... }) 裡面用了不走這個交易的東西：
// 平常那個 ent client（名字叫 Ent 的欄位）、db.Q()、再開一次 WithTx。
// 這些走的是另一條連線：看不到交易裡還沒 commit 的資料，交易 rollback 它們寫的也不會退。
// 只看得到直接寫在 fn 裡的；fn 呼叫的函式要自己把 tx 或 store.InTx(tx) 的 client 傳進去。
func txProblems(fset *token.FileSet, file *ast.File, path string) []Problem {
	var problems []Problem
	add := func(pos token.Pos, msg string) {
		problems = append(problems, Problem{File: path, Line: fset.Position(pos).Line, Msg: msg})
	}
	ast.Inspect(file, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok || !isMethod(call, "WithTx") || len(call.Args) == 0 {
			return true
		}
		fn, ok := call.Args[len(call.Args)-1].(*ast.FuncLit)
		if !ok {
			return true
		}
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			switch v := n.(type) {
			case *ast.CallExpr:
				if isMethod(v, "WithTx") {
					add(v.Pos(), "WithTx 裡不能再開一個 WithTx：裡面那個會是另一個獨立的交易。把外面拿到的 tx 傳給裡面的函式用，不要再開一次")
					return false
				}
				if isMethod(v, "Q") && len(v.Args) == 0 {
					add(v.Pos(), "WithTx 裡不准用 db.Q()：它不在這個交易裡。把拿到的 tx 傳給寫 SQL 的函式")
				}
			case *ast.SelectorExpr:
				if v.Sel.Name == "Ent" {
					add(v.Pos(), "WithTx 裡不准用平常那個 ent client：它不在這個交易裡。改用 client := store.InTx(tx)")
				}
			}
			return true
		})
		return false
	})
	return problems
}

func isMethod(call *ast.CallExpr, name string) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	return ok && sel.Sel.Name == name
}

func isRegister(name string) bool {
	switch name {
	case "Get", "Post", "Put", "Patch", "Delete", "Head":
		return true
	}
	return false
}

// isConstString：寫死的字串，或這個檔裡宣告的常數。
func isConstString(e ast.Expr, consts map[string]bool) bool {
	switch v := e.(type) {
	case *ast.BasicLit:
		return v.Kind == token.STRING
	case *ast.Ident:
		return consts[v.Name]
	}
	return false
}

func constNames(file *ast.File) map[string]bool {
	names := map[string]bool{}
	for _, decl := range file.Decls {
		gen, ok := decl.(*ast.GenDecl)
		if !ok || gen.Tok != token.CONST {
			continue
		}
		for _, spec := range gen.Specs {
			for _, name := range spec.(*ast.ValueSpec).Names {
				names[name.Name] = true
			}
		}
	}
	return names
}

// edgeProblems 找 Edges() 裡沒寫刪除規則的 edge.To。
func edgeProblems(fset *token.FileSet, file *ast.File, src []byte, path string) []Problem {
	var problems []Problem
	ast.Inspect(file, func(n ast.Node) bool {
		fn, ok := n.(*ast.FuncDecl)
		if !ok || fn.Name.Name != "Edges" || fn.Body == nil {
			return true
		}
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			lit, ok := n.(*ast.CompositeLit)
			if !ok {
				return true
			}
			for _, element := range lit.Elts {
				text := string(src[fset.Position(element.Pos()).Offset:fset.Position(element.End()).Offset])
				if strings.Contains(text, "edge.To(") && !strings.Contains(text, "OnDelete(") {
					problems = append(problems, Problem{File: path, Line: fset.Position(element.Pos()).Line,
						Msg: "這個外鍵沒寫刪除規則：在 edge.To(...) 後面加 .Annotations(entsql.OnDelete(entsql.Restrict))，或 Cascade、SetNull"})
				}
			}
			return false
		})
		return false
	})
	return problems
}

// Tables 檢查資料表的樣子：選項的值全大寫、每張表都有 create_time 和 update_time。
func Tables(tables []*schema.Table) []Problem {
	var problems []Problem
	for _, table := range tables {
		columns := map[string]bool{}
		for _, column := range table.Columns {
			columns[column.Name] = true
			for _, value := range column.Enums {
				if value != strings.ToUpper(value) {
					problems = append(problems, Problem{File: "model（表 " + table.Name + "）",
						Msg: fmt.Sprintf("%s 的選項 %q 要全大寫：改成 %q", column.Name, value, strings.ToUpper(value))})
				}
			}
		}
		if !columns["create_time"] || !columns["update_time"] {
			problems = append(problems, Problem{File: "model（表 " + table.Name + "）",
				Msg: "沒有 create_time、update_time：在這個 model 加 Mixin() 回傳 mixin.Time{}（entgo.io/ent/schema/mixin）"})
		}
	}
	return problems
}

var destructive = regexp.MustCompile(`(?i)\bDROP\s+(TABLE|COLUMN)\b`)

// Migrations 檢查會刪表、刪欄位的 migration 有沒有寫原因。
// 只看 -- +goose Down 之前的部分：Down 是退回用的 SQL，建表的檔在那裡本來就會有 DROP TABLE。
func Migrations(dir string) ([]Problem, error) {
	files, err := filepath.Glob(filepath.Join(dir, "*.sql"))
	if err != nil {
		return nil, err
	}
	var problems []Problem
	for _, file := range files {
		body, err := os.ReadFile(file)
		if err != nil {
			return nil, err
		}
		up, _, _ := strings.Cut(string(body), "-- +goose Down")
		if destructive.MatchString(up) && !strings.Contains(string(body), "-- 刪除原因：") {
			problems = append(problems, Problem{File: file,
				Msg: "這個 migration 會刪表或刪欄位：在檔裡加一行「-- 刪除原因：……」，再跑 makemigrations --hash 更新指紋"})
		}
	}
	return problems, nil
}

// Coverage 檢查 apps/ 底下 sql.go 的每個函式都被測試跑到。
// profile 是 go test -coverprofile 產生的檔。
func Coverage(root, profile string) ([]Problem, error) {
	covered, err := coveredLines(profile)
	if err != nil {
		return nil, err
	}
	var problems []Problem
	err = filepath.WalkDir(filepath.Join(root, "apps"), func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || filepath.Base(path) != "sql.go" {
			return err
		}
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		lines := covered[filepath.ToSlash(rel)]
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			start, end := fset.Position(fn.Pos()).Line, fset.Position(fn.End()).Line
			hit := false
			for line := start; line <= end && !hit; line++ {
				hit = lines[line]
			}
			if !hit {
				problems = append(problems, Problem{File: path, Line: start,
					Msg: fn.Name.Name + " 沒有被任何測試跑到：寫一個測試，用手算得出答案的資料驗它回的結果"})
			}
		}
		return nil
	})
	return problems, err
}

// coveredLines 讀 coverprofile，回傳每個檔（apps/ 開頭的相對路徑）有哪些行被跑到。
func coveredLines(profile string) (map[string]map[int]bool, error) {
	f, err := os.Open(profile)
	if err != nil {
		return nil, fmt.Errorf("讀不到 coverprofile：先跑 go test -coverprofile=%s ./...：%w", profile, err)
	}
	defer f.Close()
	block := regexp.MustCompile(`^(.+):(\d+)\.\d+,(\d+)\.\d+ \d+ (\d+)$`)
	out := map[string]map[int]bool{}
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		m := block.FindStringSubmatch(scanner.Text())
		if m == nil || m[4] == "0" {
			continue
		}
		i := strings.Index(m[1], "/apps/")
		if i < 0 {
			continue
		}
		key := m[1][i+1:]
		if out[key] == nil {
			out[key] = map[int]bool{}
		}
		start, _ := strconv.Atoi(m[2])
		end, _ := strconv.Atoi(m[3])
		for line := start; line <= end; line++ {
			out[key][line] = true
		}
	}
	return out, scanner.Err()
}
