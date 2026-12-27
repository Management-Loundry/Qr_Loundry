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
