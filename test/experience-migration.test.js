import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.js';
import {openDatabase} from '../storage.js';

test('v0.5.4 mesaj verileri ek sütun göçünde korunur ve eski sütun listeli INSERT çalışır',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'sesli-migration-')),file=join(directory,'old.db');
  let app=await createApp(file), db;
  const close=async()=>{await new Promise(r=>app.io.close(r));await app.closed;};
  try{
    await close();db=openDatabase(file);
    await db.exec('DROP TABLE recovery_codes; ALTER TABLE messages DROP COLUMN reply_to;');
    await db.prepare('INSERT INTO messages(id,room,name,author,body,time) VALUES(?,?,?,?,?,?)').run('old','lounge','OldUser','OldUser','Korunacak mesaj',1);
    await db.close();db=null;
    app=await createApp(file);db=openDatabase(file);
    const old=await db.prepare('SELECT * FROM messages WHERE id=?').get('old');
    assert.equal(old.body,'Korunacak mesaj');assert.equal(old.reply_to,null);
    assert.deepEqual(await db.prepare('SELECT * FROM recovery_codes').all(),[]);
    await db.prepare('INSERT INTO messages(id,room,name,author,body,time) VALUES(?,?,?,?,?,?)').run('new','lounge','OldUser','OldUser','Uyumlu',2);
    assert.equal((await db.prepare('SELECT * FROM messages').all()).length,2);
  }finally{if(db)await db.close();await close();rmSync(directory,{recursive:true});}
});
