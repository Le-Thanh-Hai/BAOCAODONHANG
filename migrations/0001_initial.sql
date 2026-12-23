CREATE TABLE roles (id TEXT PRIMARY KEY CHECK(id IN ('ADMIN','USER')), label TEXT NOT NULL);
INSERT INTO roles VALUES ('ADMIN','Quản trị'),('USER','Nhân viên');

CREATE TABLE departments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT REFERENCES users(id), updated_by TEXT REFERENCES users(id)
);
CREATE TABLE users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL,
  email TEXT, department_id TEXT REFERENCES departments(id), job_title TEXT, phone TEXT,
  role TEXT NOT NULL REFERENCES roles(id), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  can_email INTEGER NOT NULL DEFAULT 0 CHECK(can_email IN (0,1)),
  password_hash TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1 CHECK(must_change IN (0,1)),
  last_login_at TEXT, deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT REFERENCES users(id), updated_by TEXT REFERENCES users(id)
);
CREATE INDEX users_active_role ON users(role,active,deleted_at);
CREATE TRIGGER users_keep_one_admin BEFORE UPDATE OF role,active,deleted_at ON users
WHEN OLD.role='ADMIN' AND OLD.active=1 AND OLD.deleted_at IS NULL
 AND (NEW.role!='ADMIN' OR NEW.active!=1 OR NEW.deleted_at IS NOT NULL)
 AND NOT EXISTS (SELECT 1 FROM users WHERE role='ADMIN' AND active=1 AND deleted_at IS NULL AND id!=OLD.id)
BEGIN SELECT RAISE(ABORT,'last_admin'); END;

CREATE TABLE user_sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX sessions_user ON user_sessions(user_id);
CREATE INDEX sessions_expiry ON user_sessions(expires_at);
CREATE TABLE login_limits (key TEXT PRIMARY KEY, until_ms INTEGER NOT NULL, attempts INTEGER NOT NULL);

CREATE TABLE procurement_stages (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT REFERENCES users(id)
);
INSERT INTO procurement_stages(id,name,color) VALUES
(1,'Chưa LCNCC','#1982d6'),(2,'KH LCNCC','#52a5df'),(3,'Chấm thầu, LCNCC','#d88a16'),
(4,'Đã LCNCC','#2ba575'),(5,'Thực hiện HĐ','#7962d8'),(6,'Thanh/Quyết toán và thanh lý HĐ','#168c91'),
(7,'Hủy thực hiện','#d94e62'),(10,'Đơn vị khác triển khai','#617792');

CREATE TABLE catalog_entries (
  id TEXT PRIMARY KEY, category TEXT NOT NULL, code TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT REFERENCES users(id), updated_by TEXT REFERENCES users(id),
  UNIQUE(category,code)
);
INSERT INTO catalog_entries(id,category,code,name) VALUES
('type-kh','plan','KH','Kế hoạch'),('type-ps','plan','PS','Phát sinh'),
('delivery-pending','delivery','PENDING','Chưa giao'),('delivery-partial','delivery','PARTIAL','Giao một phần'),
('delivery-done','delivery','DELIVERED','Đã giao'),('payment-pending','payment','PENDING','Chưa thanh toán'),
('payment-partial','payment','PARTIAL','Thanh toán một phần'),('payment-paid','payment','PAID','Đã thanh toán');

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY, code TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL, country TEXT, contact TEXT,
  email TEXT, phone TEXT, address TEXT, service_group TEXT, note TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT REFERENCES users(id), updated_by TEXT REFERENCES users(id)
);

CREATE TABLE order_headers (
  id TEXT PRIMARY KEY, business_key TEXT NOT NULL UNIQUE, request_no TEXT, order_no TEXT, title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id)
);
CREATE TABLE order_parts (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES order_headers(id), part_key TEXT NOT NULL,
  tech_code TEXT, request_no TEXT, order_no TEXT, part_no TEXT, part_name TEXT, title TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id), plan_type TEXT REFERENCES catalog_entries(id),
  stage_id INTEGER NOT NULL REFERENCES procurement_stages(id), order_type_id TEXT REFERENCES catalog_entries(id),
  material_type_id TEXT REFERENCES catalog_entries(id), note TEXT,
  source_ref TEXT UNIQUE, revision INTEGER NOT NULL DEFAULT 1, deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(order_id,part_key)
);
CREATE INDEX order_parts_owner ON order_parts(owner_id,deleted_at,updated_at);
CREATE INDEX order_parts_stage ON order_parts(stage_id,deleted_at);
CREATE INDEX order_parts_orders ON order_parts(order_no,request_no);
CREATE INDEX order_parts_tech ON order_parts(tech_code);

