const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const logic=html.slice(html.indexOf("const CATS="),html.indexOf("const $=id"));
function create(data={}){
  const store=new Map(Object.entries(data));
  const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const api=new Function("localStorage",logic+";return {guess,parse,normalize,mergeList,LEARN,items,writeLocal,readLocal}") (localStorage);
  return {api,store};
}
test("specific categories and plural/quantity logic",()=>{
 const {api:a}=create();
 for(const [input,expected] of Object.entries({
  "Ice cream":"Frozen","chicken broth":"Canned & jarred","green beans":"Produce","Garlic powder":"Spices & condiments",
  "frozen peas":"Frozen","2 avocados":"Produce","clams in a can":"Canned & jarred","hot dogs":"Meat & seafood",
  "peanut butter":"Pantry & baking","almond milk":"Dairy & eggs","phone charger":"Electronics"
 }))assert.equal(a.guess(input),expected,input);
});
test("mixed separators, bullets, quoted descriptions, numbers",()=>{
 const {api:a}=create();
 assert.deepEqual(a.parse('milk, eggs\nbread; cheese').map(x=>x.t),["milk","eggs","bread","cheese"]);
 assert.deepEqual(a.parse('1. Apples\n- 2 apples\n3. apples\n"beans, unsalted"\n1,000 napkins').map(x=>x.t),["Apples","2 apples","beans, unsalted","1,000 napkins"]);
});
test("copy/reimport preserves status and sections, not heading items",()=>{
 const {api:a}=create();
 const parsed=a.parse("Produce\n[ ] Bananas\n\nFrozen\n[x] Milk");
 assert.deepEqual(parsed,[{t:"Bananas",d:false,c:"Produce"},{t:"Milk",d:true,c:"Frozen"}]);
 assert.equal(a.mergeList(parsed)[1].c,"Frozen");
 assert.equal(a.mergeList(parsed)[1].d,true);
});
test("unknown and inherited keys remain visible",()=>{
 const {api:a}=create({"aisle-learn":'{"__proto__":"Other","toString":"BOGUS","constructor":"INVALID","milk":"Frozen"}'});
 for(const input of ["constructor","__proto__","toString","unknown thing"])assert.equal(a.guess(input),"Other");
 assert.equal(a.guess("milk"),"Frozen");
});
test("editing keeps checked status, stable identity and category; new item unchecked",()=>{
 const {api:a}=create();
 const old=a.mergeList(a.parse("Bananas\nMilk\nBread"));
 old[0].d=true;old[1].c="Frozen";
 const updated=a.mergeList(a.parse("Milk\nBananas\nBread\nApples"),old);
 assert.equal(updated[0].id,old[1].id);assert.equal(updated[0].c,"Frozen");
 assert.equal(updated[1].id,old[0].id);assert.equal(updated[1].d,true);
 assert.equal(updated[3].d,false);
});
test("legacy records migrate in place and damaged categories recover",()=>{
 const {api:a}=create({"aisle-list-v1":JSON.stringify([{t:"Bananas",c:"Produce",d:true},{t:"Ice cream",c:"invalid",d:false},null,{t:"__proto__",c:"???",d:false}])});
 assert.equal(a.items.length,3);assert.equal(a.items[0].d,true);assert.equal(a.items[1].c,"Frozen");
 assert.equal(a.items[2].c,"Other");assert.equal(new Set(a.items.map(x=>x.id)).size,3);
 assert.equal(create({"aisle-list-v1":"bad json"}).api.items.length,0);
});
test("storage denial is caught",()=>{
 const a=new Function("localStorage",logic+";return {items,writeLocal}")({getItem(){throw Error("denied")},setItem(){throw Error("denied")}});
 assert.deepEqual(a.items,[]);assert.doesNotThrow(()=>a.writeLocal("list",[]));
});
test("service worker only captures intended routes; offline fallback is correctly typed",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"),handlers={},saved=new Map(),deleted=[];
 const base="https://example.test/app/";
 const cache={addAll:async urls=>{for(const url of urls)saved.set(url,new Response("cached",{headers:{"content-type":"text/html"}}))},put:async(k,v)=>saved.set(k,v),match:async k=>saved.get(k)};
 let fail=false;
 const sandbox={
  self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}},
  caches:{open:async()=>cache,keys:async()=>["aisle-v5","aisle-v6","unrelated"],delete:async x=>deleted.push(x)},
  fetch:async()=>{if(fail)throw Error("offline");return new Response("network",{headers:{"content-type":"text/html"}})},
  URL,Response
 };
 vm.runInNewContext(script,sandbox);
 function lifecycle(name){let p;handlers[name]({waitUntil:x=>p=x});return p}
 function request(url,mode="navigate",method="GET"){let p;handlers.fetch({request:{url,mode,method},respondWith:x=>p=x});return p}
 await lifecycle("install");await lifecycle("activate");assert.deepEqual(deleted,["aisle-v5"]);assert.equal(saved.has(base+"thumb.png"),false);
 assert.equal(request("https://cdn.test/script.js","cors"),undefined);
 assert.equal(request(base+"missing.js","cors"),undefined);
 assert.equal(request(base,"navigate","POST"),undefined);
 assert.equal(await (await request(base)).text(),"network");
 fail=true;assert.equal(await (await request(base+"?from=home")).text(),"network");
 saved.delete(base+"icon.png");const missing=await request(base+"icon.png","no-cors");assert.equal(missing.status,503);assert.match(missing.headers.get("content-type"),/^text\/plain/);
});

 test("retired host redirects navigation and leaves unrelated caches alone",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"),handlers={},deleted=[];
 const base="https://aisle-list-six.vercel.app/";
 const sandbox={self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>{throw Error("old origin must not precache")},keys:async()=>["aisle-v5","aisle-v6","unrelated"],delete:async x=>deleted.push(x)},URL,Response};
 vm.runInNewContext(script,sandbox);
 function lifecycle(name){let p;handlers[name]({waitUntil:x=>p=x});return p}
 await lifecycle("install");await lifecycle("activate");assert.deepEqual(deleted,["aisle-v5","aisle-v6"]);
 let p;handlers.fetch({request:{url:base,mode:"navigate",method:"GET"},respondWith:x=>p=x});const response=await p;
 assert.equal(response.status,307);assert.equal(response.headers.get("location"),"https://list.marsnivo.com/");
});
test("share and social metadata point at the branded address",()=>{
 assert.match(html,/const APP_URL="https:\/\/list\.marsnivo\.com\/"/);
 assert.ok(!html.includes("aisle-list-six.vercel.app"));
 const config=JSON.parse(fs.readFileSync(path.join(__dirname,"../vercel.json"),"utf8"));
 for(const redirect of config.redirects){assert.deepEqual(redirect.has,[{type:"host",value:"aisle-list-six.vercel.app"}]);assert.equal(redirect.destination,"https://list.marsnivo.com/");assert.equal(redirect.permanent,false)}
});
