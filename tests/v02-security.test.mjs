import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pbkdf2Sync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import worker from '../src/worker.js';

// Test-only D1-shaped adapter over a real, temporary SQLite database.
// Run with Node 22.13+ after npm install: node --test tests/v02-security.test.mjs
class D1 {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); }
  prepare(sql) {
    const s = this.sqlite.prepare(sql);
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async first() { return s.get(...args) ?? null; },
      async all() { return { results: s.all(...args) }; },
      async run() { return s.run(...args); }
    };
    return stmt;
  }
  async batch(stmts) {
    this.sqlite.exec('BEGIN');
    try { const r = []; for (const s of stmts) r.push(await s.run()); this.sqlite.exec('COMMIT'); return r; }
    catch (e) { this.sqlite.exec('ROLLBACK'); throw e; }
  }
  close() { this.sqlite.close(); }
}
const migrate = db => {
  const directory = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(directory).filter(x=>x.endsWith('.sql')).sort()) db.sqlite.exec(readFileSync(new URL(f, directory), 'utf8'));
};
const ctx = { waitUntil() {} };
let counter = 1;
const request = (env, path, {method='GET', body, token, ip}={}) => {
  const headers = {'content-type':'application/json','cf-connecting-ip': ip || 'test-' + (++counter)};
  if(token) headers.authorization = 'Bearer ' + token;
  return worker.fetch(new Request('https://test.invalid'+path, {method,headers,body:body === undefined ? undefined : JSON.stringify(body)}),env,ctx);
};
const status = async (env,path,opts,want) => { const r=await request(env,path,opts);assert.equal(r.status,want);return r; };
const login = async (env,username,password) => (await (await status(env,'/api/auth/login',{method:'POST',body:{username,password}},200)).json()).token;

