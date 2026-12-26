import {test} from 'node:test';
import assert from 'node:assert/strict';
import {io as client} from 'socket.io-client';
import {createApp} from '../server.js';
const once=(socket,event)=>new Promise(r=>socket.once(event,r));

test('yanıtlar aynı kanala sınırlıdır; geçmiş, silinme ve özel kanal bildirimleri izolasyonu korur',async t=>{
  const app=await createApp(':memory:');await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+app.server.address().port, sockets=[];
  t.after(async()=>{sockets.forEach(s=>s.disconnect());await new Promise(r=>app.io.close(r));await app.closed;});
  async function user(name,room){
    const r=await fetch(url+'/api/account/signup',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify({name,password:'123456'})});
    const s=client(url,{transports:['websocket'],extraHeaders:{Origin:url,Cookie:r.headers.get('set-cookie').split(';')[0]},forceNew:true});sockets.push(s);await once(s,'connect');await s.emitWithAck('register',name);await s.emitWithAck('join',room);return s;
  }
  const a=await user('Writer','lounge'),b=await user('Reader','gaming');
  const notice=once(b,'messageNotice');await a.emitWithAck('message','<img src=x onerror=alert(1)> @Reader');
  const info=await notice;assert.equal(info.mention,true);assert.equal(info.body,undefined);
  const original=(await a.emitWithAck('join','lounge'))[0];
  assert.ok((await b.emitWithAck('message',{body:'cross-room',replyTo:original.id})).error);
  await b.emitWithAck('join','lounge');assert.equal((await b.emitWithAck('message',{body:'Yanıt',replyTo:original.id})).ok,true);
  const history=await b.emitWithAck('join','lounge'), reply=history.find(m=>m.body==='Yanıt');
  assert.equal(reply.reply_to,original.id);assert.equal(reply.reply_body,original.body);assert.equal(reply.author,'Reader');
  await a.emitWithAck('editMessage',{id:original.id,body:null});
  const after=await b.emitWithAck('join','lounge');assert.equal(after[0].reply_to,null);assert.equal(after[0].reply_body,null);
  let forbidden=false;b.on('messageNotice',()=>{forbidden=true;});
  assert.equal((await a.emitWithAck('channelSettings',{server:'community',id:'gaming',name:'oyun',category:'',private:true})).error,undefined);
  await a.emitWithAck('join','gaming');await new Promise(r=>setTimeout(r,510));await a.emitWithAck('message','private @Reader');
  await new Promise(r=>setTimeout(r,30));assert.equal(forbidden,false);
});
