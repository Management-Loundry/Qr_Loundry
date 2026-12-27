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
