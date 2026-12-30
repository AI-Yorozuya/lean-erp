output "public_ip" {
  description = "固定 IP：DNS 的 A 紀錄指到這個。"
  value       = oci_core_public_ip.app.ip_address
}
