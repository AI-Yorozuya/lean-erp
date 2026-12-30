# 一個 flat config：一台 EC2 ＋ 一顆資料碟 ＋ 固定 IP ＋ 備份 bucket。
# 刻意不分 dev/prod、不拆 module —— 教學用，看得懂最重要。
#
# 核心原則：機器可拋棄，資料不可拋棄。
#   - 機器（EC2、根磁碟）隨時可以砍掉重建。
#   - 資料（DB、Caddy 憑證、.env.prod、程式碼）全在資料碟 /data，加 prevent_destroy。
#   - 每天的備份另外放在 S3 備份 bucket，也加 prevent_destroy。

provider "aws" {
  region = var.aws_region
}

data "aws_caller_identity" "current" {}

locals {
  # 資料碟綁死在一個 AZ，機器必須跟它同一個；固定用 <region>a，建好之後別改。
  availability_zone = "${var.aws_region}a"
  account_id        = data.aws_caller_identity.current.account_id
  # bucket 名全世界共用：加帳號 ID 就不會撞名，也不用學員自己想。
  backup_bucket_name = "${var.project_name}-backup-${local.account_id}"
  media_bucket_name  = var.media_bucket_name != "" ? var.media_bucket_name : "${var.project_name}-media-${local.account_id}"
}

# 取最新的 Ubuntu 24.04 (amd64) AMI，不用手動查 AMI id。
# ⚠ 只有「第一次建機器」會用到；之後 AMI 更新不會觸發重建（見 aws_instance 的 ignore_changes）。
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical 官方帳號

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# ── SSH key：你電腦上的那一把，這裡只匯入公鑰 ─────────────────────────
resource "aws_key_pair" "ops" {
  key_name   = "${var.project_name}-ops"
  public_key = file(pathexpand("${var.ssh_private_key_path}.pub"))
}

# ── Security Group：只開三個 port ───────────────────────────────
# 22 (SSH，鎖來源)、80 / 443 (給 Caddy)。其餘一律擋。
resource "aws_security_group" "app" {
  name        = "${var.project_name}-sg"
  description = "lean-erp single-server: SSH + HTTP + HTTPS"

  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_cidr]
  }

  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "All outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name      = "${var.project_name}-sg"
    ManagedBy = "Terraform"
  }
}

# ── 資料碟：機器砍掉它還在 ─────────────────────────────────────────
resource "aws_ebs_volume" "data" {
  availability_zone = local.availability_zone
  size              = var.data_volume_size
  type              = "gp3"
  encrypted         = true

  tags = {
    Name      = "${var.project_name}-data"
    ManagedBy = "Terraform"
  }

  # 任何會刪掉這顆碟的 plan 都會直接失敗。要收掉整套見 infra/DEPLOY.md（先備份）。
  lifecycle {
    prevent_destroy = true
  }
}

# ── EC2：一台機器，掛資料碟、裝 docker 由 infra/ops launch 跑 infra/host-setup.sh 做 ─────────
resource "aws_instance" "app" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  availability_zone      = local.availability_zone
  key_name               = aws_key_pair.ops.key_name
  vpc_security_group_ids = [aws_security_group.app.id]
  iam_instance_profile   = aws_iam_instance_profile.app.name

  # 根磁碟只放系統與 swap，可拋棄。
  root_block_device {
    volume_size           = var.root_volume_size
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
  }

  # 只准 IMDSv2；hop limit 2 讓容器裡（多一跳）也拿得到 instance role 的憑證。
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  # Ubuntu 一出新 AMI，most_recent 就會變；不忽略的話下一次 apply 會砍掉機器重建。
  lifecycle {
    ignore_changes = [ami]
  }

  tags = {
    Name      = var.project_name
    ManagedBy = "Terraform"
  }
}

resource "aws_volume_attachment" "data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.data.id
  instance_id = aws_instance.app.id
  # 卸碟前先關機，避免 DB 寫到一半被拔掉。
  stop_instance_before_detaching = true
}

# ── 固定 IP：機器重建、停機再開，IP 都不變，DNS 不用改 ───────────────
resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id

  tags = {
    Name      = "${var.project_name}-eip"
    ManagedBy = "Terraform"
  }
}

# ── IAM：機器自己的身分（存取備份 / media bucket），不在機器上放 access key ──
data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app" {
  name               = "${var.project_name}-app"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_instance_profile" "app" {
  name = "${var.project_name}-app"
  role = aws_iam_role.app.name
}

data "aws_iam_policy_document" "app" {
  # 備份：可寫、可讀（還原用），不能刪——機器被入侵也刪不掉備份（被覆蓋的舊版本也還在）。
  statement {
    sid       = "BackupList"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.backup.arn]
  }
  statement {
    sid       = "BackupReadWrite"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.backup.arn}/*"]
  }

  dynamic "statement" {
    for_each = var.enable_media_bucket ? [1] : []
    content {
      sid       = "MediaList"
      actions   = ["s3:ListBucket"]
      resources = [aws_s3_bucket.media[0].arn]
    }
  }
  dynamic "statement" {
    for_each = var.enable_media_bucket ? [1] : []
    content {
      sid       = "MediaReadWrite"
      actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
      resources = ["${aws_s3_bucket.media[0].arn}/*"]
    }
  }
}

resource "aws_iam_role_policy" "app" {
  name   = "${var.project_name}-app"
  role   = aws_iam_role.app.id
  policy = data.aws_iam_policy_document.app.json
}

# ── S3：備份 bucket（私有、版本控制、保留 N 天；S3 預設就加密）──────────
resource "aws_s3_bucket" "backup" {
  bucket = local.backup_bucket_name

  tags = {
    Name      = "${var.project_name}-backup"
    ManagedBy = "Terraform"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "backup" {
  bucket = aws_s3_bucket.backup.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "backup" {
  bucket = aws_s3_bucket.backup.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "backup" {
  bucket = aws_s3_bucket.backup.id

  rule {
    id     = "expire-old-backups"
    status = "Enabled"
    filter {}

    expiration {
      days = var.backup_retention_days
    }
    noncurrent_version_expiration {
      noncurrent_days = var.backup_retention_days
    }
  }
}

# ── S3：media 上傳用 bucket（預設不開、私有）──────────────────────────
# prod 透過 backend 的 USE_S3=True + AWS_STORAGE_BUCKET_NAME 使用這個 bucket；
# 憑證走上面的 instance role，不寫進 code。
resource "aws_s3_bucket" "media" {
  count  = var.enable_media_bucket ? 1 : 0
  bucket = local.media_bucket_name

  tags = {
    Name      = "${var.project_name}-media"
    ManagedBy = "Terraform"
  }
}

resource "aws_s3_bucket_public_access_block" "media" {
  count  = var.enable_media_bucket ? 1 : 0
  bucket = aws_s3_bucket.media[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── infra/ops 從這三個檔知道要連哪台主機、用哪把私鑰、備份放哪個 bucket ──────
resource "local_file" "ops_host" {
  filename        = "${path.module}/../../.ops/host"
  content         = "ubuntu@${aws_eip.app.public_ip}\n"
  file_permission = "0600"
}

resource "local_file" "ops_ssh_key" {
  filename        = "${path.module}/../../.ops/ssh_key"
  content         = "${pathexpand(var.ssh_private_key_path)}\n"
  file_permission = "0600"
}

resource "local_file" "ops_backup" {
  filename        = "${path.module}/../../.ops/backup"
  content         = "${aws_s3_bucket.backup.bucket} ${var.aws_region}\n"
  file_permission = "0600"
}
