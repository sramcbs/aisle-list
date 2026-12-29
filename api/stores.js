"use strict";
const k=require("./_kroger.js");
// GET says whether store stock is switched on. POST {lat,lng} lists the nearest stores.
module.exports=async(req,res)=>{
  const country=req.headers["x-vercel-ip-country"];
  if(!k.configured()||country&&country!=="US")return k.send(res,404,{});
  if(req.method==="GET")return k.send(res,200,{on:true});
  if(req.method!=="POST")return k.send(res,405,{});
  const b=k.body(req),lat=b?.lat,lng=b?.lng;
  if(typeof lat!=="number"||typeof lng!=="number"||!(Math.abs(lat)<=90)||!(Math.abs(lng)<=180))return k.send(res,400,{});
  if(!k.allow(req,1,30))return k.send(res,429,{});
  try{k.send(res,200,{stores:await k.findStores(lat,lng)})}
  catch(e){console.error("stores:",e.message);k.send(res,502,{})}
};
