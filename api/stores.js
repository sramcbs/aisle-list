// GET /api/stores              -> {on}: whether store stock is available to this visitor
// GET /api/stores?lat=..&lon=.. -> {on,stores}: Kroger-family grocery stores nearby
"use strict";
const {configured,kroger,sameSite,reply,query}=require("./_kroger.js");
// The Locations API also lists fuel stations, jewelers and warehouses.
const NOT_GROCERY=/SHELL|JEWEL|FUEL|\bGAS\b|PHARMACY|CLINIC|WAREHOUSE|FULFILL|VITACOST|\bSPOKE\b|OFFICE/i;
const text=(x,max)=>typeof x==="string"?x.replace(/\s+/g," ").trim().slice(0,max):"";
function toStore(x){
  const id=text(x&&x.locationId,8),name=text(x&&(x.name||x.chain),60),g=(x&&x.geolocation)||{};
  if(!/^[A-Za-z0-9]{8}$/.test(id)||!name||NOT_GROCERY.test(name+" "+text(x.chain,60)))return null;
  if(!Number.isFinite(g.latitude)||!Number.isFinite(g.longitude))return null;
  return {id,name,street:text(x.address&&x.address.addressLine1,60),lat:g.latitude,lon:g.longitude};
}
module.exports=async(req,res)=>{
  if(req.method!=="GET")return reply(res,405,{});
  if(!sameSite(req))return reply(res,403,{});
  const country=req.headers["x-vercel-ip-country"];
  if(!configured()||(country&&country!=="US"))return reply(res,200,{on:false});
  const q=query(req);
  if(!q.has("lat")&&!q.has("lon"))return reply(res,200,{on:true});
  const num=k=>{const v=q.get(k);return v&&/^-?\d{1,3}(\.\d{1,8})?$/.test(v)?Number(v):NaN},lat=num("lat"),lon=num("lon");
  if(!(Math.abs(lat)<=90&&Math.abs(lon)<=180))return reply(res,400,{});
  try{
    const body=await kroger("locations",{"filter.latLong.near":lat.toFixed(2)+","+lon.toFixed(2),"filter.radiusInMiles":"15","filter.limit":"50"});
    reply(res,200,{on:true,stores:(body.data||[]).map(toStore).filter(Boolean)});
  }catch(e){console.error(e.message);reply(res,503,{})}
};
module.exports.toStore=toStore;
