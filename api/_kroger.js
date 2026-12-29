// Kroger lookups. Runs only on the server: the client secret never reaches the browser.
// Nothing about a shopper (location, items) is stored or logged here; only the app's own token is reused.
"use strict";
const BASE="https://api.kroger.com/v1";
const configured=()=>!!(process.env.KROGER_CLIENT_ID&&process.env.KROGER_CLIENT_SECRET);

let token=null,pending=null;
async function getToken(){
  if(token&&Date.now()<token.until)return token.value;
  if(!pending)pending=(async()=>{
    const basic=Buffer.from(process.env.KROGER_CLIENT_ID.trim()+":"+process.env.KROGER_CLIENT_SECRET.trim()).toString("base64");
    const res=await fetch(BASE+"/connect/oauth2/token",{method:"POST",signal:AbortSignal.timeout(6000),
      headers:{Authorization:"Basic "+basic,"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials&scope=product.compact"});
    if(!res.ok)throw Error("Kroger sign-in failed: "+res.status);
    const j=await res.json();
    token={value:j.access_token,until:Date.now()+(Number(j.expires_in)||1800)*1000-60000};
    return token.value;
  })().finally(()=>{pending=null});
  return pending;
}
async function kroger(path,params,retry=true){
  const res=await fetch(BASE+path+"?"+new URLSearchParams(params),{signal:AbortSignal.timeout(6000),headers:{Accept:"application/json",Authorization:"Bearer "+await getToken()}});
  if(res.status===401&&retry){token=null;return kroger(path,params,false)}
  if(!res.ok)throw Error("Kroger answered "+res.status);
  const j=await res.json();
  return Array.isArray(j.data)?j.data:[];
}

// ---- stores ----
function miles(a,b,c,d){
  const r=x=>x*Math.PI/180,h=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;
  return 7918*Math.asin(Math.sqrt(h));
}
// Kroger also lists places that sell no groceries.
const NOT_GROCERY=/jewel|clinic|fuel|\bgas\b|specialty|warehouse|office|distribution|pick-?up only/i;
async function findStores(lat,lng){
  const data=await kroger("/locations",{"filter.latLong.near":lat+","+lng,"filter.radiusInMiles":"15","filter.limit":"30"});
  return data.filter(l=>l&&/^[A-Za-z0-9]{8}$/.test(l.locationId)&&typeof l.name==="string"&&l.geolocation&&!NOT_GROCERY.test(l.name+" "+l.chain))
    .map(l=>({id:l.locationId,name:l.name,address:[l.address?.addressLine1,l.address?.city].filter(Boolean).join(", "),miles:Math.round(miles(lat,lng,Number(l.geolocation.latitude),Number(l.geolocation.longitude))*10)/10}))
    .filter(l=>Number.isFinite(l.miles)).sort((a,b)=>a.miles-b.miles).slice(0,8);
}

// ---- items ----
const fold=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").normalize("NFC").toLowerCase();
const UNIT="(?:x|lbs?|pounds?|oz|ounces?|kg|g|grams?|gal|gallons?|liters?|quarts?|pints?|cups?|dozen|packs?|packages?|boxes|box|bottles?|bags?|cans?|jars?|cartons?|bunch|bunches|loaf|loaves|rolls?|sticks?|heads?|cases?)";
const LEAD=new RegExp("^(?:(?:\\d+(?:[.,/]\\d+)?|a|an|one|two|three|four|five|six)\\s*(?:"+UNIT+"\\b\\.?)?\\s+(?:of\\s+)?|"+UNIT+"\\s+of\\s+)","i");
// The words to search: "2 lbs of ground beef (lean)" becomes "ground beef".
function searchTerm(text){
  let s=String(text).replace(/\([^)]*\)/g," ").replace(/[^\p{L}\p{M}\p{N}%&'\s.,/-]/gu," ").replace(/\s+/g," ").trim();
  for(let i=0;i<2;i++){const n=s.replace(LEAD,"").trim();if(!n||n===s)break;s=n}
  s=s.replace(/[.,/]+(?=\s|$)/g,"").replace(/\s+(?:x\s*)?\d+$/,"").split(" ").slice(0,8).join(" ").slice(0,60).trim();
  return s.length>=3?s:"";
}
const STOP=new Set(["and","the","for","with","of","&","or","in","a","an","n"]);
const stem=w=>w.length>4&&w.endsWith("ies")?w.slice(0,-3)+"y":w.length>4&&/(?:[sx]|ch|sh|o)es$/.test(w)?w.slice(0,-2):w.length>3&&w.endsWith("s")&&!w.endsWith("ss")?w.slice(0,-1):w;
const tokens=s=>fold(s).match(/[\p{L}\p{M}\p{N}%]+/gu)||[];
// Kroger's search is loose, so a product counts only when it carries every word the shopper wrote.
function fits(product,term){
  const have=tokens([product.brand,product.description,...(Array.isArray(product.categories)?product.categories:[])].filter(Boolean).join(" ")).map(stem);
  const want=tokens(term).filter(w=>!STOP.has(w)).map(stem);
  return want.length>0&&want.every(w=>have.some(h=>h===w||w.length>4&&h.startsWith(w)&&h.length-w.length<=3));
}
const LEVEL={HIGH:"in",LOW:"low",TEMPORARILY_OUT_OF_STOCK:"out"};
const levelOf=p=>LEVEL[p.items?.[0]?.inventory?.stockLevel]||null;
function aisleOf(p){
  const a=p.aisleLocations?.[0];if(!a)return null;
  const text=String(a.description??"").trim().slice(0,40),m=/^aisle\s+(\w{1,4})$/i.exec(text);
  if(m)return {n:m[1]};
  if(text&&!/^\d+$/.test(text))return {d:text};
  const n=String(a.number??text).trim();
  return /^\w{1,4}$/.test(n)&&n!=="0"?{n}:null;
}
// Says only what Kroger said. "Out" needs every close match to be out; an unknown level gives no mark.
function summarize(products,term){
  const close=products.filter(p=>p&&fits(p,term)&&p.items?.[0]?.fulfillment?.instore!==false).slice(0,5);
  if(!close.length)return null;
  const levels=close.map(levelOf);
  const stock=levels.includes("in")?"in":levels.includes("low")?"low":levels.every(l=>l==="out")?"out":null;
  const same=stock?close.filter((p,i)=>levels[i]===stock):close;
  const aisle=aisleOf(same.find(aisleOf)||same[0]);
  if(!stock&&!aisle)return null;
  return {...(stock?{stock}:{}),...(aisle?{aisle}:{})};
}
async function findItem(store,text){
  const term=searchTerm(text);if(!term)return null;
  return summarize(await kroger("/products",{"filter.term":term,"filter.locationId":store,"filter.limit":"15"}),term);
}
async function findItems(store,texts){
  const out=Array(texts.length).fill(null);let next=0,failed=0;
  await Promise.all(Array.from({length:Math.min(6,texts.length)},async()=>{
    while(next<texts.length){const i=next++;try{out[i]=await findItem(store,texts[i])}catch(e){failed++}}
  }));
  if(texts.length&&failed===texts.length)throw Error("Kroger lookups failed");
  return out;
}

// ---- requests ----
// Kroger allows 10,000 product searches a day for the whole app, so one visitor can't use them up.
const HOUR=3600000,used=new Map();
function allow(req,cost,limit){
  const now=Date.now(),who=String(req.headers["x-real-ip"]||req.headers["x-forwarded-for"]||"").split(",")[0].trim()+"|"+limit;
  if(used.size>5000)for(const [k,v] of used)if(now>v.until)used.delete(k);
  let u=used.get(who);if(!u||now>u.until){u={n:0,until:now+HOUR};used.set(who,u)}
  u.n+=cost;return u.n<=limit;
}
function send(res,status,body){res.statusCode=status;res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(body))}
// Only LISTNIVO's own page may ask. Location and items travel in the body, never in the address, so they stay out of web logs.
function body(req){
  const site=req.headers["sec-fetch-site"];
  if(site&&site!=="same-origin")return null;
  if(!/^application\/json\b/i.test(req.headers["content-type"]||""))return null;
  try{const b=req.body;return b&&typeof b==="object"&&!Array.isArray(b)?b:null}catch(e){return null}
}
module.exports={configured,findStores,findItems,searchTerm,fits,summarize,aisleOf,allow,send,body,reset(){token=null;used.clear()}};
