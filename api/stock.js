// GET /api/stock?store=<locationId>&q=<item> -> {s,a}
// s: "in" | "low" | "out", a: aisle number ("12") or area name ("Produce"). Either is left
// out when Kroger does not give it.
"use strict";
const {configured,kroger,sameSite,reply,query}=require("./_kroger.js");
const LEVELS={HIGH:"in",LOW:"low",TEMPORARILY_OUT_OF_STOCK:"out"};
const SMALL=new Set(["and","of","the","for","with","a","an","or"]);
function words(s){
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/['’]/g,"").split(/[^a-z0-9%]+/)
    .filter(w=>w&&!SMALL.has(w))
    .map(w=>w.length<4?w:/ies$/.test(w)?w.slice(0,-3)+"y":/(?:[sxz]|ch|sh|o)es$/.test(w)?w.slice(0,-2):/[^s]s$/.test(w)?w.slice(0,-1):w);
}
function stockOf(product){
  const item=(product.items||[])[0]||{},level=LEVELS[item.inventory&&item.inventory.stockLevel],f=item.fulfillment||{};
  // Ship-to-home only products are not on this store's shelves.
  if(level!=="out"&&(f.inStore??f.instore)===false)return null;
  return level||"";
}
function aisleOf(product){
  const a=(product.aisleLocations||[])[0];if(!a)return "";
  const name=String(a.description||"").replace(/\s+/g," ").trim(),numbered=/^aisle\s*0*(\d{1,3}[a-z]?)$/i.exec(name);
  if(numbered)return numbered[1].toUpperCase();
  if(name&&!/^aisle\b/i.test(name))return name.toLowerCase().replace(/(^|[\s/&-])([a-z])/g,(m,p,c)=>p+c.toUpperCase()).slice(0,24);
  const n=/^0*(\d{1,3}[a-z]?)$/i.exec(String(a.number||"").trim());return n&&n[1]!=="0"?n[1].toUpperCase():"";
}
function pick(term,products){
  const want=words(term);if(!want.length)return {};
  // Kroger's search is loose. A wrong aisle is worse than none, so the product has to
  // carry the item's words (all of them, or two thirds of a longer name).
  const hits=[];
  for(const p of products||[]){
    const have=new Set(words([p.description,p.brand,...(p.categories||[])].join(" ")));
    const score=want.filter(w=>have.has(w)).length/want.length;
    if(score<(want.length>2?2/3:1))continue;
    const s=stockOf(p);if(s===null)continue;
    hits.push({score,s,a:aisleOf(p)});
  }
  const top=Math.max(0,...hits.map(h=>h.score)),best=hits.filter(h=>h.score===top).slice(0,4);
  // "Milk" is available when any of the closest matches is.
  const rank=h=>({in:0,low:2,"":4,out:6})[h.s]+(h.a?0:1);
  best.sort((x,y)=>rank(x)-rank(y));
  const out={};if(best[0]&&best[0].s)out.s=best[0].s;if(best[0]&&best[0].a)out.a=best[0].a;
  return out;
}
module.exports=async(req,res)=>{
  if(req.method!=="GET")return reply(res,405,{});
  if(!sameSite(req))return reply(res,403,{});
  if(!configured())return reply(res,503,{});
  const q=query(req),store=q.get("store")||"",term=(q.get("q")||"").replace(/\s+/g," ").trim();
  if(!/^[A-Za-z0-9]{8}$/.test(store)||term.length<3||term.length>80||term.split(" ").length>8)return reply(res,400,{});
  try{
    const body=await kroger("products",{"filter.term":term,"filter.locationId":store,"filter.limit":"15"});
    // Shoppers at the same store share answers for 30 minutes, which saves Kroger's daily allowance.
    reply(res,200,pick(term,body.data),"public, max-age=1800");
  }catch(e){console.error(e.message);reply(res,503,{})}
};
module.exports.pick=pick;
