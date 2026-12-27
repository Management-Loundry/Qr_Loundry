-- V07: additions only. The existing laundry and shop tables are not altered.
CREATE TABLE IF NOT EXISTS market_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('seller','courier')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','rejected')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  mutation_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_accounts_role_status ON market_accounts(role,status,created_at,id);
CREATE TABLE IF NOT EXISTS market_stores (
  id TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL UNIQUE REFERENCES market_accounts(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  region TEXT NOT NULL,
  address TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mutation_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS market_couriers (
  account_id TEXT PRIMARY KEY REFERENCES market_accounts(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  region TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 0 CHECK(available IN (0,1)),
  mutation_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS market_sessions (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('superadmin','seller','courier')),
  account_id TEXT REFERENCES market_accounts(id) ON DELETE CASCADE,
  account_revision INTEGER,
  root_tag TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK((role='superadmin' AND account_id IS NULL AND account_revision IS NULL AND root_tag IS NOT NULL)
     OR (role IN ('seller','courier') AND account_id IS NOT NULL AND account_revision IS NOT NULL AND root_tag IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_market_sessions_expiry ON market_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_market_sessions_account ON market_sessions(account_id);
CREATE TABLE IF NOT EXISTS market_rate_limits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS market_fee_policies (
  scope TEXT PRIMARY KEY,
  store_id TEXT UNIQUE REFERENCES market_stores(id),
  mode TEXT NOT NULL CHECK(mode IN ('commission','shipping','combined')),
  commission_bps INTEGER NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000),
  shipping_fee INTEGER NOT NULL CHECK(shipping_fee BETWEEN 0 AND 1000000000),
  courier_fee INTEGER NOT NULL CHECK(courier_fee BETWEEN 0 AND shipping_fee),
  revision INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  mutation_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK((scope='global' AND store_id IS NULL) OR (store_id IS NOT NULL AND scope=store_id)),
  CHECK(mode!='shipping' OR commission_bps=0),
  CHECK(mode!='commission' OR shipping_fee=courier_fee)
);
CREATE TABLE IF NOT EXISTS market_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK(actor_role IN ('superadmin','seller','courier')),
  actor_id TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_audit_time ON market_audit(created_at DESC,id);
