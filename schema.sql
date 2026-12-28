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

-- V08: independent customer, catalog and order tables. No legacy alterations.
CREATE TABLE IF NOT EXISTS market_customers (
 id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password_hash TEXT NOT NULL,
 name TEXT NOT NULL, phone TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS market_customer_sessions (
 token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES market_customers(id),
 expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcs_expiry ON market_customer_sessions(expires_at);
CREATE TABLE IF NOT EXISTS market_products (
 id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES market_stores(id),
 name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 100000000),
 stock INTEGER NOT NULL CHECK(stock BETWEEN 0 AND 1000000000),
 active INTEGER NOT NULL CHECK(active IN (0,1)), revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mp_store ON market_products(store_id,active,updated_at DESC,id);
CREATE TABLE IF NOT EXISTS market_product_images (
 product_id TEXT PRIMARY KEY REFERENCES market_products(id), mime TEXT NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 data TEXT NOT NULL CHECK(length(data)<=131072), updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS market_orders (
 id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES market_customers(id),
 store_id TEXT NOT NULL REFERENCES market_stores(id), store_name TEXT NOT NULL,
 idem_key TEXT NOT NULL, request_hash TEXT NOT NULL, buyer_name TEXT NOT NULL, buyer_phone TEXT NOT NULL,
 address TEXT NOT NULL, fulfillment TEXT NOT NULL CHECK(fulfillment IN ('pickup','delivery')),
 status TEXT NOT NULL CHECK(status IN ('placed','accepted','ready','completed','cancelled')),
 payment_status TEXT NOT NULL CHECK(payment_status IN ('unpaid','paid')),
 subtotal INTEGER NOT NULL CHECK(subtotal>0), commission INTEGER NOT NULL CHECK(commission>=0),
 shipping_fee INTEGER NOT NULL CHECK(shipping_fee>=0), courier_fee INTEGER NOT NULL CHECK(courier_fee>=0),
 total INTEGER NOT NULL, seller_net INTEGER NOT NULL, platform_net INTEGER NOT NULL,
 fee_scope TEXT NOT NULL, fee_revision INTEGER NOT NULL, commission_bps INTEGER NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 mutation_id TEXT NOT NULL, actor_role TEXT NOT NULL CHECK(actor_role IN ('customer','seller')), actor_id TEXT NOT NULL,
 UNIQUE(customer_id,idem_key),
 CHECK(total=subtotal+shipping_fee AND seller_net=subtotal-commission AND platform_net=commission+shipping_fee-courier_fee),
 CHECK((status='completed' AND payment_status='paid') OR (status!='completed' AND payment_status='unpaid')),
 CHECK(fulfillment!='pickup' OR (shipping_fee=0 AND courier_fee=0))
);
CREATE INDEX IF NOT EXISTS idx_mo_customer ON market_orders(customer_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS idx_mo_store ON market_orders(store_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS market_order_items (
 order_id TEXT NOT NULL REFERENCES market_orders(id), product_id TEXT NOT NULL REFERENCES market_products(id),
 name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),
 product_revision INTEGER NOT NULL, PRIMARY KEY(order_id,product_id)
);
CREATE TABLE IF NOT EXISTS market_order_events (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES market_orders(id), status TEXT NOT NULL,
 actor_role TEXT NOT NULL CHECK(actor_role IN ('customer','seller')), actor_id TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moe_order ON market_order_events(order_id,created_at);
CREATE TRIGGER IF NOT EXISTS market_order_fee_guard BEFORE INSERT ON market_orders BEGIN
 SELECT CASE WHEN NOT EXISTS (
 SELECT 1 FROM market_stores s JOIN market_accounts a ON a.id=s.owner_account_id
 JOIN market_fee_policies f ON f.scope=NEW.fee_scope
 WHERE s.id=NEW.store_id AND a.role='seller' AND a.status='active'
 AND f.active=1 AND f.revision=NEW.fee_revision AND f.commission_bps=NEW.commission_bps
 AND NEW.commission=CAST((NEW.subtotal*f.commission_bps+5000)/10000 AS INTEGER)
 AND NEW.shipping_fee=CASE WHEN NEW.fulfillment='pickup' THEN 0 ELSE f.shipping_fee END
 AND NEW.courier_fee=CASE WHEN NEW.fulfillment='pickup' THEN 0 ELSE f.courier_fee END
 AND (f.scope=NEW.store_id OR (f.scope='global' AND NOT EXISTS
 (SELECT 1 FROM market_fee_policies WHERE scope=NEW.store_id AND active=1)))
 ) THEN RAISE(ABORT,'market_fee_changed') END;
END;
CREATE TRIGGER IF NOT EXISTS market_item_guard BEFORE INSERT ON market_order_items BEGIN
 SELECT CASE WHEN NOT EXISTS (
 SELECT 1 FROM market_products p JOIN market_orders o ON o.id=NEW.order_id
 WHERE p.id=NEW.product_id AND p.store_id=o.store_id AND o.status='placed'
 AND p.active=1 AND p.stock>=NEW.quantity AND p.revision=NEW.product_revision
 AND p.price=NEW.price AND p.name=NEW.name
 ) THEN RAISE(ABORT,'market_stock_changed') END;
END;
CREATE TRIGGER IF NOT EXISTS market_item_reserve AFTER INSERT ON market_order_items BEGIN
 UPDATE market_products SET stock=stock-NEW.quantity,revision=revision+1,
 updated_at=(SELECT updated_at FROM market_orders WHERE id=NEW.order_id) WHERE id=NEW.product_id;
END;
CREATE TRIGGER IF NOT EXISTS market_order_transition BEFORE UPDATE OF status ON market_orders
 WHEN NEW.status!=OLD.status BEGIN
 SELECT CASE WHEN NOT (
 (OLD.status='placed' AND NEW.status IN ('accepted','cancelled')) OR
 (OLD.status='accepted' AND NEW.status IN ('ready','cancelled')) OR
 (OLD.status='ready' AND NEW.status IN ('completed','cancelled'))
 ) THEN RAISE(ABORT,'market_status_changed') END;
END;
CREATE TRIGGER IF NOT EXISTS market_order_restock AFTER UPDATE OF status ON market_orders
 WHEN OLD.status!='cancelled' AND NEW.status='cancelled' BEGIN
 UPDATE market_products SET stock=stock+(SELECT quantity FROM market_order_items WHERE order_id=NEW.id AND product_id=market_products.id),
 revision=revision+1,updated_at=NEW.updated_at WHERE id IN (SELECT product_id FROM market_order_items WHERE order_id=NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS market_order_event AFTER UPDATE OF status ON market_orders
 WHEN OLD.status!=NEW.status BEGIN
 INSERT INTO market_order_events(id,order_id,status,actor_role,actor_id,created_at)
 VALUES(NEW.mutation_id,NEW.id,NEW.status,NEW.actor_role,NEW.actor_id,NEW.updated_at);
END;

-- V09: independent workflow/dispatch, preserve all V08 and legacy rows.
CREATE TABLE IF NOT EXISTS v09_laundry_config (
 id INTEGER PRIMARY KEY CHECK(id=1), outlet_name TEXT NOT NULL, address TEXT NOT NULL, region TEXT NOT NULL, phone TEXT NOT NULL,
 pickup_fee INTEGER NOT NULL CHECK(pickup_fee BETWEEN 0 AND 100000000), delivery_fee INTEGER NOT NULL CHECK(delivery_fee BETWEEN 0 AND 100000000),
 pickup_courier_fee INTEGER NOT NULL CHECK(pickup_courier_fee BETWEEN 0 AND pickup_fee), delivery_courier_fee INTEGER NOT NULL CHECK(delivery_courier_fee BETWEEN 0 AND delivery_fee),
 revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v09_service_plans (
 service_id INTEGER PRIMARY KEY REFERENCES services(id) ON DELETE CASCADE,
 plan TEXT NOT NULL CHECK(plan IN ('wet','dry','iron','wash_iron','custom')),
 steps TEXT NOT NULL CHECK(json_valid(steps) AND json_array_length(steps) BETWEEN 1 AND 3),
 revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v09_laundry_workflows (
 code TEXT PRIMARY KEY REFERENCES orders(code), request_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
 steps TEXT NOT NULL CHECK(json_valid(steps) AND json_array_length(steps) BETWEEN 4 AND 9),
 step_index INTEGER NOT NULL DEFAULT 0 CHECK(step_index>=0 AND step_index<json_array_length(steps)),
 pickup INTEGER NOT NULL CHECK(pickup IN (0,1)), delivery INTEGER NOT NULL CHECK(delivery IN (0,1)),
 cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1)),
 outlet_name TEXT NOT NULL, outlet_address TEXT NOT NULL, outlet_region TEXT NOT NULL, outlet_phone TEXT NOT NULL,
 pickup_fee INTEGER NOT NULL CHECK(pickup_fee>=0), delivery_fee INTEGER NOT NULL CHECK(delivery_fee>=0),
 pickup_courier_fee INTEGER NOT NULL CHECK(pickup_courier_fee>=0), delivery_courier_fee INTEGER NOT NULL CHECK(delivery_courier_fee>=0),
 config_revision INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v09_jobs (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('laundry','marketplace')), order_ref TEXT NOT NULL,
 leg TEXT NOT NULL CHECK(leg IN ('pickup','delivery')), store_id TEXT REFERENCES market_stores(id),
 region TEXT NOT NULL, from_name TEXT NOT NULL, from_address TEXT NOT NULL, from_phone TEXT NOT NULL,
 to_name TEXT NOT NULL, to_address TEXT NOT NULL, to_phone TEXT NOT NULL,
 courier_fee INTEGER NOT NULL CHECK(courier_fee>=0), shipping_fee INTEGER NOT NULL CHECK(shipping_fee>=0), cod_due INTEGER NOT NULL CHECK(cod_due>=0),
 state TEXT NOT NULL CHECK(state IN ('waiting','open','assigned','collected','problem','delivered','cancelled')),
 courier_id TEXT REFERENCES market_accounts(id), revision INTEGER NOT NULL DEFAULT 1,
 collected_at INTEGER, delivered_at INTEGER, recipient TEXT, proof_note TEXT, cod_received INTEGER NOT NULL DEFAULT 0 CHECK(cod_received IN (0,1)),
 mutation_id TEXT NOT NULL, actor_role TEXT NOT NULL CHECK(actor_role IN ('system','courier','superadmin','owner','admin','cashier')), actor_id TEXT NOT NULL,
 event_note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 UNIQUE(kind,order_ref,leg),
 CHECK((kind='marketplace' AND leg='delivery' AND store_id IS NOT NULL) OR (kind='laundry' AND store_id IS NULL)),
 CHECK(state NOT IN ('assigned','collected','problem','delivered') OR courier_id IS NOT NULL),
 CHECK(state NOT IN ('waiting','open') OR courier_id IS NULL),
 CHECK(state NOT IN ('collected','problem','delivered') OR collected_at IS NOT NULL),
 CHECK(state!='delivered' OR (delivered_at IS NOT NULL AND length(recipient)>0)),
 CHECK(kind!='marketplace' OR state!='delivered' OR cod_received=1)
);
CREATE INDEX IF NOT EXISTS idx_v09_jobs_state ON v09_jobs(state,region,created_at,id);
CREATE INDEX IF NOT EXISTS idx_v09_jobs_courier ON v09_jobs(courier_id,state,updated_at DESC,id);
CREATE TABLE IF NOT EXISTS v09_job_events (
 id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES v09_jobs(id), state TEXT NOT NULL, courier_id TEXT,
 actor_role TEXT NOT NULL, actor_id TEXT NOT NULL, note TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_v09_job_events_job ON v09_job_events(job_id,created_at);
-- Restrict changes only for enrolled orders; old orders retain their old flow.
CREATE TRIGGER IF NOT EXISTS v09_workflow_guard BEFORE UPDATE ON v09_laundry_workflows BEGIN
 SELECT CASE WHEN OLD.cancelled=1 OR json_extract(OLD.steps,'$['||OLD.step_index||']')='Selesai'
 OR NEW.revision!=OLD.revision+1 OR NEW.steps!=OLD.steps
 OR NOT ((NEW.cancelled=0 AND NEW.step_index=OLD.step_index+1) OR (NEW.cancelled=1 AND NEW.step_index=OLD.step_index))
 THEN RAISE(ABORT,'v09_workflow_changed') END;
 SELECT CASE WHEN NEW.cancelled=1 AND EXISTS(SELECT 1 FROM v09_jobs WHERE kind='laundry' AND order_ref=OLD.code AND collected_at IS NOT NULL AND state!='delivered')
 THEN RAISE(ABORT,'v09_custody') END;
END;
CREATE TRIGGER IF NOT EXISTS v09_workflow_sync AFTER UPDATE ON v09_laundry_workflows BEGIN
 UPDATE orders SET status=CASE WHEN NEW.cancelled=1 THEN 'Dibatalkan' ELSE json_extract(NEW.steps,'$['||NEW.step_index||']') END,
 history=json_insert(history,'$[#]',json_object('s',CASE WHEN NEW.cancelled=1 THEN 'Dibatalkan' ELSE json_extract(NEW.steps,'$['||NEW.step_index||']') END,'t',NEW.updated_at))
 WHERE code=NEW.code;
 UPDATE v09_jobs SET state='open',revision=revision+1,mutation_id=lower(hex(randomblob(16))),actor_role='system',actor_id='laundry',event_note='Cucian siap',updated_at=NEW.updated_at
 WHERE kind='laundry' AND order_ref=NEW.code AND leg='delivery' AND state='waiting' AND NEW.cancelled=0 AND json_extract(NEW.steps,'$['||NEW.step_index||']')='Siap';
 UPDATE v09_jobs SET state='cancelled',revision=revision+1,mutation_id=lower(hex(randomblob(16))),actor_role='system',actor_id='laundry',event_note='Pesanan dibatalkan',updated_at=NEW.updated_at
 WHERE kind='laundry' AND order_ref=NEW.code AND state IN ('waiting','open','assigned') AND NEW.cancelled=1;
END;
CREATE TRIGGER IF NOT EXISTS v09_legacy_status_guard BEFORE UPDATE OF status ON orders
 WHEN EXISTS(SELECT 1 FROM v09_laundry_workflows WHERE code=OLD.code AND NEW.status!=CASE WHEN cancelled=1 THEN 'Dibatalkan' ELSE json_extract(steps,'$['||step_index||']') END) BEGIN
 SELECT RAISE(ABORT,'v09_workflow_required');
END;
CREATE TRIGGER IF NOT EXISTS v09_job_guard BEFORE UPDATE ON v09_jobs BEGIN
 SELECT CASE WHEN NEW.revision!=OLD.revision+1 OR NOT (
 (OLD.state='waiting' AND NEW.state IN ('open','cancelled')) OR
 (OLD.state='open' AND NEW.state IN ('assigned','cancelled')) OR
 (OLD.state='assigned' AND NEW.state IN ('open','assigned','collected','cancelled')) OR
 (OLD.state='collected' AND NEW.state IN ('delivered','problem')) OR
 (OLD.state='problem' AND NEW.state='collected')
 ) THEN RAISE(ABORT,'v09_job_changed') END;
 SELECT CASE WHEN NEW.state IN ('assigned','collected','delivered') AND NOT EXISTS
 (SELECT 1 FROM market_accounts WHERE id=NEW.courier_id AND role='courier' AND status='active')
 THEN RAISE(ABORT,'v09_courier_inactive') END;
 SELECT CASE WHEN NEW.state='assigned' AND NOT EXISTS (SELECT 1 FROM market_couriers WHERE account_id=NEW.courier_id AND available=1)
 THEN RAISE(ABORT,'v09_courier_unavailable') END;
 SELECT CASE WHEN OLD.state='assigned' AND NEW.state='collected' AND NEW.courier_id!=OLD.courier_id THEN RAISE(ABORT,'v09_custody') END;
 SELECT CASE WHEN OLD.state='collected' AND NEW.courier_id!=OLD.courier_id THEN RAISE(ABORT,'v09_custody') END;
 SELECT CASE WHEN OLD.kind='laundry' AND ((OLD.state='assigned' AND NEW.state='collected') OR (OLD.state='collected' AND NEW.state='delivered')) AND NOT EXISTS (
 SELECT 1 FROM v09_laundry_workflows w WHERE w.code=OLD.order_ref AND w.cancelled=0 AND
 json_extract(w.steps,'$['||(w.step_index+1)||']')=CASE WHEN OLD.leg='pickup' AND NEW.state='collected' THEN 'Dijemput' WHEN OLD.leg='pickup' THEN 'Diterima' WHEN NEW.state='collected' THEN 'Diantar' ELSE 'Selesai' END
 ) THEN RAISE(ABORT,'v09_workflow_changed') END;
 SELECT CASE WHEN OLD.kind='marketplace' AND ((OLD.state='assigned' AND NEW.state='collected') OR (OLD.state='collected' AND NEW.state='delivered')) AND NOT EXISTS (
 SELECT 1 FROM market_orders WHERE id=OLD.order_ref AND status='ready'
 ) THEN RAISE(ABORT,'v09_market_not_ready') END;
END;
CREATE TRIGGER IF NOT EXISTS v09_job_event AFTER UPDATE ON v09_jobs BEGIN
 INSERT INTO v09_job_events(id,job_id,state,courier_id,actor_role,actor_id,note,created_at)
 VALUES(NEW.mutation_id,NEW.id,NEW.state,NEW.courier_id,NEW.actor_role,NEW.actor_id,NEW.event_note,NEW.updated_at);
END;
CREATE TRIGGER IF NOT EXISTS v09_job_laundry_sync AFTER UPDATE ON v09_jobs
 WHEN OLD.kind='laundry' AND ((OLD.state='assigned' AND NEW.state='collected') OR (OLD.state='collected' AND NEW.state='delivered')) BEGIN
 UPDATE v09_laundry_workflows SET step_index=step_index+1,revision=revision+1,updated_at=NEW.updated_at WHERE code=NEW.order_ref;
END;
CREATE TRIGGER IF NOT EXISTS v09_market_guard BEFORE UPDATE OF status ON market_orders
 WHEN EXISTS(SELECT 1 FROM v09_jobs WHERE kind='marketplace' AND order_ref=OLD.id) BEGIN
 SELECT CASE WHEN NEW.status='completed' AND NOT EXISTS (SELECT 1 FROM v09_jobs WHERE kind='marketplace' AND order_ref=OLD.id AND state='delivered')
 THEN RAISE(ABORT,'v09_delivery_required') END;
 SELECT CASE WHEN NEW.status='cancelled' AND EXISTS (SELECT 1 FROM v09_jobs WHERE kind='marketplace' AND order_ref=OLD.id AND collected_at IS NOT NULL)
 THEN RAISE(ABORT,'v09_custody') END;
END;
CREATE TRIGGER IF NOT EXISTS v09_market_sync AFTER UPDATE OF status ON market_orders
 WHEN NEW.status!=OLD.status BEGIN
 UPDATE v09_jobs SET state='open',revision=revision+1,mutation_id=lower(hex(randomblob(16))),actor_role='system',actor_id='marketplace',event_note='Barang siap',updated_at=NEW.updated_at
 WHERE kind='marketplace' AND order_ref=NEW.id AND state='waiting' AND NEW.status='ready';
 UPDATE v09_jobs SET state='cancelled',revision=revision+1,mutation_id=lower(hex(randomblob(16))),actor_role='system',actor_id='marketplace',event_note='Pesanan dibatalkan',updated_at=NEW.updated_at
 WHERE kind='marketplace' AND order_ref=NEW.id AND state IN ('waiting','open','assigned') AND NEW.status='cancelled';
END;

CREATE TRIGGER IF NOT EXISTS v09_workflow_insert_guard BEFORE INSERT ON v09_laundry_workflows BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM v09_laundry_config WHERE id=1 AND revision=NEW.config_revision)
 OR EXISTS(SELECT 1 FROM orders o,json_each(o.items) i WHERE o.code=NEW.code AND NOT EXISTS(
 SELECT 1 FROM services s LEFT JOIN v09_service_plans p ON p.service_id=s.id
 WHERE s.id=json_extract(i.value,'$.service_id') AND s.active=1 AND s.name=json_extract(i.value,'$.name') AND s.price=json_extract(i.value,'$.price')
 AND COALESCE(p.revision,0)=json_extract(i.value,'$.plan_revision')
 )) THEN RAISE(ABORT,'v09_workflow_changed') END;
END;
CREATE TRIGGER IF NOT EXISTS v09_job_created AFTER INSERT ON v09_jobs BEGIN
 INSERT INTO v09_job_events(id,job_id,state,courier_id,actor_role,actor_id,note,created_at)
 VALUES(NEW.mutation_id,NEW.id,NEW.state,NEW.courier_id,NEW.actor_role,NEW.actor_id,'Tugas dibuat',NEW.created_at);
END;
-- V11: isolated sandbox payments and read-only COD accounting.
CREATE TABLE IF NOT EXISTS v11_sandbox_payments (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE,
 provider_order_id TEXT NOT NULL UNIQUE,
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1000 AND 10000000),
 state TEXT NOT NULL CHECK(state IN ('creating','awaiting','pending','captured','paid','failed','expired','cancelled','refund','review','unknown')),
 provider_status TEXT, transaction_id TEXT, redirect_url TEXT,
 revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_v11_sandbox_time ON v11_sandbox_payments(created_at DESC,id);
-- These are accrued figures derived from existing, terminal business records.
-- No wallet, payout, or bank balance is implied. Legacy manual delivery has no
-- attributable V09 courier; it remains an unallocated expense estimate.
CREATE VIEW IF NOT EXISTS v11_seller_entries AS
 SELECT o.id,o.store_id,s.owner_account_id,o.store_name,o.fulfillment,
 o.subtotal,o.commission,o.shipping_fee,o.courier_fee,o.total,o.seller_net,o.platform_net,
 o.commission+o.shipping_fee AS platform_due,
 CASE WHEN o.courier_fee>0 AND NOT EXISTS(SELECT 1 FROM v09_jobs j WHERE j.kind='marketplace' AND j.order_ref=o.id AND j.state='delivered') THEN o.courier_fee ELSE 0 END AS unallocated_courier_fee,
 o.updated_at AS recorded_at
 FROM market_orders o JOIN market_stores s ON s.id=o.store_id
 WHERE o.status='completed' AND o.payment_status='paid';
CREATE VIEW IF NOT EXISTS v11_courier_entries AS
 SELECT j.id,j.kind,j.order_ref,j.leg,j.courier_id,c.name AS courier_name,j.courier_fee,
 CASE WHEN j.kind='laundry' THEN 'owner_laundry' ELSE 'marketplace' END AS payer,
 CASE WHEN j.kind='laundry' OR EXISTS(SELECT 1 FROM market_orders o WHERE o.id=j.order_ref AND o.status='completed' AND o.payment_status='paid') THEN 1 ELSE 0 END AS eligible,
 j.delivered_at AS recorded_at
 FROM v09_jobs j JOIN market_couriers c ON c.account_id=j.courier_id
 WHERE j.state='delivered';