CREATE TABLE stage_history (
  id TEXT PRIMARY KEY, part_id TEXT NOT NULL REFERENCES order_parts(id),
  stage_id INTEGER NOT NULL REFERENCES procurement_stages(id), start_on TEXT, finish_on TEXT,
  description TEXT, note TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by TEXT NOT NULL REFERENCES users(id)
);
CREATE INDEX stage_history_part ON stage_history(part_id,created_at);

CREATE TABLE weekly_reports (
  id TEXT PRIMARY KEY, year INTEGER NOT NULL CHECK(year BETWEEN 2000 AND 2100), week INTEGER NOT NULL CHECK(week BETWEEN 1 AND 53),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(year,week)
);
CREATE TABLE weekly_report_items (
  id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES weekly_reports(id), part_id TEXT NOT NULL REFERENCES order_parts(id),
  revision INTEGER NOT NULL, stage_id INTEGER NOT NULL REFERENCES procurement_stages(id),
  snapshot TEXT NOT NULL, progress TEXT NOT NULL, obstacles TEXT, delay_reason TEXT, action_plan TEXT, expected_on TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(report_id,part_id,revision)
);
CREATE INDEX weekly_part ON weekly_report_items(part_id,report_id,revision DESC);

CREATE TABLE contracts (
  id TEXT PRIMARY KEY, part_id TEXT NOT NULL REFERENCES order_parts(id), number TEXT NOT NULL COLLATE NOCASE,
  signed_on TEXT, supplier_id TEXT REFERENCES suppliers(id), value_vnd INTEGER CHECK(value_vnd >= 0),
  delivery_terms TEXT, expected_on TEXT, delivered_on TEXT,
  acceptance TEXT NOT NULL DEFAULT 'PENDING' CHECK(acceptance IN ('PENDING','ACCEPTED')),
  payment TEXT NOT NULL DEFAULT 'PENDING' CHECK(payment IN ('PENDING','PARTIAL','PAID')), note TEXT,
  revision INTEGER NOT NULL DEFAULT 1, deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(part_id,number)
);
CREATE INDEX contracts_dates ON contracts(signed_on,expected_on,deleted_at);
CREATE TABLE deliveries (
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES contracts(id), installment INTEGER NOT NULL CHECK(installment>0),
  expected_on TEXT, delivered_on TEXT, note TEXT, revision INTEGER NOT NULL DEFAULT 1, deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(contract_id,installment)
);
CREATE INDEX deliveries_dates ON deliveries(expected_on,delivered_on,deleted_at);

CREATE TABLE attachments (
  id TEXT PRIMARY KEY, part_id TEXT NOT NULL REFERENCES order_parts(id),
  weekly_item_id TEXT REFERENCES weekly_report_items(id), stage_item_id TEXT REFERENCES stage_history(id),
  object_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_by TEXT NOT NULL REFERENCES users(id), deleted_at TEXT,
  CHECK(weekly_item_id IS NULL OR stage_item_id IS NULL)
);
CREATE INDEX attachments_part ON attachments(part_id,deleted_at);
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), event TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT,
  before_json TEXT, after_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX audit_by_entity ON audit_logs(entity,entity_id,created_at);
CREATE INDEX audit_by_date ON audit_logs(created_at);
CREATE TABLE email_logs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), recipients_json TEXT NOT NULL,
  subject TEXT NOT NULL, outcome TEXT NOT NULL, graph_request_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX email_user ON email_logs(user_id,created_at);
CREATE TABLE outlook_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id), mailbox TEXT NOT NULL, encrypted_tokens TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), session_hash TEXT NOT NULL REFERENCES user_sessions(token_hash) ON DELETE CASCADE,
  verifier TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE system_settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT REFERENCES users(id)
);
INSERT INTO system_settings(key,value) VALUES
('name','Hệ thống quản lý đơn hàng mua sắm'),('organization','Nhà máy Hóa chất'),('logo',''),
('report_year',''),('report_week',''),('warn_days','7');
CREATE TABLE import_jobs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  mode TEXT NOT NULL, rows_json TEXT NOT NULL, expires_at INTEGER NOT NULL, committed_at TEXT
);
