-- Create tables required by the existing online shop without modifying existing records.
CREATE TABLE IF NOT EXISTS shop_products(id integer primary key autoincrement,name text not null,cat text,price integer not null,cost integer default 0,stock integer not null default 0 check(stock>=0),barcode text,img text,active integer default 1);
CREATE TABLE IF NOT EXISTS shop_orders(code text primary key,src text,name text,phone text,address text,items text,total integer,ongkir integer,courier text,pay text,status text,created integer);
CREATE TABLE IF NOT EXISTS shop_img(id text primary key,data text);
