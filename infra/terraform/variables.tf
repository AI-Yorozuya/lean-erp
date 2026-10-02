# 所有可調參數集中在這。實際值放 terraform.tfvars（不進版控），
# 範例見 terraform.tfvars.example。

variable "project_name" {
  description = "資源命名前綴（對齊 repo 名）"
  type        = string
  default     = "lean-stack"
}

variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "ap-northeast-1" # Tokyo
}

variable "instance_type" {
  description = "EC2 機型（amd64）。教學用小台即可。"
  type        = string
  default     = "t3.small"
}

variable "ssh_public_key_path" {
  description = "SSH 公鑰路徑（相對 infra/terraform/）。由 ./ops 產生在 infra/.ops/，不用到 console 建 key pair。"
  type        = string
  default     = "../.ops/id_ed25519.pub"
}

variable "ssh_cidr" {
  description = "允許 SSH(22) 進來的來源 CIDR。填你自己的對外 IP，查法：curl ifconfig.me"
  type        = string
  # 刻意不給預設值：沒填 terraform 就會問你，逼你想一次「誰可以連進這台機器」。

  validation {
    condition     = var.ssh_cidr != "0.0.0.0/0"
    error_message = "ssh_cidr 不能是 0.0.0.0/0——那等於全世界都能敲你的 22 port。填自己的 IP，例如 203.0.113.7/32（查法：curl ifconfig.me）。"
  }
}

variable "root_volume_size" {
  description = "根磁碟大小(GB)。只放系統與 swap——資料都在資料碟，根磁碟可拋棄。"
  type        = number
  default     = 20
}

variable "data_volume_size" {
  description = "資料碟大小(GB)。放 DB、Caddy 憑證、.env.prod、程式碼、docker image。之後可以加大，不能縮小。"
  type        = number
  default     = 30
}

variable "backup_retention_days" {
  description = "備份 bucket 裡的備份保留幾天（含被覆蓋的舊版本）。"
  type        = number
  default     = 30
}

variable "enable_media_bucket" {
  description = "要不要開 S3 bucket 放上傳檔。v1 的三張表沒有任何上傳欄位，預設不開——少一個要管的東西、也少一筆帳單。真的要傳檔了再開。"
  type        = bool
  default     = false
}

variable "media_bucket_name" {
  description = "media S3 bucket 名。空的＝<project>-media-<帳號 ID>（bucket 名全世界共用，加帳號 ID 就不會撞名）。"
  type        = string
  default     = ""
}
