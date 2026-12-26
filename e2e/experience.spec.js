import { test as base, expect } from '@playwright/test';
import { createApp } from '../server.js';
import { TOTP, Secret } from 'otpauth';
const test=base.extend({baseURL:async({},use)=>{
  const app=await createApp(':memory:');await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{await use('http://127.0.0.1:'+app.server.address().port);}finally{await new Promise(r=>app.io.close(r));await app.closed;}
}});
async function signup(page,url,name){
  await page.goto(url);await page.getByRole('tab',{name:'Hesap aç',exact:true}).click();await page.locator('#name-input').fill(name);await page.locator('#account-password').fill('123456');await page.getByRole('button',{name:'Hesap aç',exact:true}).click();await expect(page.locator('#connection')).toHaveText('Çevrimiçi');
}
async function socketProbe(page){
  await page.route('**/socket.io/socket.io.js',async route=>{
    const response=await route.fetch();await route.fulfill({response,body:await response.text()+'\nconst originalIo=window.io;window.io=(...args)=>(window.testSocket=originalIo(...args));'});
  });
}

test('okunmamış/bahsetme rozetleri, güvenli yanıt ve kanal/DM araması',async({browser,baseURL})=>{
  const ca=await browser.newContext(),cb=await browser.newContext();
  try{
    const a=await ca.newPage(),b=await cb.newPage(),errors=[];a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
    await socketProbe(a);await socketProbe(b);await signup(a,baseURL,'BurakFeature');await signup(b,baseURL,'MertFeature');
    await a.evaluate(()=>window.testSocket.emitWithAck('friend',{action:'request',name:'MertFeature'}));await b.evaluate(()=>window.testSocket.emitWithAck('friend',{action:'accept',name:'BurakFeature'}));
    await a.evaluate(()=>{window.notificationRequests=0;Notification.requestPermission=async()=>{window.notificationRequests++;return 'denied';};});
    expect(await a.evaluate(()=>window.notificationRequests)).toBe(0);
    await a.locator('#open-audio-settings').click();await a.locator('#profile-tab').click();await a.locator('#mention-notifications').click();await expect(a.locator('#mention-notifications')).not.toBeChecked();expect(await a.evaluate(()=>window.notificationRequests)).toBe(1);await a.locator('#close-audio-settings').click();
    await a.locator('#rooms .room').filter({hasText:/^#\s*oyun/}).click();
    await b.locator('#show-chat').click();
    const original='<img src=x onerror="window.quoteXss=1"> @BurakFeature';
    await b.locator('#message').fill(original);await b.locator('#message').press('Enter');
    await expect(a.locator('#rooms .mention-badge')).toHaveText('@ 1');
    await a.locator('#rooms .room').filter({hasText:'genel'}).click();
    await expect(a.locator('#rooms .unread-badge')).toHaveCount(0);
    const first=a.locator('#messages .message').filter({hasText:original});await first.getByRole('button',{name:'Yanıtla',exact:true}).click();
    await expect(a.locator('#reply-banner')).toContainText(original);
    await a.locator('#message').fill('Yanıt bir');await a.locator('#message').press('Enter');
    await expect(a.locator('.message-quote')).toContainText(original);
    await expect(a.locator('.message-quote img')).toHaveCount(0);expect(await a.evaluate(()=>window.quoteXss)).toBeUndefined();
    await a.locator('#message-search').fill('bulunmayan');await expect(a.locator('#messages .message:visible')).toHaveCount(0);
    await a.locator('#message-search').fill('Yanıt bir');await expect(a.locator('#messages .message:visible')).toHaveCount(1);
    await a.locator('#message-search').fill('');
    await a.evaluate(async()=>{const r=await window.testSocket.emitWithAck('directMessage',{name:'MertFeature',body:'DM arama örneği'});if(r.error)throw Error(r.error);});
    await a.locator('#show-people').click();await a.locator('#online-users').getByRole('button',{name:'MertFeature kullanıcı işlemleri',exact:true}).click();
    await a.locator('#person-dialog').getByRole('button',{name:'Mesaj at',exact:true}).click();
    await expect(a.locator('#dm-messages')).toContainText('DM arama örneği');await a.locator('#dm-search').fill('yok');await expect(a.locator('#dm-messages p:visible')).toHaveCount(0);
    expect(errors).toEqual([]);
  }finally{await ca.close();await cb.close();}
});

test('Bas-Konuş atanmış tuşu, yazma alanını ve Ctrl+M davranışını korur',async({page,context,baseURL})=>{
  await context.grantPermissions(['microphone']);await signup(page,baseURL,'PushUser');
  await page.evaluate(()=>{const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async value=>{const stream=await original(value);window.testInput=stream;return stream;};});
  await page.locator('#open-audio-settings').click();await page.locator('#push-to-talk').check();await page.locator('#push-key').click();await page.keyboard.press('v');await expect(page.locator('#push-key')).toHaveText('Tuş: KeyV');await page.locator('#close-audio-settings').click();
  await page.locator('#join-voice').click();await expect(page.locator('#leave-voice')).toBeVisible();
  const enabled=()=>page.evaluate(()=>window.testInput.getAudioTracks()[0].enabled);
  await expect.poll(enabled).toBe(false);await page.locator('body').click({position:{x:8,y:8}});await page.keyboard.down('v');await expect.poll(enabled).toBe(true);await page.keyboard.up('v');await expect.poll(enabled).toBe(false);
  await page.locator('#show-chat').click();await page.locator('#message').focus();await page.keyboard.down('v');await expect.poll(enabled).toBe(false);await page.keyboard.up('v');
  await page.locator('body').click({position:{x:8,y:8}});await page.keyboard.press('Control+m');await page.keyboard.down('v');await expect.poll(enabled).toBe(false);await page.keyboard.press('Control+m');await expect.poll(enabled).toBe(true);await page.keyboard.up('v');await expect.poll(enabled).toBe(false);
  await page.reload();await expect(page.locator('#connection')).toHaveText('Çevrimiçi');await page.locator('#open-audio-settings').click();await expect(page.locator('#push-to-talk')).toBeChecked();await expect(page.locator('#push-key')).toHaveText('Tuş: KeyV');
});

test('yeniden bağlanınca aktif kanal ve açık DM kaçan mesajları birer kez yükler',async({browser,baseURL})=>{
  const ca=await browser.newContext(),cb=await browser.newContext();
  try{
    const a=await ca.newPage(),b=await cb.newPage(),errors=[];a.on('pageerror',e=>errors.push(e.message));await socketProbe(a);await socketProbe(b);
    await signup(a,baseURL,'ReconnectA');await signup(b,baseURL,'ReconnectB');
    await a.evaluate(()=>window.testSocket.emitWithAck('friend',{action:'request',name:'ReconnectB'}));await b.evaluate(()=>window.testSocket.emitWithAck('friend',{action:'accept',name:'ReconnectA'}));
    await a.locator('#rooms .room').filter({hasText:/^#\s*oyun/}).click();await b.locator('#rooms .room').filter({hasText:/^#\s*oyun/}).click();
    await ca.setOffline(true);await a.evaluate(()=>window.testSocket.io.engine.close());await expect(a.locator('#connection')).toHaveText('Yeniden bağlanıyor…');
    await b.locator('#message').fill('Çevrimdışıyken gelen kanal mesajı');await b.locator('#message').press('Enter');await expect(b.locator('#messages')).toContainText('Çevrimdışıyken gelen kanal mesajı');
    await ca.setOffline(false);await expect(a.locator('#connection')).toHaveText('Çevrimiçi',{timeout:15000});await expect(a.locator('#room-title')).toHaveText('oyun');await expect(a.locator('#messages .message')).toHaveCount(1);
    await a.locator('#show-people').click();await a.locator('#online-users').getByRole('button',{name:'ReconnectB kullanıcı işlemleri',exact:true}).click();await a.locator('#person-dialog').getByRole('button',{name:'Mesaj at',exact:true}).click();
    await ca.setOffline(true);await a.evaluate(()=>window.testSocket.io.engine.close());await expect(a.locator('#connection')).toHaveText('Yeniden bağlanıyor…');
    await b.evaluate(async()=>{const r=await window.testSocket.emitWithAck('directMessage',{name:'ReconnectA',body:'Kaçan özel mesaj'});if(r.error)throw Error(r.error);});
    await ca.setOffline(false);await expect(a.locator('#connection')).toHaveText('Çevrimiçi',{timeout:15000});await expect(a.locator('#dm-messages p')).toHaveCount(1);await expect(a.locator('#dm-messages')).toContainText('Kaçan özel mesaj');expect(errors).toEqual([]);
  }finally{await ca.close();await cb.close();}
});


test('2FA kurulumu yedek kodları bir kez gösterir; kaydettikten sonra form sıfırlanır',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signup(page,baseURL,'RecoveryUI');await page.locator('#open-audio-settings').click();await page.locator('#account-tab').click();
  await page.locator('#account-password').fill('123456');await page.getByRole('button',{name:'İki adımlı doğrulamayı aç',exact:true}).click();
  await expect(page.locator('#feedback')).toContainText('Doğrulayıcı uygulamana');
  const secret=(await page.locator('#feedback').textContent()).match(/[A-Z2-7]+$/)[0];
  await page.locator('#account-code').fill(new TOTP({secret:Secret.fromBase32(secret)}).generate());await page.getByRole('button',{name:'Kodu doğrula',exact:true}).click();
  await expect(page.locator('#name-form pre')).toBeVisible();
  const codes=(await page.locator('#name-form pre').textContent()).split('\n');expect(codes).toHaveLength(8);expect(new Set(codes).size).toBe(8);
  await expect(page.locator('.recovery-grid span')).toHaveCount(8);
  expect(await page.locator('.recovery-grid').evaluate(grid=>getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(2);
  await page.evaluate(()=>{navigator.clipboard.writeText=async value=>{window.copiedRecovery=value;};});
  await page.getByRole('button',{name:'Tümünü Kopyala',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Kodlar kopyalandı.'})).toBeVisible();
  expect(await page.evaluate(()=>window.copiedRecovery)).toBe(codes.join('\n'));
  await page.getByRole('button',{name:'Kodları kaydettim',exact:true}).click();await expect(page.locator('#connection')).toHaveText('Çevrimiçi');
  await page.locator('#open-audio-settings').click();await page.locator('#account-tab').click();await expect(page.locator('#name-form pre')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'İki adımlı doğrulamayı kapat',exact:true})).toBeVisible();expect(errors).toEqual([]);
});
