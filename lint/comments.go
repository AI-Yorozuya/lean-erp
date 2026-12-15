package main

import (
	"encoding/json"
	"fmt"
	"go/parser"
	"go/token"
	"os"
	"os/exec"
	"regexp"
	"strings"
)

const root = "apps/lean-backend/"

type rules struct {
	Patterns []string `json:"patterns"`
	Message  string   `json:"message"`
}

var skip = regexp.MustCompile(`^` + root + `(core|db/gen|db/migrations)/`)

func main() {
	var r rules
	raw, err := os.ReadFile("lint/allowed-comments.json")
	if err == nil {
		err = json.Unmarshal(raw, &r)
	}
	files := os.Args[1:]
	if len(files) > 0 && files[0] == "--" {
		files = files[1:]
	}
	if err == nil && len(files) == 0 {
		var out []byte
		out, err = exec.Command("git", "ls-files", "--cached", "--others", "--exclude-standard", root).Output()
		files = strings.Split(string(out), "\n")
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	bad := 0
	for _, file := range files {
		if !strings.HasPrefix(file, root) || !strings.HasSuffix(file, ".go") || skip.MatchString(file) {
			continue
		}
		if _, err := os.Stat(file); err != nil {
			continue
		}
		found, err := check(file, r)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		bad += found
	}
	if bad > 0 {
		fmt.Printf("✗ Go 註解 %d 處\n", bad)
		os.Exit(1)
	}
}

func check(file string, r rules) (int, error) {
	fset := token.NewFileSet()
	parsed, err := parser.ParseFile(fset, file, nil, parser.ParseComments)
	if err != nil {
		return 0, err
	}
	bad := 0
	for _, group := range parsed.Comments {
		for _, comment := range group.List {
			if strings.HasPrefix(comment.Text, "//go:") {
				continue
			}
			text := strings.Join(strings.Fields(strings.Trim(comment.Text, "/* \t\n")), " ")
			if allowed(text, r.Patterns) {
				continue
			}
			shown := []rune(text)
			if len(shown) > 40 {
				shown = append(shown[:40], '…')
			}
			fmt.Printf("%s:%d  %s\n", file, fset.Position(comment.Pos()).Line, strings.ReplaceAll(r.Message, "{text}", string(shown)))
			bad++
		}
	}
	return bad, nil
}

func allowed(text string, patterns []string) bool {
	for _, pattern := range patterns {
		if regexp.MustCompile(pattern).MatchString(text) {
			return true
		}
	}
	return false
}
