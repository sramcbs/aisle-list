"use strict";
const k=require("./_kroger.js");
// POST {store,items:["milk",...]} answers in the same order: {stock,aisle} or null when Kroger gives nothing.
module.exports=async(req,res)=>{
  if(!k.configured())return k.send(res,404,{});
  if(req.method!=="POST")return k.send(res,405,{});
  const b=k.body(req),items=b?.items;
  if(!b||!/^[A-Za-z0-9]{8}$/.test(b.store)||!Array.isArray(items)||!items.length||items.length>20||!items.every(x=>typeof x==="string"&&x.length<=160))return k.send(res,400,{});
  if(!k.allow(req,items.length,400))return k.send(res,429,{});
  try{k.send(res,200,{items:await k.findItems(b.store,items)})}
  catch(e){console.error("stock:",e.message);k.send(res,502,{})}
};
