import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOTP, Secret } from 'otpauth';
import { createApp } from '../server.js';
import { openDatabase } from '../storage.js';
import { recoveryCodes, consumeRecovery } from '../recovery.js';

test('yedek kodlar tuzlu özetlenir; aynı kod eşzamanlı olarak yalnızca bir kez tüketilir', async () => {
  const db = openDatabase(':memory:');
  try {
    await db.exec('CREATE TABLE accounts(name TEXT PRIMARY KEY,secret TEXT); CREATE TABLE recovery_codes(name TEXT,salt TEXT,hash TEXT,PRIMARY KEY(name,hash));');
    await db.prepare('INSERT INTO accounts VALUES(?,?)').run('User','encrypted-secret');
    const codes = recoveryCodes(); assert.equal(codes.length,8); assert.equal(new Set(codes.map(c=>c.code)).size,8);
    for (const value of codes) { assert.notEqual(value.hash,value.code); await db.prepare('INSERT INTO recovery_codes VALUES(?,?,?)').run('User',value.salt,value.hash); }
    assert.equal(await consumeRecovery(db,'User','changed-secret',codes[0].code),false);
    assert.equal(await consumeRecovery(db,'User','encrypted-secret','wrong'),false);
    const results=await Promise.all([1,2].map(()=>consumeRecovery(db,'User','encrypted-secret',codes[0].code.toUpperCase())));
    assert.deepEqual(results.sort(),[false,true]);
    assert.equal((await db.prepare('SELECT * FROM recovery_codes').all()).length,7);
  } finally { await db.close(); }
});

test('2FA yedek kodları bir kez gösterilir; yanlış kodlar hesap bütçesine tabidir ve yeniden kullanılamaz', async t => {
  const directory=mkdtempSync(join(tmpdir(),'sesli-recovery-')), file=join(directory,'test.db');
  const app=await createApp(file), db=openDatabase(file);
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  t.after(async()=>{ await new Promise(r=>app.io.close(r));await app.closed;await db.close();rmSync(directory,{recursive:true}); });
  const url='http://127.0.0.1:'+app.server.address().port;
  let cookie='',now=Date.now();t.mock.method(Date,'now',()=>now);
  async function call(action,code='',password='123456') {
    const response=await fetch(url+'/api/account/'+action,{method:'POST',headers:{Origin:url,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({name:'BackupUser',password,code})});
    if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    return {status:response.status,body:await response.json()};
  }
  assert.equal((await call('signup')).status,200);
  const setup=await call('setup'), otp=new TOTP({secret:Secret.fromBase32(setup.body.secret)});
  const enabled=await call('enable',otp.generate());assert.equal(enabled.status,200);assert.equal(enabled.body.recoveryCodes.length,8);
  const rows=await db.prepare('SELECT * FROM recovery_codes').all();assert.equal(rows.length,8);
  for(const code of enabled.body.recoveryCodes)assert.equal(JSON.stringify(rows).includes(code),false);
  assert.equal((await call('me')).body.recoveryCodes,undefined);
  await call('logout');
  assert.equal((await call('login',enabled.body.recoveryCodes[0],'wrong')).status,400);
  for(let i=0;i<4;i++)assert.equal((await call('login','aaaaa-aaaaa-aaaaa-aaaaa')).status,400);
  assert.equal((await call('login',enabled.body.recoveryCodes[0])).status,429);
  now+=31000;
  assert.equal((await call('login',enabled.body.recoveryCodes[0])).status,200);
  await call('logout');assert.equal((await call('login',enabled.body.recoveryCodes[0])).status,400);
  assert.equal((await call('login',enabled.body.recoveryCodes[1])).status,200);
  assert.equal((await db.prepare('SELECT * FROM recovery_codes').all()).length,6);
  assert.equal((await call('disable',enabled.body.recoveryCodes[2])).status,200);
  assert.equal((await db.prepare('SELECT * FROM recovery_codes').all()).length,0);
});
