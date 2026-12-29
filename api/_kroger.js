// Shared Kroger API access. Runs only on the server: the client ID and secret come from
// Vercel environment variables and are never sent to a browser.
"use strict";
const BASE="https://api.kroger.com/v1/";
const configured=()=>!!(process.env.KROGER_CLIENT_ID&&process.env.KROGER_CLIENT_SECRET);
let token=null,expires=0,pending=null;
async function requestToken(){
  const auth=Buffer.from(process.env.KROGER_CLIENT_ID.trim()+":"+process.env.KROGER_CLIENT_SECRET.trim()).toString("base64");
  const res=await fetch(BASE+"connect/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Authorization:"Basic "+auth},body:"grant_type=client_credentials&scope=product.compact",signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error("Kroger sign-in failed: "+res.status);
  const body=await res.json();
  if(!body.access_token)throw Error("Kroger sign-in returned no token");
  token=body.access_token;expires=Date.now()+(Number(body.expires_in)||1800)*1000-60000;
  return token;
}
function getToken(){
  if(token&&Date.now()<expires)return Promise.resolve(token);
  // Several items are looked up at once; they share one sign-in.
  if(!pending)pending=requestToken().finally(()=>{pending=null});
  return pending;
}
async function kroger(path,params){
  const url=BASE+path+"?"+new URLSearchParams(params);
  for(let attempt=0;;attempt++){
    const used=await getToken();
    const res=await fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+used},signal:AbortSignal.timeout(8000)});
    if(res.status===401&&attempt===0){if(token===used)token=null;continue}
    if(!res.ok)throw Error("Kroger "+path+" failed: "+res.status);
    return res.json();
  }
}
// Other websites cannot spend LISTNIVO's daily Kroger allowance from their visitors' browsers.
const sameSite=req=>{const site=req.headers["sec-fetch-site"];return !site||site==="same-origin"};
function reply(res,status,body,cache="no-store"){
  res.statusCode=status;
  res.setHeader("Content-Type","application/json; charset=utf-8");
  // Browsers never keep the answer; only Vercel's CDN may, when "cache" says so.
  res.setHeader("Cache-Control","no-store");
  if(cache!=="no-store")res.setHeader("Vercel-CDN-Cache-Control",cache);
  res.end(JSON.stringify(body));
}
const query=req=>new URL(req.url,"http://localhost").searchParams;
module.exports={configured,kroger,sameSite,reply,query};
