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