test('V02: readiness, no bypass, real SQLite migrations, login, permissions and session lifecycle', async t => {
  const db = new D1();
  const env = {DB:db, ADMIN_PASSWORD:'TestOwner!2026', BYPASS_LOGIN:'true'};
  // Node and local workerd may permit a larger work factor than production.
  // Enforce the production WebCrypto ceiling in this test.
  const originalDeriveBits = crypto.subtle.deriveBits;
  let derivations = 0;
  crypto.subtle.deriveBits = function(algorithm, ...args) {
    if (algorithm.name === 'PBKDF2') {
      assert.ok(algorithm.iterations <= 100000, 'Worker production PBKDF2 limit');
      derivations++;
    }
    return originalDeriveBits.call(this, algorithm, ...args);
  };
  try {
    await t.test('readiness denies missing DB, missing schema, and missing owner secret',async()=>{
      await status({},'/api/health',{},503);
      const before=await status(env,'/api/health',{},503);
      assert.equal((await before.json()).schema,false);
      migrate(db);
      const ready=await status(env,'/api/health',{},200);
      assert.equal((await ready.json()).ok,true);
      await status({...env,ADMIN_PASSWORD:''},'/api/health',{},503);
    });
    await t.test('idempotent migrations preserve fake order and create all modules',async()=>{
      db.sqlite.exec("insert into orders(code,name,items,history,status,phone,address,total,created) values('DUMMY','Fiktif','[]','[]','Baru','000','Test',1000,1)");
      db.sqlite.exec("insert into services(name,price,unit) values('Fiktif',1000,'kg')");
      db.sqlite.exec("insert into shop_products(name,price,stock) values('Fiktif',1000,2)");
      migrate(db); assert.equal(db.sqlite.prepare("select name from orders where code='DUMMY'").get().name,'Fiktif');
      assert.equal(db.sqlite.prepare("select count(*) as n from shop_products").get().n,1);
    });
    await t.test('no bypass even with legacy flag, public pages still have API access',async()=>{
      for(const p of ['/api/auth/me','/api/admin/users','/api/toko/admin']) await status(env,p,{},401);
      await status(env,'/api/auth/me',{token:'bogus'},401);
      await status(env,'/api/shop',{},200);await status(env,'/api/toko',{},200);
    });
    let owner, cashier, admin, cashId;
    await t.test('owner login and role creation, incorrect password fails',async()=>{
      await status(env,'/api/auth/login',{method:'POST',body:{username:'owner',password:'wrong'}},401);
      let before = derivations;
      owner=await login(env,'owner',env.ADMIN_PASSWORD);
      assert.equal(derivations-before,1,'Owner first login must not hash twice');
      assert.match(db.sqlite.prepare("select password_hash from users where username='owner'").get().password_hash,/^pbkdf2-sha256\$100000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
      before = derivations;
      await login(env,'owner',env.ADMIN_PASSWORD);
      assert.equal(derivations-before,1,'Owner repeat login must not hash twice');
      const me=await status(env,'/api/auth/me',{token:owner},200);
      assert.equal((await me.json()).user.role,'owner'); assert.equal(me.headers.get('cache-control'),'no-store');
      for(const role of ['cashier','admin']) await status(env,'/api/admin/users',{method:'POST',token:owner,body:{username:role+'test',password:'StaffTest!2026',name:'Fiktif '+role,role}},200);
      cashier=await login(env,'cashiertest','StaffTest!2026'); admin=await login(env,'admintest','StaffTest!2026');
      cashId=db.sqlite.prepare("select id from users where username='cashiertest'").get().id;
    });
    await t.test('legacy staff login still accepts correct original 120k hash and rejects wrong password', async()=>{
      const salt = Buffer.from('00112233445566778899aabbccddeeff','hex');
      const oldPassword = 'LegacyStaff!2026';
      const oldHash = salt.toString('hex') + ':' + pbkdf2Sync(oldPassword,salt,120000,32,'sha256').toString('hex');
      db.sqlite.prepare("insert into users(username,password_hash,role,name,active,created) values(?,?,?,?,1,?)").run('legacytest',oldHash,'cashier','Fiktif lama',Date.now());
      await status(env,'/api/auth/login',{method:'POST',body:{username:'legacytest',password:'wrong'}},401);
      const legacyToken=await login(env,'legacytest',oldPassword);
      await status(env,'/api/auth/me',{token:legacyToken},200);
      assert.equal(db.sqlite.prepare("select password_hash from users where username='legacytest'").get().password_hash,oldHash);
    });
    await t.test('roles: cashier sees orders and updates status but cannot delete or edit settings; admin cannot manage users',async()=>{
      await status(env,'/api/admin/orders',{token:cashier},200);
      await status(env,'/api/toko/admin',{token:cashier},200);
      await status(env,'/api/admin/order/DUMMY/status',{token:cashier,method:'POST',body:{status:'Dicuci'}},200);
      await status(env,'/api/admin/order/DUMMY/delete',{token:cashier,method:'POST'},403);
      await status(env,'/api/admin/shop',{token:cashier,method:'POST',body:{name:'Test'}},403);
      await status(env,'/api/admin/users',{token:admin},403);
      await status(env,'/api/admin/report',{token:admin},200);
      assert.equal(db.sqlite.prepare("select status from orders where code='DUMMY'").get().status,'Dicuci');
    });
    await t.test('GET cannot change data; owner service PATCH stays compatible',async()=>{
      await status(env,'/api/admin/service/1',{token:owner},405);
      await status(env,'/api/admin/order/DUMMY/delete',{token:owner},405);
      assert.equal(db.sqlite.prepare("select active from services where id=1").get().active,1);
      await status(env,'/api/admin/service/1',{token:owner,method:'PATCH'},200);
      assert.equal(db.sqlite.prepare("select active from services where id=1").get().active,0);
      assert.equal(db.sqlite.prepare("select count(*) as n from orders where code='DUMMY'").get().n,1);
    });
    await t.test('deactivation, logout, expiry and owner password renewal invalidate sessions',async()=>{
      await status(env,'/api/admin/users/'+cashId+'/toggle',{token:owner,method:'POST'},200);
      await status(env,'/api/auth/me',{token:cashier},401);
      await status(env,'/api/auth/logout',{token:admin,method:'POST'},200);
      await status(env,'/api/auth/me',{token:admin},401);
      const another=await login(env,'admintest','StaffTest!2026');
      db.sqlite.exec("update sessions set expires=0 where user_id in (select id from users where username='admintest')");
      await status(env,'/api/auth/me',{token:another},401);
      env.ADMIN_PASSWORD='NewOwner!2026';
      await status(env,'/api/auth/login',{method:'POST',body:{username:'owner',password:'TestOwner!2026'}},401);
      const newer=await login(env,'owner',env.ADMIN_PASSWORD);
      await status(env,'/api/auth/me',{token:owner},401);
      await status(env,'/api/auth/me',{token:newer},200);
    });
    await t.test('login throttling denies repeated attempts',async()=>{
      for(let i=0;i<10;i++) await status(env,'/api/auth/login',{method:'POST',ip:'rate-test',body:{username:'owner',password:'wrong'}},401);
      await status(env,'/api/auth/login',{method:'POST',ip:'rate-test',body:{username:'owner',password:'wrong'}},429);
    });
  } finally { crypto.subtle.deriveBits=originalDeriveBits; db.close(); }
});
