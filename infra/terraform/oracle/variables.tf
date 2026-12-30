# 可以調的值都在這裡。實際的值寫在 terraform.tfvars（不進版控），範例見 terraform.tfvars.example。
# 這裡不放任何秘密：登入 Oracle Cloud 用 ~/.oci/config，後端的秘密在主機上產生（見 infra/DEPLOY.md）。

variable "compartment_ocid" {
  description = "資源在哪個 compartment。只有一個人用的帳號就是 tenancy 的 OCID（Console 右上角頭像 → Tenancy）。"
  type        = string
}

variable "region" {
  description = "Oracle Cloud 的 region。"
  type        = string
}

variable "oci_profile" {
  description = "用 ~/.oci/config 裡的哪一個 profile。有好幾個 Oracle 帳號時，一定要看清楚是哪一個。"
  type        = string
  default     = "DEFAULT"
}

variable "name" {
  description = "主機、網路、資料碟的名字。"
  type        = string
  default     = "lean-erp"
}

variable "ssh_private_key_path" {
  description = "連主機的 SSH 私鑰在你電腦上的路徑（開主機時放的是它的公鑰）。只把路徑交給 infra/ops，不讀內容。"
  type        = string
  default     = "~/.ssh/id_ed25519"
}

variable "ssh_cidr" {
  description = "允許 SSH(22) 進來的來源 CIDR。填你自己的對外 IP，查法：curl ifconfig.me"
  type        = string

  validation {
    condition     = var.ssh_cidr != "0.0.0.0/0"
    error_message = "ssh_cidr 不能是 0.0.0.0/0——那等於全世界都能敲你的 22 port。填自己的 IP，例如 203.0.113.7/32（查法：curl ifconfig.me）。"
  }
}
