// Cache only Aisle List's own app shell. Shopping data remains in localStorage.
const C="aisle-v8";
const assets=["index.html","manifest.json","icon.png","fonts/5.3.1/400.css","fonts/5.3.1/700.css","fonts/5.3.1/files/schibsted-grotesk-latin-400-normal.woff2","fonts/5.3.1/files/schibsted-grotesk-latin-700-normal.woff2","fonts/5.3.1/files/schibsted-grotesk-latin-ext-400-normal.woff2","fonts/5.3.1/files/schibsted-grotesk-latin-ext-700-normal.woff2"];
const base=self.registration.scope;
const home=new URL("./",base).href;
const retiredHost=new URL(base).hostname==="aisle-list-six.vercel.app";
const officialHome="https://list.marsnivo.com/";
const index=new URL("index.html",base).href;
const files=assets.map(x=>new URL(x,base).href);
const shell=[home,...files];
const ownCache=name=>/^aisle-v\d+$/.test(name);
self.addEventListener("install",e=>{
  e.waitUntil(retiredHost?self.skipWaiting():caches.open(C).then(c=>c.addAll(shell)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(x=>ownCache(x)&&(retiredHost||x!==C)).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==new URL(base).origin)return;
  const canonical=new URL(url.pathname,url.origin).href;
  const navigation=req.mode==="navigate"&&(canonical===home||canonical===index);
  // A language file is cached only after this device has asked for it.
  const pack=url.href.startsWith(base)&&/^lang\/[a-z]{2,3}\.json$/.test(url.href.slice(base.length));
  const asset=files.includes(url.href)||url.href===home||pack;
  // Retire the old origin without touching stored checklist data.
  if(retiredHost){if(navigation)e.respondWith(Promise.resolve(Response.redirect(officialHome,307)));return;}
  if(!navigation&&!asset)return;
  e.respondWith((async()=>{
    const cache=await caches.open(C);
    try{
      const res=await fetch(req);
      if(res.ok&&res.status===200&&(navigation?res.headers.get("content-type")?.includes("text/html"):true)){
        // A quota failure must never interrupt an otherwise successful request.
        try{await cache.put(navigation?home:url.href,res.clone())}catch(_){}
        return res;
      }
      if(!navigation)return res;
      return (await cache.match(home))||res;
    }catch(err){
      const saved=await cache.match(navigation?home:url.href);
      if(saved)return saved;
      return new Response("Offline: this resource is unavailable.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
    }
  })());
});
