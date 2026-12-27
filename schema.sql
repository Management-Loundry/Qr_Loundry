CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, price INTEGER, unit TEXT DEFAULT 'kg', active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(code TEXT PRIMARY KEY, name TEXT, phone TEXT, address TEXT, note TEXT, items TEXT, total INTEGER, status TEXT, history TEXT, created INTEGER, fee INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY AUTOINCREMENT, sub TEXT UNIQUE);

-- Akun staf dan sesi login untuk akses multi-perangkat
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','admin','cashier')),
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires);

CREATE TABLE IF NOT EXISTS rate_limits(k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, amount INTEGER NOT NULL, d TEXT NOT NULL, created INTEGER NOT NULL);

-- Create tables required by the existing online shop without modifying existing records.
CREATE TABLE IF NOT EXISTS shop_products(id integer primary key autoincrement,name text not null,cat text,price integer not null,cost integer default 0,stock integer not null default 0 check(stock>=0),barcode text,img text,active integer default 1);
CREATE TABLE IF NOT EXISTS shop_orders(code text primary key,src text,name text,phone text,address text,items text,total integer,ongkir integer,courier text,pay text,status text,created integer);
CREATE TABLE IF NOT EXISTS shop_img(id text primary key,data text);

-- V07 marketplace (additive migration; legacy tables unchanged).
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
