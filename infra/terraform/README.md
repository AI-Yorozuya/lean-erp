# infra/terraform — 單一伺服器（教學版）

一份 flat 的 Terraform config：在 AWS 開 **一台 EC2 ＋ 一顆資料碟 ＋ 固定 IP ＋ 備份 bucket**，
機器開機自動掛好資料碟、裝好 docker，之後由 `./ops` 部署（見 `infra/DEPLOY.md`）。

**機器可拋棄，資料不可拋棄**：資料碟（`/data`）與備份 bucket 有 `prevent_destroy`，
任何會刪掉它們的 plan 都會直接失敗。AMI 更新不會觸發重建（`ignore_changes = [ami]`）。

刻意 **不分 dev/prod、不拆 module** —— 看得懂 > 漂亮。

## 檔案

| 檔 | 內容 |
|----|------|
| `versions.tf` | terraform / aws provider 版本鎖定 |
| `variables.tf` | region / instance_type / ssh_cidr / 資料碟大小 / 備份保留天數 ... |
| `main.tf` | key pair + security group + 資料碟 + EC2 + EIP + IAM role + 備份 bucket |
| `user_data.sh.tftpl` | 開機腳本：swap、掛資料碟（空碟才格式化）、docker data-root 放 `/data` |
| `outputs.tf` | `public_ip`、`ssh_command`、`backup_bucket_name` ... |
| `terraform.tfvars.example` | 範例值（`./ops` 第一次會自動複製成 `terraform.tfvars`） |

## 用法

不要直接跑 terraform，用 `./ops apply`（在 repo 根目錄）：它會產生 SSH key、把 `ssh_cidr` 設成你現在的 IP、
跑 plan 並翻成白話（要建什麼、會不會刪東西、每月多少錢），打專案名確認後才 apply。

## 鐵則（AI × 真雲）

- **預設只 `plan`，不 `apply`。** AI 直接對真雲 `apply` ≈ 新時代的「金鑰外洩 / 上線垮」：
  一個沒 review 的 plan 可能砍掉資料庫、改防火牆、噴帳單。**apply 是人按的。**
- **state 與機密永不進版控。** `.gitignore` 已擋 `*.tfstate*` / `.terraform/` / `*.tfvars`。
  tfstate 是明文，可能含敏感輸出 —— 外流等於把基建底牌給人。
- **憑證走 `aws login`**（AWS CLI ≥ 2.32）的短期憑證，不建 access key，
  不寫進任何 `.tf` / `.tfvars` / repo。

## 憑證設定（本機）

```bash
aws login                              # 瀏覽器登入，換最長 12 小時的短期憑證
aws sts get-caller-identity            # 確認登入的是對的帳號
```
