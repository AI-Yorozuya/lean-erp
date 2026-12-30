package auth

import (
	"crypto/rand"
	"fmt"
	"testing"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"

	"lean-backend/core/errs"
)

// 密碼的長度。上限是 bcrypt 的：超過 72 個位元組的部分它不看。
const (
	PasswordMin      = 8
	PasswordMaxBytes = 72
)

// HashPassword 檢查密碼長度，回要存進資料庫的雜湊。太短、太長回 400。
func HashPassword(password string) (string, error) {
	if utf8.RuneCountInString(password) < PasswordMin {
		return "", errs.BadRequest(fmt.Sprintf("密碼至少要 %d 個字", PasswordMin), "PASSWORD_TOO_SHORT")
	}
	if len(password) > PasswordMaxBytes {
		return "", errs.BadRequest(fmt.Sprintf("密碼太長：最多 %d 個位元組（英數字一個算 1，中文一個算 3）", PasswordMaxBytes), "PASSWORD_TOO_LONG")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), hashCost)
	return string(hash), err
}

// hashCost 是 bcrypt 的強度。正式環境和本機跑的都是 bcrypt.DefaultCost。
// 只有 go test 跑出來的程式用最低強度：登入的測試一跑幾百次，加上 -race，用正式的強度要好幾分鐘。
// 跟 Django 在測試裡換成快的 PASSWORD_HASHERS 是同一個做法；比對時看的是雜湊裡記的強度，舊的雜湊照樣比得過。
var hashCost = func() int {
	if testing.Testing() {
		return bcrypt.MinCost
	}
	return bcrypt.DefaultCost
}()

// decoyHash 是一個沒人知道密碼的雜湊，找不到帳號時拿來比對。
// 跟真的帳號用同一個強度，比對花的時間才會一樣。
var decoyHash = func() string {
	hash, err := bcrypt.GenerateFromPassword([]byte(rand.Text()), hashCost)
	if err != nil {
		panic(err)
	}
	return string(hash)
}()

// CheckPassword 比對密碼。hash 是空字串代表找不到帳號：照樣花一樣的時間比對一次再回 401，
// 不這樣做，回應快慢就會透露帳號存不存在。不對都回同一個 401，不說是帳號錯還是密碼錯。
func CheckPassword(hash, password string) error {
	if hash == "" {
		_ = bcrypt.CompareHashAndPassword([]byte(decoyHash), []byte(password))
		return wrongPassword()
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
		return wrongPassword()
	}
	return nil
}

func wrongPassword() error {
	return errs.Unauthorized("帳號或密碼不對", "INVALID_CREDENTIALS")
}
