package staff

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/spf13/cobra"
	"golang.org/x/term"
)

func createAdminCmd(svc *Service) *cobra.Command {
	var username, displayName string
	cmd := &cobra.Command{
		Use:   "createadmin",
		Short: "建一個管理員帳號（帳號沒給會問；密碼用問的，不會顯示）",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			in, out := bufio.NewReader(cmd.InOrStdin()), cmd.OutOrStdout()
			name := username
			if name == "" {
				fmt.Fprint(out, "帳號：")
				line, err := readLine(in)
				if err != nil {
					return err
				}
				name = line
			}
			password, err := readPassword(cmd.InOrStdin(), in, out)
			if err != nil {
				return err
			}
			created, err := svc.Create(cmd.Context(), CreateParams{Username: name, Password: password, DisplayName: displayName, Role: Admin})
			if err != nil {
				return err
			}
			fmt.Fprintf(out, "建好了：%s（id %d）\n", created.Username, created.ID)
			return nil
		},
	}
	cmd.Flags().StringVar(&username, "username", "", "帳號；沒給會問")
	cmd.Flags().StringVar(&displayName, "display-name", "管理員", "名字")
	return cmd
}
func readPassword(stdin io.Reader, in *bufio.Reader, out io.Writer) (string, error) {
	file, ok := stdin.(*os.File)
	if !ok || !term.IsTerminal(int(file.Fd())) {
		return readLine(in)
	}
	fmt.Fprint(out, "密碼：")
	first, err := term.ReadPassword(int(file.Fd()))
	fmt.Fprintln(out)
	if err != nil {
		return "", err
	}
	fmt.Fprint(out, "再打一次：")
	second, err := term.ReadPassword(int(file.Fd()))
	fmt.Fprintln(out)
	if err != nil {
		return "", err
	}
	if string(first) != string(second) {
		return "", errors.New("兩次打的密碼不一樣：重跑一次")
	}
	return string(first), nil
}

func readLine(in *bufio.Reader) (string, error) {
	line, err := in.ReadString('\n')
	if err != nil && (err != io.EOF || line == "") {
		return "", errors.New("沒有讀到輸入")
	}
	return strings.TrimRight(line, "\r\n"), nil
}
