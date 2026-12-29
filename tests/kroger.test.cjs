// Store stock: the server functions (against a stand-in Kroger) and the page's item lookups.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8"),html=read("index.html");
const logic=html.slice(html.indexOf("const CATS="),html.indexOf("const $=id"));
const page=(lang)=>new Function("localStorage","navigator",logic+";return {storeTerm,applyPack,milesBetween}")({getItem:()=>null,setItem(){}},{languages:[lang]});
const product=(description,stockLevel,aisle,more={})=>({description,brand:"Kroger",categories:["Food"],aisleLocations:aisle?[{description:aisle,number:"1"}]:[],items:[{inventory:stockLevel?{stockLevel}:undefined,fulfillment:{instore:true},...more}]});
async function call(file,url,headers={},method="GET"){
 const out={headers:{}};await require("../api/"+file)({url,headers,method},{setHeader:(k,v)=>out.headers[k]=v,end:b=>{out.text=b;out.body=JSON.parse(b)},set statusCode(v){out.status=v}});return out;
}
const pick=require("../api/stock.js").pick;
test("stock: level and aisle come through; anything Kroger leaves out is left out",()=>{
 assert.deepEqual(pick("milk",[product("Kroger 2% Milk","HIGH","AISLE 12")]),{s:"in",a:"12"});
 assert.deepEqual(pick("bananas",[product("Fresh Banana - Each","LOW","PRODUCE")]),{s:"low",a:"Produce"});
 assert.deepEqual(pick("AA batteries",[product("Duracell AA Battery","TEMPORARILY_OUT_OF_STOCK")]),{s:"out"});
 assert.deepEqual(pick("milk",[product("Milk",null,"AISLE 07")]),{a:"7"});
 assert.deepEqual(pick("milk",[]),{});assert.deepEqual(pick("milk",undefined),{});assert.deepEqual(pick("milk",[{description:"Milk"}]),{});
});
test("stock: a product that is not the item gives no mark, and any close match in stock counts",()=>{
 assert.deepEqual(pick("light bulbs",[product("Light Cream Cheese","HIGH","AISLE 1")]),{});
 assert.deepEqual(pick("milk",[product("Milk A","TEMPORARILY_OUT_OF_STOCK","AISLE 1"),product("Milk B","HIGH","AISLE 2")]),{s:"in",a:"2"});
 assert.deepEqual(pick("milk",[product("Milk","HIGH",null,{fulfillment:{instore:false,shiptohome:true}})]),{},"ship-only products are not on the shelf");
});
test("functions: off without keys or outside the US, secrets stay on the server, errors are not cached",async()=>{
 delete process.env.KROGER_CLIENT_ID;delete process.env.KROGER_CLIENT_SECRET;
 assert.deepEqual((await call("stores.js","/api/stores")).body,{on:false});assert.equal((await call("stock.js","/api/stock?store=70300001&q=milk")).status,503);
 process.env.KROGER_CLIENT_ID="test-id";process.env.KROGER_CLIENT_SECRET="test-secret";
 const calls=[],real=global.fetch;let fail=false,expired=1,replies={};
 global.fetch=async(url,o)=>{calls.push({url:String(url),o});
  if(String(url).endsWith("/token"))return Response.json({access_token:"tok",expires_in:1800});
  if(expired-->0)return new Response("{}",{status:401});
  if(fail)return new Response("{}",{status:429});
  return Response.json({data:String(url).includes("/locations?")?replies.stores:replies.products})};
 const log=console.error;console.error=()=>{};
 try{
  assert.deepEqual((await call("stores.js","/api/stores")).body,{on:true});
  assert.deepEqual((await call("stores.js","/api/stores",{"x-vercel-ip-country":"KR"})).body,{on:false});assert.equal(calls.length,0);
  const g={latitude:34.1,longitude:-118.3};
  replies.stores=[{locationId:"70300001",chain:"RALPHS",name:"Ralphs - Hollywood",address:{addressLine1:"1 Main St"},geolocation:g},{locationId:"70300002",chain:"SHELL COMPANY",name:"Shell",geolocation:g},{locationId:"bad",name:"x",geolocation:g}];
  const s=await call("stores.js","/api/stores?lat=34.10&lon=-118.33");
  assert.deepEqual(s.body.stores,[{id:"70300001",name:"Ralphs - Hollywood",street:"1 Main St",lat:34.1,lon:-118.3}]);assert.equal(s.headers["Cache-Control"],"no-store");
  assert.equal(calls.filter(c=>c.url.endsWith("/token")).length,2,"an expired sign-in is renewed once");
  replies.products=[product("Milk","HIGH","AISLE 12")];
  const k=await call("stock.js","/api/stock?store=70300001&q=milk");assert.deepEqual(k.body,{s:"in",a:"12"});assert.match(k.headers["Vercel-CDN-Cache-Control"],/max-age=1800/);
  for(const r of [s,k])assert.doesNotMatch(r.text,/test-id|test-secret|tok/);
  for(const bad of ["?store=1&q=milk","?store=70300001&q=ab","?store=70300001/x&q=milk",""])assert.equal((await call("stock.js","/api/stock"+bad)).status,400);
  assert.equal((await call("stores.js","/api/stores?lat=999&lon=1")).status,400);
  assert.equal((await call("stock.js","/api/stock?store=70300001&q=milk",{"sec-fetch-site":"cross-site"})).status,403);
  fail=true;const f=await call("stock.js","/api/stock?store=70300001&q=eggs");assert.equal(f.status,503);assert.equal(f.headers["Vercel-CDN-Cache-Control"],undefined);
 }finally{global.fetch=real;console.error=log;delete process.env.KROGER_CLIENT_ID;delete process.env.KROGER_CLIENT_SECRET}
 assert.doesNotMatch(html,/KROGER_CLIENT|api\.kroger\.com/);
});
test("items become plain search words",()=>{
 const a=page("en-US");
 for(const [t,want] of Object.entries({"2 avocados":"avocados","2 lbs of ground beef":"ground beef","Jar of marinara":"marinara","2% milk":"2% milk","Can opener":"can opener","USB-C charger":"usb-c charger","Half and half":"half and half","Crackers (big box)":"crackers","12 oz coffee":"coffee"}))assert.equal(a.storeTerm(t),want,t);
 for(const t of ["leche","우유","OJ","2"])assert.equal(a.storeTerm(t),null,t);
 const es=page("es-MX");assert.ok(es.applyPack("es",JSON.parse(read("lang/es.json"))));
 assert.equal(es.storeTerm("milk"),"milk");for(const t of ["leche","manzanas","jabón"])assert.equal(es.storeTerm(t),null,t);
 assert.ok(Math.abs(a.milesBetween({lat:34,lon:-118},{lat:35,lon:-118})-69.1)<.3);
});
