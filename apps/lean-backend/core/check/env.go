package check

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// envExampleFile 是列出全部設定的範例檔，放在專案的根。
const envExampleFile = ".env.example"

var (
	envKey = regexp.MustCompile(`^[A-Z][A-Z0-9_]*$`)
	// 範例檔的一行：「名字=值」，沒設的選用設定寫成「# 名字=值」。
	envExampleLine = regexp.MustCompile(`(?m)^[ \t]*#?[ \t]*([A-Z][A-Z0-9_]*)=`)
)

// Env 檢查程式讀的設定和範例檔對得上：
//   - 程式讀的每個環境變數都要寫在 .env.example，.env.example 也不能留著沒有程式在讀的。
//   - 正式環境一定要設的（env.Required），要出現在 prodFiles 其中一個檔：
//     正式環境的範例檔（名字=值）或正式環境的 compose（名字: 值）。
//
// root 是專案的根；prodFiles 的路徑相對於 root，沒給就不看第二條。
func Env(root string, prodFiles []string) ([]Problem, error) {
	read, required, err := envReads(root)
	if err != nil {
		return nil, err
	}
	examplePath := filepath.Join(root, envExampleFile)
	body, err := os.ReadFile(examplePath)
	if os.IsNotExist(err) {
		return []Problem{{File: examplePath, Msg: "沒有這個檔：建一個，程式讀的每個環境變數寫一行「名字=本機的值」（選用的寫成「# 名字=」），上面寫它是做什麼的"}}, nil
	}
	if err != nil {
		return nil, err
	}
	listed := map[string]bool{}
	for _, m := range envExampleLine.FindAllStringSubmatch(string(body), -1) {
		listed[m[1]] = true
	}

	var problems []Problem
	for _, key := range sortedKeys(read) {
		if !listed[key] {
			problems = append(problems, Problem{File: examplePath,
				Msg: fmt.Sprintf("程式讀了 %s（%s），這裡沒有：加一行「%s=本機的值」或「# %s=」，上面寫它是做什麼的", key, read[key], key, key)})
		}
	}
	for _, key := range sortedKeys(listed) {
		if _, ok := read[key]; !ok {
			problems = append(problems, Problem{File: examplePath,
				Msg: fmt.Sprintf("%s 沒有程式在讀：刪掉這一行和它的說明", key)})
		}
	}
	if len(prodFiles) == 0 {
		return problems, nil
	}

	var prod strings.Builder
	for _, name := range prodFiles {
		body, err := os.ReadFile(filepath.Join(root, name))
		if err != nil {
			return nil, fmt.Errorf("讀不到正式環境的設定檔 %s：%w", name, err)
		}
		prod.Write(body)
		prod.WriteByte('\n')
	}
	for _, key := range sortedKeys(required) {
		set := regexp.MustCompile(`(?m)^[ \t]*#?[ \t]*` + key + `[ \t]*[=:]`)
		if !set.MatchString(prod.String()) {
			problems = append(problems, Problem{File: prodFiles[0],
				Msg: fmt.Sprintf("%s 是正式環境一定要設的（%s），這裡沒有：加一行「%s=」，上面寫要填什麼、去哪裡拿", key, required[key], key)})
		}
	}
	return problems, nil
}

// envReads 找出程式讀了哪些環境變數：env.Required、Optional、Int、List 和 os.Getenv、os.LookupEnv，
// 第一個參數是寫死的大寫名字的。回傳「名字 → 在哪裡讀的」，required 是其中用 Required 讀的。
// 不看測試檔和 db/gen。
func envReads(root string) (read, required map[string]string, err error) {
	read, required = map[string]string{}, map[string]string{}
	fset := token.NewFileSet()
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		if d.IsDir() {
			if rel == filepath.Join("db", "gen") || rel == "out" || (strings.HasPrefix(d.Name(), ".") && rel != ".") {
				return fs.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || !slices.Contains([]string{"Required", "Optional", "Int", "Bool", "List", "Getenv", "LookupEnv"}, sel.Sel.Name) {
				return true
			}
			lit, ok := call.Args[0].(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			key := strings.Trim(lit.Value, "\"`")
			if !envKey.MatchString(key) {
				return true
			}
			where := fmt.Sprintf("%s:%d", filepath.ToSlash(rel), fset.Position(call.Pos()).Line)
			if _, seen := read[key]; !seen {
				read[key] = where
			}
			if sel.Sel.Name == "Required" {
				required[key] = where
			}
			return true
		})
		return nil
	})
	return read, required, err
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for key := range m {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}
