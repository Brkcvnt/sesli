import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';

async function transparentCorners(input,label,size){
  const {data,info}=await sharp(input).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,size,label);assert.equal(info.height,size,label);
  const alpha=(x,y)=>data[(y*info.width+x)*4+3];
  for(const [x,y]of [[0,0],[size-1,0],[0,size-1],[size-1,size-1]])assert.equal(alpha(x,y),0,label+' corner');
  assert.ok(alpha(Math.floor(size/2),Math.floor(size/2)) >= 240,label+' visible center');
}

test('tüm logo PNG ve ICO boyutları şeffaf köşelidir; platform kopyaları aynı kaynaktan gelir',async()=>{
  const files=[['public/logo.png',1254],['public/icon-512.png',512],['site/icon-512.png',512],['clients/linux/app/icon.png',512],['docs/images/logo.png',112],['docs/images/sesli-logo.png',112],['docs/images/sesli-logo-transparent.png',1254],['clients/android/res/drawable-nodpi/logo.png',432],...Object.entries({mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192}).map(([density,size])=>['clients/android/res/mipmap-'+density+'/ic_launcher.png',size])];
  for(const [name,size]of files)await transparentCorners(readFileSync(name),name,size);
  const ico=readFileSync('public/favicon.ico');assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),7);
  const sizes=[];
  for(let i=0;i<7;i++){const offset=6+i*16,size=ico[offset]||256,length=ico.readUInt32LE(offset+8),start=ico.readUInt32LE(offset+12);sizes.push(size);assert.ok(start+length<=ico.length);await transparentCorners(ico.subarray(start,start+length),'favicon '+size,size);}
  assert.deepEqual(sizes,[16,24,32,48,64,128,256]);
  for(const copy of ['site/icon-512.png','clients/linux/app/icon.png'])assert.deepEqual(readFileSync(copy),readFileSync('public/icon-512.png'));
  assert.deepEqual(readFileSync('site/favicon.ico'),ico);
  assert.deepEqual(readFileSync('public/logo.png'),readFileSync('docs/images/sesli-logo-transparent.png'));
});
