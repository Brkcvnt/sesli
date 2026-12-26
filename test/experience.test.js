import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {cleanAvatar} from '../images.js';
import {sharePolicy} from '../public/share-policy.js';
import {mentioned} from '../public/message-indicators.js';

test('WebP avatar 128×128 yeniden kodlanır, EXIF ve ek içerik silinir; sahte biçim reddedilir',async()=>{
  const image=await sharp({create:{width:256,height:192,channels:3,background:'blue'}}).webp().withMetadata({exif:{IFD0:{Artist:'PRIVATE'}}}).toBuffer();
  const value=await cleanAvatar('data:image/webp;base64,'+Buffer.concat([image,Buffer.from('PRIVATE-TRAILER')]).toString('base64'));
  const bytes=Buffer.from(value.split(',')[1],'base64'),meta=await sharp(bytes).metadata();
  assert.equal(meta.format,'webp');assert.equal(meta.width,128);assert.equal(meta.height,128);assert.equal(meta.exif,undefined);assert.equal(bytes.includes(Buffer.from('PRIVATE')),false);
  await assert.rejects(cleanAvatar('data:image/png;base64,'+image.toString('base64')));
  await assert.rejects(cleanAvatar('data:image/webp;base64,'+Buffer.from('RIFFxxxxWEBPbroken').toString('base64')));
  await assert.rejects(cleanAvatar('data:image/svg+xml;base64,PHN2Zz4='));
  assert.equal(await cleanAvatar(''),'');
});

test('yayın bitrate/FPS sınırı ve izleyicisiz duraklatma müzakereyi bozmadan uygulanır',async()=>{
  let height=720,fps=30;
  const track={enabled:true},writes=[],sender={track:{},getParameters:()=>({encodings:[{}]}),setParameters:async p=>writes.push(p.encodings[0])};
  const peer={sender,pc:{signalingState:'stable'}},peers=new Map([['one',peer]]),errors=[];
  const refresh=sharePolicy(peers,()=>track,()=>({height,fps}),e=>errors.push(e));
  const flush=()=>new Promise(r=>setImmediate(r));
  refresh();await flush();assert.deepEqual(writes.at(-1),{active:true,maxBitrate:1800000,maxFramerate:30});
  peer.remoteWatching=false;refresh();await flush();assert.equal(track.enabled,false);assert.equal(writes.at(-1).active,false);
  height=1080;fps=60;peer.remoteWatching=true;refresh();await flush();assert.equal(track.enabled,true);assert.equal(writes.at(-1).maxBitrate,6000000);assert.equal(writes.at(-1).maxFramerate,60);
  peers.clear();refresh();assert.equal(track.enabled,false);assert.deepEqual(errors,[]);
});

test('bahsetme tam kullanıcı adını Unicode sınırlarıyla eşler',()=>{
  assert.equal(mentioned('Merhaba @Çağrı!','Çağrı'),true);
  assert.equal(mentioned('@Alice123','Alice'),false);
  assert.equal(mentioned('mail@Alice','Alice'),false);
  assert.equal(mentioned('@a.b','a.b'),true);
  assert.equal(mentioned('@aXb','a.b'),false);
});
