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
