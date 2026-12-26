import { test } from "node:test";
import assert from "node:assert/strict";
import { TOTP } from "otpauth";
import { createApp } from "../server.js";
test("hesap bütçesi büyük/küçük harfi birleştirir; 2FA kurulumunda kod yalnızca bir kez doğrulanır", async t => {
  const app = await createApp(":memory:");
  await new Promise(resolve => app.server.listen(0,"127.0.0.1",resolve));
  t.after(() => app.io.close());
  const url = "http://127.0.0.1:" + app.server.address().port;
  let cookie = "", now = Date.now(); t.mock.method(Date,"now",()=>now);
  async function call(action, password="123456", name="BudgetUser", code="") {
    const r=await fetch(url+"/api/account/"+action,{method:"POST",headers:{Origin:url,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({name,password,code})});
    if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
    await r.json();return r;
  }
  assert.equal((await call("signup")).status,200);
  assert.equal((await call("logout")).status,200);
  for(let i=0;i<5;i++)assert.equal((await call("login","wrong",i%2?"budgetuser":"BUDGETUSER")).status,400);
  assert.equal((await call("login")).status,429);
  for(let i=0;i<35;i++)assert.equal((await call("me")).status,200);
  now+=31000;
  assert.equal((await call("login")).status,200);
  assert.equal((await call("setup")).status,200);
  let calls=0; t.mock.method(TOTP.prototype,"validate",()=>calls++===0?0:null);
  assert.equal((await call("enable","123456","BudgetUser","123456")).status,200);
  assert.equal(calls,1);
});
