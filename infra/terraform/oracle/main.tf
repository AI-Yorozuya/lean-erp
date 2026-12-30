# Oracle Cloud 上跑 lean-erp 的主機：網路、防火牆、主機、資料碟、固定 IP。
#
# 網路和主機先開好，再用 imports.tf 收進來：A1 的主機常常搶不到，要一直重試。
# 資料碟、固定 IP 由這裡開。
#
# 機器可以丟，資料不能丟：
#   - 資料庫、Caddy 的憑證、.env.prod、程式碼都在資料碟 /data。
#   - 每個資源都加了 prevent_destroy：任何會刪掉或重建它們的 plan 都會直接失敗。
#
# 這裡不碰後端的設定和秘密：那些在主機上的 /data/secrets/.env.prod，由 infra/ops launch 產生。
# 換一家雲時另開一個資料夾（infra/terraform/<名字>），一樣開出一台掛著 /data 的 Ubuntu，
# 把「帳號@IP」寫進 infra/.ops/host；infra/ops、infra/host-setup.sh 和 compose 不用改。

provider "oci" {
  config_file_profile = var.oci_profile
  region              = var.region
}

# ── 網路：一個公開的子網路，出得去也進得來 ────────────────────────────
resource "oci_core_vcn" "main" {
  compartment_id = var.compartment_ocid
  display_name   = "${var.name}-vcn"
  cidr_blocks    = ["10.0.0.0/16"]

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags] # Oracle 自己記的建立者和時間
  }
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.name}-igw"
  enabled        = true

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags]
  }
}

resource "oci_core_default_route_table" "main" {
  manage_default_resource_id = oci_core_vcn.main.default_route_table_id
  compartment_id             = var.compartment_ocid
  display_name               = "${var.name}-rt"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.main.id
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags]
  }
}

# ── 防火牆：TCP 只開 22、80、443，另外是 Oracle 預設的兩條 ICMP ───────────────
# 這是雲端這一層；主機裡 Ubuntu 自己還有一層 iptables，由 infra/host-setup.sh 開 80、443。
# 22 只開給 ssh_cidr。
resource "oci_core_default_security_list" "main" {
  manage_default_resource_id = oci_core_vcn.main.default_security_list_id
  compartment_id             = var.compartment_ocid
  display_name               = "${var.name}-sl"

  # Path MTU discovery 要用的 ICMP。
  ingress_security_rules {
    protocol = "1" # ICMP
    source   = "0.0.0.0/0"
    icmp_options {
      type = 3
      code = 4
    }
  }

  ingress_security_rules {
    protocol = "1"
    source   = "10.0.0.0/16"
    icmp_options {
      type = 3
      code = -1
    }
  }

  ingress_security_rules {
    protocol = "6" # TCP
    source   = var.ssh_cidr
    tcp_options {
      min = 22
      max = 22
    }
  }

  ingress_security_rules {
    description = "HTTP"
    protocol    = "6"
    source      = "0.0.0.0/0"
    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    description = "HTTPS"
    protocol    = "6"
    source      = "0.0.0.0/0"
    tcp_options {
      min = 443
      max = 443
    }
  }

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags]
  }
}

resource "oci_core_subnet" "main" {
  compartment_id    = var.compartment_ocid
  vcn_id            = oci_core_vcn.main.id
  display_name      = "${var.name}-subnet"
  cidr_block        = "10.0.0.0/24"
  route_table_id    = oci_core_default_route_table.main.id
  security_list_ids = [oci_core_default_security_list.main.id]

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags]
  }
}

# ── 主機 ────────────────────────────────────────────────────────────
data "oci_identity_availability_domains" "all" {
  compartment_id = var.compartment_ocid
}

resource "oci_core_instance" "app" {
  compartment_id      = var.compartment_ocid
  availability_domain = data.oci_identity_availability_domains.all.availability_domains[0].name
  display_name        = var.name
  shape               = "VM.Standard.A1.Flex"

  shape_config {
    ocpus         = 2
    memory_in_gbs = 12
  }

  source_details {
    source_type = "image"
    # ap-tokyo-1 的 Ubuntu 24.04 aarch64。image 的 OCID 每個 region 不同：換 region 要換這個。
    source_id               = "ocid1.image.oc1.ap-tokyo-1.aaaaaaaaerqta5e3mscyrafjgrcufb6mhlblmlufktavpa6l7eh7p25cyevq"
    boot_volume_size_in_gbs = "50"
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.main.id
    display_name     = var.name
    hostname_label   = var.name
    assign_public_ip = "true"
  }

  # 主機是先開好的：SSH 公鑰（metadata）、可用區、image、網卡照開的時候的樣子，改它們 Oracle 會重建主機，所以不管它們的變動。
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [defined_tags, metadata, availability_domain, source_details, create_vnic_details]
  }
}

# ── 資料碟：主機砍掉它還在 ────────────────────────────────────────────
# 第一次接上時是空的，infra/ops launch 跑 infra/host-setup.sh 時格式化、掛在 /data。
resource "oci_core_volume" "data" {
  compartment_id      = var.compartment_ocid
  availability_domain = oci_core_instance.app.availability_domain
  display_name        = "${var.name}-data"
  size_in_gbs         = 50 # 免費額度是全帳號的開機碟加資料碟合計 200GB；之後可以加大，不能縮小

  lifecycle {
    prevent_destroy = true
  }
}

resource "oci_core_volume_attachment" "data" {
  attachment_type = "paravirtualized"
  instance_id     = oci_core_instance.app.id
  volume_id       = oci_core_volume.data.id

  lifecycle {
    prevent_destroy = true
  }
}

# ── 固定 IP：停機再開、主機重建，IP 都不變，DNS 不用改 ──────────────────
data "oci_core_vnic_attachments" "app" {
  compartment_id = var.compartment_ocid
  instance_id    = oci_core_instance.app.id
}

data "oci_core_private_ips" "app" {
  vnic_id = data.oci_core_vnic_attachments.app.vnic_attachments[0].vnic_id
}

resource "oci_core_public_ip" "app" {
  compartment_id = var.compartment_ocid
  display_name   = var.name
  lifetime       = "RESERVED"
  private_ip_id  = data.oci_core_private_ips.app.private_ips[0].id

  lifecycle {
    prevent_destroy = true
  }
}

# infra/ops 從這兩個檔知道要連哪台主機、用哪把私鑰。
resource "local_file" "ops_host" {
  filename        = "${path.module}/../../.ops/host"
  content         = "ubuntu@${oci_core_public_ip.app.ip_address}\n"
  file_permission = "0600"
}

resource "local_file" "ops_ssh_key" {
  filename        = "${path.module}/../../.ops/ssh_key"
  content         = "${pathexpand(var.ssh_private_key_path)}\n"
  file_permission = "0600"
}
