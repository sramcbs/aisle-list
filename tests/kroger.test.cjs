// Kroger lookups with made-up answers. No network, no keys.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const k=require("../api/_kroger.js"),stores=require("../api/stores.js"),stock=require("../api/stock.js");
const product=(description,stockLevel,aisle,extra={})=>({description,brand:"Kroger",categories:["Food"],aisleLocations:aisle?[aisle]:[],items:[{...(stockLevel?{inventory:{stockLevel}}:{}),fulfillment:{instore:true}}],...extra});
function call(handler,{method="POST",body,headers={}}={}){
 return new Promise(done=>{const res={headers:{},setHeader(a,b){this.headers[a]=b},end(t){done({status:this.statusCode,body:JSON.parse(t),headers:this.headers})}};
  handler({method,body,headers:{"content-type":"application/json","sec-fetch-site":"same-origin",...headers}},res)});
}
async function withKroger(answer,fn){
 const old=global.fetch,calls=[];process.env.KROGER_CLIENT_ID="id";process.env.KROGER_CLIENT_SECRET="very-secret";k.reset();
 global.fetch=async(url,opt)=>{calls.push({url:String(url),opt});if(String(url).endsWith("/token"))return Response.json({access_token:"T",expires_in:1800});return answer(new URL(url),opt)};
 try{return await fn(calls)}finally{global.fetch=old;delete process.env.KROGER_CLIENT_ID;delete process.env.KROGER_CLIENT_SECRET;k.reset()}
}
test("quantities and packaging are left out of the search",()=>{
 for(const [a,b] of Object.entries({"2 lbs of ground beef (lean)":"ground beef","Jar of marinara":"marinara","a dozen eggs":"eggs","can opener":"can opener","1% milk":"1% milk","AA batteries":"AA batteries","x":""}))assert.equal(k.searchTerm(a),b,a);
 assert.ok(k.searchTerm("one two three four five six seven eight nine ten words here").split(" ").length<=8);
});
test("marks repeat only what Kroger said",()=>{
 const a={description:"Aisle 12",number:"12"};
 assert.deepEqual(k.summarize([product("Whole Milk","HIGH",a)],"milk"),{stock:"in",aisle:{n:"12"}});
 assert.deepEqual(k.summarize([product("Whole Milk","LOW",a)],"milk"),{stock:"low",aisle:{n:"12"}});
 assert.deepEqual(k.summarize([product("Whole Milk","TEMPORARILY_OUT_OF_STOCK")],"milk"),{stock:"out"});
 assert.deepEqual(k.summarize([product("Whole Milk",null,a)],"milk"),{aisle:{n:"12"}},"no stock level, no stock mark");
 assert.equal(k.summarize([product("Whole Milk",null)],"milk"),null);
 assert.equal(k.summarize([product("Whole Milk","TEMPORARILY_OUT_OF_STOCK"),product("Skim Milk",null)],"milk"),null,"one unknown means we can't say out");
 assert.deepEqual(k.summarize([product("Whole Milk","TEMPORARILY_OUT_OF_STOCK",a),product("Skim Milk","HIGH",{description:"DAIRY"})],"milk"),{stock:"in",aisle:{d:"DAIRY"}},"aisle belongs to the product in stock");
 assert.equal(k.summarize([product("Toy Car Tires","HIGH",a)],"wiper blades"),null,"an unrelated product is ignored");
 assert.equal(k.summarize([product("Milk","HIGH",a,{items:[{inventory:{stockLevel:"HIGH"},fulfillment:{instore:false}}]})],"milk"),null,"not sold in this store");
 assert.ok(k.fits(product("Fresh Strawberries"),"strawberry"));assert.ok(k.fits(product("Roma Tomato"),"tomatoes"));assert.ok(k.fits(product("Large White Eggs"),"egg"));for(const x of ["Eggplant","Eggnog"])assert.ok(!k.fits(product(x),"eggs"),x);
});
test("stores: nearest first, groceries only, body only",async()=>withKroger(()=>Response.json({data:[
  {locationId:"70300022",chain:"RALPHS",name:"Ralphs - Far",address:{addressLine1:"2 B St",city:"LA"},geolocation:{latitude:34.2,longitude:-118.4}},
  {locationId:"70300011",chain:"RALPHS",name:"Ralphs - Near",address:{addressLine1:"1 A St",city:"LA"},geolocation:{latitude:34.151,longitude:-118.45}},
  {locationId:"70300033",chain:"FRED MEYER JEWELERS",name:"Fred Meyer Jewelers",address:{},geolocation:{latitude:34.15,longitude:-118.45}}]}),async calls=>{
 const r=await call(stores,{body:{lat:34.15,lng:-118.45}});
 assert.equal(r.status,200);assert.deepEqual(r.body.stores.map(s=>s.name),["Ralphs - Near","Ralphs - Far"]);assert.equal(r.body.stores[0].miles,0.1);
 assert.equal(r.headers["Cache-Control"],"no-store");assert.ok(!JSON.stringify(r).includes("very-secret"));
 for(const body of [undefined,{},{lat:"34",lng:1},{lat:91,lng:0},{lat:NaN,lng:0}])assert.equal((await call(stores,{body})).status,400);
 assert.equal((await call(stores,{body:{lat:34,lng:-118},headers:{"sec-fetch-site":"cross-site"}})).status,400,"other sites can't use it");
}));
test("stock: answers in order, one failed item stays blank, sign-in is reused",async()=>withKroger(url=>{
  const term=url.searchParams.get("filter.term");assert.equal(url.searchParams.get("filter.locationId"),"70300011");
  if(term==="bread")return new Response("",{status:500});
  return Response.json({data:term==="milk"?[product("Milk","HIGH",{description:"Aisle 3"})]:[]});
 },async calls=>{
 const r=await call(stock,{body:{store:"70300011",items:["Bread","2 gallons milk","zzz"]}});
 assert.deepEqual(r.body.items,[null,{stock:"in",aisle:{n:"3"}},null]);
 assert.equal(calls.filter(c=>c.url.endsWith("/token")).length,1);
 for(const body of [{store:"../x",items:["a"]},{store:"70300011",items:[]},{store:"70300011",items:Array(21).fill("a")},{store:"70300011",items:[1]}])assert.equal((await call(stock,{body})).status,400);
 let last;for(let i=0;i<25;i++)last=await call(stock,{body:{store:"70300011",items:Array(20).fill("zzz")}});
 assert.equal(last.status,429,"one visitor can't use up the day's searches");
}));
test("Kroger down or keys missing: quiet refusal",async()=>{
 await withKroger(()=>new Response("",{status:503}),async()=>{const e=console.error;console.error=()=>{};try{assert.equal((await call(stock,{body:{store:"70300011",items:["milk"]}})).status,502);assert.equal((await call(stores,{body:{lat:1,lng:1}})).status,502)}finally{console.error=e}});
 assert.equal((await call(stores,{method:"GET"})).status,404);assert.equal((await call(stock,{body:{}})).status,404);
});
test("the secret and Kroger's address never reach the page",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(!/KROGER_|api\.kroger\.com/.test(html));
 const cfg=fs.readFileSync(path.join(__dirname,"../vercel.json"),"utf8");assert.match(cfg,/geolocation=\(self\)/);assert.match(cfg,/kroger\.test\.cjs/);
});
test("items are looked up only when their English meaning is clear",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b));
 const make=l=>{const a=new Function("localStorage",cut("const CATS=","const $=id")+cut("const SPANISH_ONLY","// Shows aisle and stock from the nearest")+";return {searchable,applyPack}")({getItem:()=>null,setItem(){}});if(l)assert.ok(a.applyPack(l,JSON.parse(fs.readFileSync(path.join(__dirname,"../lang/"+l+".json"),"utf8"))));return a.searchable};
 const en=make(),es=make("es"),ko=make("ko"),de=make("de");
 for(const x of ["pan","milk","Jalapeño","2 lbs ground beef"])assert.ok(en(x),x);for(const x of ["leche","x"])assert.ok(!en(x),x);
 for(const x of ["Pan","pan integral"])assert.ok(!es(x),"bread, not a frying pan: "+x);assert.ok(es("milk"));
 assert.ok(!ko("우유"));assert.ok(!de("Gift"));
});
test("visitors outside the United States are never asked for location",async()=>withKroger(()=>Response.json({data:[]}),async()=>{
 assert.equal((await call(stores,{method:"GET",headers:{"x-vercel-ip-country":"MX"}})).status,404);
 assert.equal((await call(stores,{method:"GET",headers:{"x-vercel-ip-country":"US"}})).status,200);
}));
