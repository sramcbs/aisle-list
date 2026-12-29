// Local copy of LISTNIVO with a practice Kroger: made-up stores and stock, no keys, no network.
// Run: node tests/serve.cjs [port]
"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),root=path.join(__dirname,"..");
process.env.KROGER_CLIENT_ID="practice";process.env.KROGER_CLIENT_SECRET="practice";
const STORES=[["70300011","Ralphs - Practice Plaza",34.1532,-118.4491],["70300022","Food 4 Less - Practice Blvd",34.17,-118.43],["70300033","Ralphs - Sample Square",34.2,-118.47]];
const AISLES={banana:["Produce","HIGH"],milk:["Dairy","HIGH"],bread:["Aisle 4","LOW"],coffee:["Aisle 7","TEMPORARILY_OUT_OF_STOCK"],rice:["Aisle 9","HIGH"],"olive oil":["Aisle 6","HIGH"],"paper towels":["Aisle 14","LOW"],salmon:["Seafood",null]};
global.fetch=async u=>{
 const url=new URL(u);
 if(url.pathname.endsWith("/token"))return Response.json({access_token:"practice",expires_in:1800});
 if(url.pathname.endsWith("/locations"))return Response.json({data:STORES.map(([locationId,name,latitude,longitude],i)=>({locationId,name,chain:"RALPHS",address:{addressLine1:(i+1)+"00 Example St",city:"Sampletown"},geolocation:{latitude,longitude}}))});
 const term=url.searchParams.get("filter.term").toLowerCase(),hit=Object.keys(AISLES).find(x=>term.replace(/s$/,"")===x.replace(/s$/,""));
 if(!hit)return Response.json({data:[]});
 const [description,stockLevel]=AISLES[hit];
 return Response.json({data:[{description:hit,brand:"Practice",categories:[],aisleLocations:[{description}],items:[{fulfillment:{instore:true},...(stockLevel?{inventory:{stockLevel}}:{})}]}]});
};
const headers=JSON.parse(fs.readFileSync(path.join(root,"vercel.json"),"utf8")).headers[0].headers;
const types={html:"text/html",json:"application/json",js:"text/javascript",png:"image/png",css:"text/css"};
http.createServer((req,res)=>{
 for(const h of headers)res.setHeader(h.key,h.value);
 const p=new URL(req.url,"http://x").pathname;
 if(/^\/api\/(stores|stock)$/.test(p)){let raw="";req.on("data",d=>raw+=d).on("end",()=>{try{req.body=JSON.parse(raw)}catch(e){}require(".."+p+".js")(req,res)});return}
 const file=path.join(root,p==="/"?"index.html":p.replace(/\.\./g,""));
 if(!/^\/(|index\.html|sw\.js|manifest\.json|icon\.png|lang\/\w+\.json)$/.test(p)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
 res.setHeader("Content-Type",(types[file.split(".").pop()]||"text/plain")+"; charset=utf-8");res.end(fs.readFileSync(file));
}).listen(Number(process.argv[2])||8765,"127.0.0.1",()=>console.log("ready"));
