output "public_ip" {
  description = "固定 IP（Elastic IP）— SSH 跟 DNS A record 都指這個；機器重建也不會變。"
  value       = aws_eip.app.public_ip
}

output "ssh_command" {
  description = "方便複製的 SSH 指令（金鑰由 ./ops 產生在 infra/.ops/）。"
  value       = "ssh -i infra/.ops/id_ed25519 ubuntu@${aws_eip.app.public_ip}"
}

output "instance_id" {
  description = "EC2 instance id（到 AWS Console 停機 / 開機時對照用）。"
  value       = aws_instance.app.id
}

output "data_volume_id" {
  description = "資料碟 id。DB、Caddy 憑證、.env.prod 都在這顆碟上。"
  value       = aws_ebs_volume.data.id
}

output "backup_bucket_name" {
  description = "備份 bucket 名（ops backup / restore 用）。"
  value       = aws_s3_bucket.backup.bucket
}

output "media_bucket_name" {
  description = "media S3 bucket 名 — 填到 backend 的 AWS_STORAGE_BUCKET_NAME（沒開就是空的）。"
  value       = var.enable_media_bucket ? aws_s3_bucket.media[0].bucket : ""
}

output "aws_region" {
  description = "region（S3 / CLI 用）。"
  value       = var.aws_region
}
