import {test,expect} from '@playwright/test';

test('mesaj görünümü ve DM modülü: güvenli DOM, yeniden eşitleme yarışı ve yinelenen ID',async({page})=>{
  await page.goto('/gizlilik.html');
  const result=await page.evaluate(async()=>{
    document.body.innerHTML='<input id="message-search"><div id="messages"></div><div id="reply-banner"></div><input id="message"><input id="dm-search"><div id="dm-messages"></div><h2 id="dm-title"></h2><p id="dm-error"></p><dialog id="dm-dialog"><button id="dm-close"></button></dialog><form id="dm-form"><input id="dm-input"></form>';
    const {messageView}=await import('/message-view.js'),{directMessages}=await import('/direct-messages.js');
    const $=id=>document.getElementById(id),node=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
    const handlers={},pending=[];
    const socket={on:(name,handler)=>handlers[name]=handler,timeout:()=>({emitWithAck:()=>new Promise(resolve=>pending.push(resolve))})};
    const chat=messageView({$,node,avatar:()=>node('span'),personName:name=>node('strong','',name),socket,toast:()=>{},username:'Reader',read:()=>({room:'one',state:{servers:[]},serverId:'community',admin:false})});
    const unsafe='<img src=x onerror="window.unsafeQuote=true">';
    chat.add({id:'reply',room:'one',name:'Writer',body:'answer',time:1,reply_to:'parent',reply_name:'Writer',reply_body:unsafe});
    const quote=$('messages').querySelector('blockquote');
    const safe=quote.textContent.includes(unsafe)&&quote.querySelector('img')===null&&!window.unsafeQuote;
    $('message-search').value='Yanıtla';chat.filter();const controlsExcluded=$('messages').querySelector('.message').hidden;
    $('message-search').value='';chat.filter();
    chat.changed({id:'parent',body:null});const deleted=quote.textContent==='Mesaj silindi';
    const dm=directMessages({$,node,socket,username:'Reader',toast:()=>{}}),opening=dm.open('Writer');
    const live={id:'two',sender:'Writer',recipient:'Reader',body:'live'};handlers.directMessage(live);
    pending.shift()({messages:[{id:'one',sender:'Writer',recipient:'Reader',body:unsafe},live]});await opening;
    const initial=$('dm-messages').children.length;
    const sync=dm.resync();handlers.directMessage({id:'three',sender:'Writer',recipient:'Reader',body:'during-sync'});
    pending.shift()({messages:[live]});await sync;
    const synced=[...$('dm-messages').children].map(row=>row.dataset.messageId);
    const stale=dm.resync(),switched=dm.open('Other');pending.shift()({messages:[{id:'stale',sender:'Writer',body:'wrong conversation'}]});await stale;
    pending.shift()({messages:[{id:'other',sender:'Other',body:'correct'}]});await switched;
    return {safe,deleted,controlsExcluded,initial,synced,ids:[...$('dm-messages').children].map(row=>row.dataset.messageId),injected:!!document.querySelector('#dm-messages img')};
  });
  expect(result).toEqual({safe:true,deleted:true,controlsExcluded:true,initial:2,synced:['two','three'],ids:['other'],injected:false});
});
