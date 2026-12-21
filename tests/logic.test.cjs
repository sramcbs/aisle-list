const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const logic=html.slice(html.indexOf("const CATS="),html.indexOf("const $=id"));
// Voice splitting lives after the page helpers; tests that need it take it from there.
const voiceLogic=html.slice(html.indexOf("function spoken("),html.indexOf("function addSpoken("));
function create(data={}){
  const store=new Map(Object.entries(data));
  const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const api=new Function("localStorage",logic+";return {guess,parse,normalize,mergeList,LEARN,items,writeLocal,readLocal,ocrLines}") (localStorage);
  return {api,store};
}
test("specific categories and plural/quantity logic",()=>{
 const {api:a}=create();
 for(const [input,expected] of Object.entries({
  "Ice cream":"Frozen","chicken broth":"Canned & jarred","green beans":"Produce","Garlic powder":"Spices & condiments",
  "frozen peas":"Frozen","2 avocados":"Produce","clams in a can":"Canned & jarred","hot dogs":"Meat & seafood",
  "peanut butter":"Pantry & baking","almond milk":"Dairy & eggs","phone charger":"Electronics"
 }))assert.equal(a.guess(input),expected,input);
});
test("mixed separators, bullets, quoted descriptions, numbers",()=>{
 const {api:a}=create();
 assert.deepEqual(a.parse('milk, eggs\nbread; cheese').map(x=>x.t),["milk","eggs","bread","cheese"]);
 assert.deepEqual(a.parse('1. Apples\n- 2 apples\n3. apples\n"beans, unsalted"\n1,000 napkins').map(x=>x.t),["Apples","2 apples","beans, unsalted","1,000 napkins"]);
});
test("copy/reimport preserves status and sections, not heading items",()=>{
 const {api:a}=create();
 const parsed=a.parse("Produce\n[ ] Bananas\n\nFrozen\n[x] Milk");
 assert.deepEqual(parsed,[{t:"Bananas",d:false,c:"Produce"},{t:"Milk",d:true,c:"Frozen"}]);
 assert.equal(a.mergeList(parsed)[1].c,"Frozen");
 assert.equal(a.mergeList(parsed)[1].d,true);
});
test("unknown and inherited keys remain visible",()=>{
 const {api:a}=create({"aisle-learn":'{"__proto__":"Other","toString":"BOGUS","constructor":"INVALID","milk":"Frozen"}'});
 for(const input of ["constructor","__proto__","toString","unknown thing"])assert.equal(a.guess(input),"Other");
 assert.equal(a.guess("milk"),"Frozen");
});
test("editing keeps checked status, stable identity and category; new item unchecked",()=>{
 const {api:a}=create();
 const old=a.mergeList(a.parse("Bananas\nMilk\nBread"));
 old[0].d=true;old[1].c="Frozen";
 const updated=a.mergeList(a.parse("Milk\nBananas\nBread\nApples"),old);
 assert.equal(updated[0].id,old[1].id);assert.equal(updated[0].c,"Frozen");
 assert.equal(updated[1].id,old[0].id);assert.equal(updated[1].d,true);
 assert.equal(updated[3].d,false);
});
test("legacy records migrate in place and damaged categories recover",()=>{
 const {api:a}=create({"aisle-list-v1":JSON.stringify([{t:"Bananas",c:"Produce",d:true},{t:"Ice cream",c:"invalid",d:false},null,{t:"__proto__",c:"???",d:false}])});
 assert.equal(a.items.length,3);assert.equal(a.items[0].d,true);assert.equal(a.items[1].c,"Frozen");
 assert.equal(a.items[2].c,"Other");assert.equal(new Set(a.items.map(x=>x.id)).size,3);
 assert.equal(create({"aisle-list-v1":"bad json"}).api.items.length,0);
});
test("storage denial is caught",()=>{
 const a=new Function("localStorage",logic+";return {items,writeLocal}")({getItem(){throw Error("denied")},setItem(){throw Error("denied")}});
 assert.deepEqual(a.items,[]);assert.doesNotThrow(()=>a.writeLocal("list",[]));
});
test("service worker only captures intended routes; offline fallback is correctly typed",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"),handlers={},saved=new Map(),deleted=[];
 const base="https://example.test/app/";
 const cache={addAll:async urls=>{for(const url of urls)saved.set(url,new Response("cached",{headers:{"content-type":"text/html"}}))},put:async(k,v)=>saved.set(k,v),match:async k=>saved.get(k)};
 let fail=false;
 const sandbox={
  self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}},
  caches:{open:async()=>cache,keys:async()=>["aisle-v6","aisle-v7","aisle-v8","unrelated"],delete:async x=>deleted.push(x)},
  fetch:async()=>{if(fail)throw Error("offline");return new Response("network",{headers:{"content-type":"text/html"}})},
  URL,Response
 };
 vm.runInNewContext(script,sandbox);
 function lifecycle(name){let p;handlers[name]({waitUntil:x=>p=x});return p}
 function request(url,mode="navigate",method="GET"){let p;handlers.fetch({request:{url,mode,method},respondWith:x=>p=x});return p}
 await lifecycle("install");await lifecycle("activate");assert.deepEqual(deleted,["aisle-v6","aisle-v7"]);assert.equal(saved.has(base+"thumb.png"),false);
 assert.equal(request("https://cdn.test/script.js","cors"),undefined);
 assert.equal(request(base+"missing.js","cors"),undefined);
 assert.equal(request(base,"navigate","POST"),undefined);
 assert.equal(await (await request(base)).text(),"network");
 fail=true;assert.equal(await (await request(base+"?from=home")).text(),"network");
 saved.delete(base+"icon.png");const missing=await request(base+"icon.png","no-cors");assert.equal(missing.status,503);assert.match(missing.headers.get("content-type"),/^text\/plain/);
});

 test("retired host redirects navigation and leaves unrelated caches alone",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"),handlers={},deleted=[];
 const base="https://aisle-list-six.vercel.app/";
 const sandbox={self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>{throw Error("old origin must not precache")},keys:async()=>["aisle-v6","aisle-v7","unrelated"],delete:async x=>deleted.push(x)},URL,Response};
 vm.runInNewContext(script,sandbox);
 function lifecycle(name){let p;handlers[name]({waitUntil:x=>p=x});return p}
 await lifecycle("install");await lifecycle("activate");assert.deepEqual(deleted,["aisle-v6","aisle-v7"]);
 let p;handlers.fetch({request:{url:base,mode:"navigate",method:"GET"},respondWith:x=>p=x});const response=await p;
 assert.equal(response.status,307);assert.equal(response.headers.get("location"),"https://list.marsnivo.com/");
});
test("share and social metadata point at the branded address",()=>{
 assert.match(html,/const APP_URL="https:\/\/list\.marsnivo\.com\/"/);
 assert.ok(!html.includes("aisle-list-six.vercel.app"));
 const config=JSON.parse(fs.readFileSync(path.join(__dirname,"../vercel.json"),"utf8"));
 for(const redirect of config.redirects){assert.deepEqual(redirect.has,[{type:"host",value:"aisle-list-six.vercel.app"}]);assert.equal(redirect.destination,"https://list.marsnivo.com/");assert.equal(redirect.permanent,false)}
});

// Regression cases from spoken, typed, mixed-punctuation and quantity-heavy shopping lists.
const compoundCases=[
  [
    "orange juice eggs milk",
    [
      "orange juice",
      "eggs",
      "milk"
    ]
  ],
  [
    "almond milk oat milk whole milk",
    [
      "almond milk",
      "oat milk",
      "whole milk"
    ]
  ],
  [
    "chocolate milk milk chocolate",
    [
      "chocolate milk",
      "milk chocolate"
    ]
  ],
  [
    "apple sauce peanut butter jelly",
    [
      "apple sauce",
      "peanut butter",
      "jelly"
    ]
  ],
  [
    "salt and pepper black pepper",
    [
      "salt and pepper",
      "black pepper"
    ]
  ],
  [
    "hot dogs hot dog buns",
    [
      "hot dogs",
      "hot dog buns"
    ]
  ],
  [
    "chicken breast ground beef chicken broth",
    [
      "chicken breast",
      "ground beef",
      "chicken broth"
    ]
  ],
  [
    "frozen vegetables frozen pizza ice cream",
    [
      "frozen vegetables",
      "frozen pizza",
      "ice cream"
    ]
  ],
  [
    "coffee creamer coffee filters coffee",
    [
      "coffee creamer",
      "coffee filters",
      "coffee"
    ]
  ],
  [
    "paper towels toilet paper dish soap",
    [
      "paper towels",
      "toilet paper",
      "dish soap"
    ]
  ],
  [
    "dishwasher detergent laundry detergent dryer sheets",
    [
      "dishwasher detergent",
      "laundry detergent",
      "dryer sheets"
    ]
  ],
  [
    "dog food cat litter dog treats",
    [
      "dog food",
      "cat litter",
      "dog treats"
    ]
  ],
  [
    "fish tank water filter fish food",
    [
      "fish tank",
      "water filter",
      "fish food"
    ]
  ],
  [
    "goldfish cat lion dog ferret",
    [
      "goldfish",
      "cat",
      "lion",
      "dog",
      "ferret"
    ]
  ],
  [
    "car battery brake pads air filter",
    [
      "car battery",
      "brake pads",
      "air filter"
    ]
  ],
  [
    "motor oil oil filter washer fluid",
    [
      "motor oil",
      "oil filter",
      "washer fluid"
    ]
  ],
  [
    "phone charger usb cable screen protector",
    [
      "phone charger",
      "usb cable",
      "screen protector"
    ]
  ],
  [
    "blue jeans black socks red shirt",
    [
      "blue jeans",
      "black socks",
      "red shirt"
    ]
  ],
  [
    "vitamin c vitamin d cough drops",
    [
      "vitamin c",
      "vitamin d",
      "cough drops"
    ]
  ],
  [
    "toothpaste mouthwash dental floss",
    [
      "toothpaste",
      "mouthwash",
      "dental floss"
    ]
  ],
  [
    "tampons water ice",
    [
      "tampons",
      "water",
      "ice"
    ]
  ],
  [
    "2 pounds ground beef 1 gallon milk",
    [
      "2 pounds ground beef",
      "1 gallon milk"
    ]
  ],
  [
    "2 eggs 3 apples 5 oranges",
    [
      "2 eggs",
      "3 apples",
      "5 oranges"
    ]
  ],
  [
    "pink dog collar blue dog leash",
    [
      "pink dog collar",
      "blue dog leash"
    ]
  ],
  [
    "milk eggs bread, cheese",
    [
      "milk",
      "eggs",
      "bread",
      "cheese"
    ]
  ],
  [
    "milk eggs\nbread cheese",
    [
      "milk",
      "eggs",
      "bread",
      "cheese"
    ]
  ],
  [
    "milk eggs and bread cheese",
    [
      "milk",
      "eggs",
      "bread",
      "cheese"
    ]
  ],
  [
    "bacon bits chicken nuggets onion rings",
    [
      "bacon bits",
      "chicken nuggets",
      "onion rings"
    ]
  ],
  [
    "strawberry yogurt vanilla ice cream unsalted butter",
    [
      "strawberry yogurt",
      "vanilla ice cream",
      "unsalted butter"
    ]
  ],
  [
    "cheddar cheese cream cheese cottage cheese",
    [
      "cheddar cheese",
      "cream cheese",
      "cottage cheese"
    ]
  ],
  [
    "green apples red grapes yellow onions",
    [
      "green apples",
      "red grapes",
      "yellow onions"
    ]
  ],
  [
    "tortilla chips salsa sour cream",
    [
      "tortilla chips",
      "salsa",
      "sour cream"
    ]
  ],
  [
    "milk shampoo dog food printer paper brake pads",
    [
      "milk",
      "shampoo",
      "dog food",
      "printer paper",
      "brake pads"
    ]
  ],
  [
    "canned black beans canned corn tomato sauce",
    [
      "canned black beans",
      "canned corn",
      "tomato sauce"
    ]
  ],
  [
    "black beans green beans kidney beans",
    [
      "black beans",
      "green beans",
      "kidney beans"
    ]
  ],
  [
    "brown rice white rice jasmine rice",
    [
      "brown rice",
      "white rice",
      "jasmine rice"
    ]
  ],
  [
    "whole wheat bread white bread hamburger buns",
    [
      "whole wheat bread",
      "white bread",
      "hamburger buns"
    ]
  ],
  [
    "sparkling water bottled water coconut water",
    [
      "sparkling water",
      "bottled water",
      "coconut water"
    ]
  ],
  [
    "washing machine hose engine coolant transmission fluid",
    [
      "washing machine hose",
      "engine coolant",
      "transmission fluid"
    ]
  ],
  [
    "bicycle helmet bike lock bike pump",
    [
      "bicycle helmet",
      "bike lock",
      "bike pump"
    ]
  ],
  [
    "printer ink sticky notes index cards",
    [
      "printer ink",
      "sticky notes",
      "index cards"
    ]
  ],
  [
    "dish soap, laundry detergent, hand soap",
    [
      "dish soap",
      "laundry detergent",
      "hand soap"
    ]
  ],
  [
    "goldfish crackers cat food lion dog ferret",
    [
      "goldfish crackers",
      "cat food",
      "lion",
      "dog",
      "ferret"
    ]
  ],
  [
    "milk milk eggs",
    [
      "milk",
      "eggs"
    ]
  ],
  [
    "\"salt, unsalted\"; 1,000 napkins",
    [
      "salt, unsalted",
      "1,000 napkins"
    ]
  ],
  [
    "red wine vinegar",
    [
      "red wine vinegar"
    ]
  ],
  [
    "blueberry muffin",
    [
      "blueberry muffin"
    ]
  ],
  [
    "ramen noodles",
    [
      "ramen noodles"
    ]
  ],
  [
    "tuna salad",
    [
      "tuna salad"
    ]
  ],
  [
    "\"apple orange\"; milk",
    [
      "apple orange",
      "milk"
    ]
  ],
  [
    "milk eggs\n1. 2 apples\n- 3 oranges",
    [
      "milk",
      "eggs",
      "2 apples",
      "3 oranges"
    ]
  ],
  [
    "Produce\n[ ] Orange juice\n\nFrozen\n[x] Ice cream",
    [
      "Orange juice",
      "Ice cream"
    ]
  ],
  [
    "2% milk 2 gallons water",
    [
      "2% milk",
      "2 gallons water"
    ]
  ],
  [
    "car battery and brake pads",
    [
      "car battery",
      "brake pads"
    ]
  ],
  [
    "salt and vinegar chips cheese",
    [
      "salt and vinegar chips",
      "cheese"
    ]
  ],
  [
    "nuts and bolts",
    [
      "nuts and bolts"
    ]
  ],
  [
    "custom weird product",
    [
      "custom weird product"
    ]
  ],
  [
    "coca cola",
    [
      "coca cola"
    ]
  ],
  [
    "2 cans of tuna 3 bags of potato chips",
    [
      "2 cans of tuna",
      "3 bags of potato chips"
    ]
  ],
  [
    "fresh orange juice water",
    [
      "fresh orange juice",
      "water"
    ]
  ],
  [
    "milk, unknown widget, apples",
    [
      "milk",
      "unknown widget",
      "apples"
    ]
  ],
  [
    "frozen yogurt",
    [
      "frozen yogurt"
    ]
  ],
  [
    "1,000 napkins",
    [
      "1,000 napkins"
    ]
  ],
  [
    "mac and cheese milk",
    [
      "mac and cheese",
      "milk"
    ]
  ],
  [
    "orange juice and apples",
    [
      "orange juice",
      "apples"
    ]
  ]
];
for(const [input,expected] of compoundCases)test(`list grouping: ${input.replace(/\n/g,' / ')}`,()=>{const {api:a}=create();assert.deepEqual(a.parse(input).map(x=>x.t),expected)});

const compoundCategories=[
  [
    "orange juice",
    "Drinks"
  ],
  [
    "apple sauce",
    "Canned & jarred"
  ],
  [
    "almond milk",
    "Dairy & eggs"
  ],
  [
    "chicken broth",
    "Canned & jarred"
  ],
  [
    "chocolate milk",
    "Dairy & eggs"
  ],
  [
    "coffee creamer",
    "Dairy & eggs"
  ],
  [
    "hot dog buns",
    "Bakery & bread"
  ],
  [
    "tomato sauce",
    "Canned & jarred"
  ],
  [
    "dishwasher detergent",
    "Household"
  ],
  [
    "screen protector",
    "Electronics"
  ],
  [
    "bacon bits",
    "Meat & seafood"
  ],
  [
    "dog food",
    "Pet"
  ],
  [
    "car battery",
    "Auto"
  ],
  [
    "water filter",
    "Household"
  ],
  [
    "ice cream",
    "Frozen"
  ],
  [
    "goldfish crackers",
    "Snacks"
  ]
];
for(const [input,expected] of compoundCategories)test(`department: ${input}`,()=>{const {api:a}=create();assert.equal(a.guess(input),expected)});

const speechLogic=html.slice(html.indexOf('function spoken(t){'),html.indexOf('function addSpoken'));
const voiceCases=[
  [
    "orange juice milk eggs",
    [
      "Orange juice",
      "Milk",
      "Eggs"
    ]
  ],
  [
    "2.5 pounds ground beef 1 gallon milk",
    [
      "2.5 pounds ground beef",
      "1 gallon milk"
    ]
  ],
  [
    "1,000 napkins eggs",
    [
      "1,000 napkins",
      "Eggs"
    ]
  ],
  [
    "hot dog buns and orange juice",
    [
      "Hot dog buns",
      "Orange juice"
    ]
  ],
  [
    "salt and vinegar chips cheddar cheese",
    [
      "Salt and vinegar chips",
      "Cheddar cheese"
    ]
  ],
  [
    "tampons water ice",
    [
      "Tampons",
      "Water",
      "Ice"
    ]
  ],
  [
    "pink dog collar blue dog leash",
    [
      "Pink dog collar",
      "Blue dog leash"
    ]
  ],
  [
    "unknown widget next milk",
    [
      "Unknown widget",
      "Milk"
    ]
  ]
];
for(const [input,expected] of voiceCases)test(`voice transcript: ${input}`,()=>{const a=new Function('localStorage',logic+speechLogic+';return {voiceItems}')({getItem:()=>null,setItem:()=>{}});assert.deepEqual(a.voiceItems(input),expected)});

function adaptive(data={}){
  const store=new Map(Object.entries(data)),localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const api=new Function("localStorage",logic+speechLogic+";return {parse,guess,voiceItems,rememberPhrase,rememberCategory,undoLearning,resetLearning,PHRASES,LEARN,items}")(localStorage);
  return {api,store};
}
const names=(a,s)=>a.parse(s).map(x=>x.t);
test("learned merge overrides the parser but respects explicit separators",()=>{
 const {api:a}=adaptive();assert.equal(a.rememberPhrase("milk eggs",["milk eggs"]),true);
 assert.deepEqual(names(a,"milk eggs bread"),["milk eggs","bread"]);
 assert.deepEqual(names(a,"milk, eggs"),["milk","eggs"]);
 assert.deepEqual(a.voiceItems("milk eggs bread"),["Milk eggs","Bread"]);
});
test("learned split overrides built-in compound product and merge",()=>{
 const {api:a}=adaptive();assert.equal(a.rememberPhrase("orange juice",["orange","juice"]),true);
 assert.deepEqual(names(a,"milk orange juice eggs"),["milk","orange","juice","eggs"]);
 assert.equal(a.rememberPhrase("orange juice",["orange juice"]),true);
 assert.deepEqual(names(a,"orange juice"),["orange juice"]);assert.equal(a.undoLearning(),true);
 assert.deepEqual(names(a,"orange juice"),["orange","juice"]);
});
test("learned phrases and conjunctions work across typed and spoken lists",()=>{
 const {api:a}=adaptive();assert.equal(a.rememberPhrase("chicken and rice",["chicken and rice"]),true);
 assert.deepEqual(a.voiceItems("chicken  and  rice milk"),["Chicken and rice","Milk"]);
 assert.deepEqual(names(a,"chicken and rice milk"),["chicken and rice","milk"]);
});
test("learning survives reload with undo and reset",()=>{
 const {api:a,store}=adaptive();a.rememberPhrase("milk eggs",["milk eggs"]);a.rememberCategory("unusual product","Drinks");
 const b=adaptive(Object.fromEntries(store)).api;assert.deepEqual(names(b,"milk eggs"),["milk eggs"]);assert.equal(b.guess("unusual product"),"Drinks");assert.equal(b.undoLearning(),true);assert.equal(b.guess("unusual product"),"Other");
 b.resetLearning();assert.deepEqual(names(b,"milk eggs"),["milk","eggs"]);
});
test("learning rejects mismatched, duplicate and malformed corrections",()=>{
 const {api:a}=adaptive();assert.equal(a.rememberPhrase("milk eggs",["milk","water"]),false);assert.equal(a.rememberPhrase("milk eggs",["milk","milk"]),false);assert.equal(a.rememberPhrase("milk",["milk"]),false);assert.equal(a.rememberPhrase("milk eggs",["milk eggs","water"]),false);
 const b=adaptive({"aisle-corrections-v1":'{"phrases":{"__proto__":["hacked"],"milk eggs":["milk eggs"],"orange juice":["wrong"]},"last":{"kind":"phrase","source":"milk eggs","previous":null}}'}).api;
 assert.equal(Object.getPrototypeOf(b.PHRASES),null);assert.deepEqual(names(b,"milk eggs"),["milk eggs"]);assert.deepEqual(names(b,"orange juice"),["orange juice"]);assert.equal(b.undoLearning(),true);assert.deepEqual(names(b,"milk eggs"),["milk","eggs"]);
});
test("resetting learning leaves saved list and checked state intact",()=>{
 const saved=JSON.stringify([{id:"example1",t:"Orange juice",c:"Drinks",d:true}]);const {api:a,store}=adaptive({"aisle-list-v1":saved});
 a.rememberCategory("Orange juice","Produce");a.resetLearning();assert.equal(store.get("aisle-list-v1"),saved);assert.equal(a.items[0].d,true);assert.equal(a.items[0].c,"Drinks");
});
test("learning memory is bounded",()=>{
 const {api:a}=adaptive();for(let i=0;i<200;i++)assert.equal(a.rememberPhrase("product "+i,["product "+i]),true);
 assert.equal(a.rememberPhrase("another product",["another product"]),false);assert.equal(Object.keys(a.PHRASES).length,200);
});
test("learning undo restores prior category preference",()=>{
 const {api:a}=adaptive();a.rememberCategory("milk","Frozen");a.rememberCategory("milk","Drinks");assert.equal(a.guess("milk"),"Drinks");a.undoLearning();assert.equal(a.guess("milk"),"Frozen");
});

test("learning, help and feedback UI handlers preserve the list and require user action",async()=>{
 const script=html.slice(html.indexOf("<script>")+8,html.lastIndexOf("</script>"));
 class Node {
  constructor(){this.value="";this.textContent="";this.hidden=false;this.open=false;this.children=[];this.listeners={};this.style={};this.classList={add(){},remove(){},toggle(){}};this.parentElement={setAttribute(){}}}
  addEventListener(name,fn){this.listeners[name]=fn}
  fire(name,event={}){const e={preventDefault(){},target:this,...event};if(this.listeners[name])return this.listeners[name](e);return this["on"+name]?.(e)}
  setAttribute(){} focus(){} setCustomValidity(){} reportValidity(){} select(){}
  querySelector(){return new Node()}
  showModal(){this.open=true}
  close(){this.open=false;this.fire("close")}
  replaceChildren(){this.children=[];this.value=""}
  append(node){this.children.push(node);if(!this.value&&node.value)this.value=node.value}
 }
 const byId=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Node()]));
 const get=id=>{assert.ok(byId.has(id),"missing DOM id "+id);return byId.get(id)};
 const records=new Map(),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
 let confirmed=true,clipboard="";
 const location={hostname:"list.marsnivo.com",protocol:"https:",href:"https://list.marsnivo.com/"};
 const ctx={document:{getElementById:get,createElement:()=>new Node(),documentElement:{classList:{add(){}},scrollTop:0},activeElement:null},window:{confirm:()=>confirmed,scrollTo(){},scrollY:0},localStorage:storage,sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},location,navigator:{onLine:true,clipboard:{writeText:async x=>{clipboard=x}}},matchMedia:()=>({matches:false}),addEventListener(){},setTimeout,clearTimeout};
 vm.runInNewContext(script,ctx);
 get("input").value="milk eggs bread";get("sort").fire("click");
 let list=JSON.parse(records.get("aisle-list-v1"));assert.equal(list.length,3);
 const menu=id=>get("list").fire("click",{target:{closest:()=>({dataset:{m:id}})}});
 menu(list[0].id);get("merge-item").fire("click");get("merge-target").value=list[1].id;get("apply-correction").fire("click");
 list=JSON.parse(records.get("aisle-list-v1"));assert.deepEqual(list.map(x=>x.t),["milk eggs","bread"]);
 menu(list[0].id);get("split-item").fire("click");get("split-parts").value="milk\nwater";get("apply-correction").fire("click");assert.ok(get("correction-error").textContent);assert.deepEqual(JSON.parse(records.get("aisle-list-v1")).map(x=>x.t),["milk eggs","bread"]);
 get("split-parts").value="milk\neggs";get("apply-correction").fire("click");
 list=JSON.parse(records.get("aisle-list-v1"));assert.deepEqual(list.map(x=>x.t),["milk","eggs","bread"]);
 get("learning-open").fire("click");assert.equal(get("learning-dialog").open,true);assert.match(get("learning-count").textContent,/1 saved fix\b/);
 get("undo-learning").fire("click");assert.deepEqual(JSON.parse(records.get("aisle-corrections-v1")).phrases["milk eggs"],["milk eggs"]);
 confirmed=false;get("reset-learning").fire("click");assert.equal(Object.keys(JSON.parse(records.get("aisle-corrections-v1")).phrases).length,1);
 confirmed=true;get("reset-learning").fire("click");assert.equal(Object.keys(JSON.parse(records.get("aisle-corrections-v1")).phrases).length,0);assert.deepEqual(JSON.parse(records.get("aisle-list-v1")).map(x=>x.t),["milk","eggs","bread"]);
 get("learning-close").fire("click");get("help-open").fire("click");assert.equal(get("help-dialog").open,true);get("help-close").fire("click");assert.equal(get("help-dialog").open,false);
 get("feedback-open").fire("click");assert.equal(get("feedback-dialog").open,true);assert.equal(location.href,"https://list.marsnivo.com/");get("feedback-text").value="Specific test report only";await get("feedback-copy").fire("click");assert.equal(clipboard,"Specific test report only");assert.equal(location.href,"https://list.marsnivo.com/");
 get("feedback-form").fire("submit");assert.match(location.href,/^mailto:info@marsnivo\.com/);assert.match(location.href,/Specific%20test%20report%20only/);assert.ok(!location.href.includes("milk"));get("feedback-close").fire("click");
 get("privacy-open").fire("click");assert.equal(get("privacy-dialog").open,true);
 get("input").value="private test draft";confirmed=false;get("erase-data").fire("click");assert.ok(records.get("aisle-list-v1"));assert.equal(get("input").value,"private test draft");
 confirmed=true;get("erase-data").fire("click");for(const k of ["aisle-list-v1","aisle-learn","aisle-corrections-v1"])assert.equal(records.has(k),false);
 assert.equal(get("input").value,"");assert.match(get("privacy-status").textContent,/deleted from this browser/);assert.ok(records.has("aisle-erase-signal-v1"));get("privacy-close").fire("click");
});

test("security: unsafe markup remains escaped and malformed stored records are repaired",()=>{
 const stored={"aisle-list-v1":JSON.stringify([{id:'" onfocus="alert(1)',t:"<img src=x onerror=alert(1)>",c:"<script>",d:true},{id:"safe-1",t:'" ><svg/onload=alert(1)>',c:"Drinks",d:false}]),"aisle-learn":'{"__proto__":"Drinks","constructor":"Other","bad":"<img>"}',"aisle-corrections-v1":'{"phrases":{"__proto__":["<script>"],"milk eggs":["milk","eggs"]},"last":{"kind":"BAD"}}'};
 const a=new Function("localStorage",logic+";return {esc,parse,guess,items,LEARN,PHRASES,rememberPhrase,undoLearning}")({getItem:k=>stored[k]??null,setItem:()=>{}});
 const payloads=["<script>alert(1)</script>","<img src=x onerror=alert(1)>","<svg/onload=alert(1)>","\" autofocus onfocus=\"alert(1)","' onclick='alert(1)","<iframe srcdoc=x>","&lt;script&gt;","` ${alert(1)}"];
 for(const p of payloads)assert.ok(!/[<>"']/.test(a.esc(p)),p);
 assert.match(a.items[0].id,/^[a-z0-9-]+$/i);assert.notEqual(a.items[0].c,"<script>");assert.equal(a.items[0].d,true);assert.equal(a.items[1].id,"safe-1");
 assert.equal(Object.getPrototypeOf(a.LEARN),null);assert.equal(Object.getPrototypeOf(a.PHRASES),null);assert.equal(a.LEARN.bad,undefined);assert.equal(Object.hasOwn(a.PHRASES,"__proto__"),false);
 assert.equal(a.parse("constructor")[0].t,"constructor");assert.equal(a.undoLearning(),false);assert.equal(a.rememberPhrase("milk eggs",["milk","<script>"]),false);
});
test("security: CSP permits only the reviewed inline app script and pinned OCR assets",()=>{
 const crypto=require("node:crypto"),cfg=JSON.parse(fs.readFileSync(path.join(__dirname,"../vercel.json"),"utf8"));
 const headers=Object.fromEntries(cfg.headers[0].headers.map(h=>[h.key,h.value]));
 const script=html.slice(html.indexOf("<script>")+8,html.lastIndexOf("</script>"));
 const actual="sha256-"+crypto.createHash("sha256").update(script).digest("base64");
 assert.ok(headers["Content-Security-Policy"].includes("'"+actual+"'"),"Update CSP whenever the inline app script changes");
 assert.ok(headers["Content-Security-Policy"].includes("frame-ancestors 'none'"));
 assert.ok(headers["Content-Security-Policy"].includes("script-src-attr 'none'"));assert.ok(!headers["Content-Security-Policy"].includes("'unsafe-eval'"));
 assert.equal(headers["X-Content-Type-Options"],"nosniff");assert.equal(headers["X-Frame-Options"],"DENY");assert.equal(headers["Referrer-Policy"],"no-referrer");
 assert.match(headers["Permissions-Policy"],/microphone=\(self\)/);
 assert.match(html,/sc\.integrity=OCR_ENTRY_INTEGRITY/);assert.match(html,/sc\.crossOrigin="anonymous"/);assert.match(html,/crypto\.subtle\.digest\("SHA-384",bytes\)/);
 assert.match(html,/\/ocr\/5\.1\.1\/core\//);assert.match(html,/\/ocr\/5\.1\.1\/lang\/eng-1\.0\.0\//);assert.match(html,/workerBlobURL:false/);
});
test("security: photo worker fails closed if the downloaded bytes do not match",async()=>{
 const body=html.slice(html.indexOf('const OCR_ENTRY='),html.indexOf('if(inClaude&&window.claude&&window.claude.use){',html.indexOf('const OCR_ENTRY=')));
 let created=0;const expected="zxn+VqofFzXpH99dUb3fa4ywoSBQJPy6/6oEaJHPlblZXr53a0g1Jl6720vgSzB7";
 let digest=new Uint8Array(48);
 const sandbox={window:{crypto:{subtle:{}}},crypto:{subtle:{digest:async()=>digest}},fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}),AbortController,setTimeout,clearTimeout,btoa,Blob,URL:{createObjectURL(){created++;return "blob:verified"}},Uint8Array};
 const verify=vm.runInNewContext(body+";verifiedOCRWorker",sandbox);
 await assert.rejects(verify(),/verification failed/);assert.equal(created,0);
 digest=Uint8Array.from(Buffer.from(expected,"base64"));assert.equal(await verify(),"blob:verified");assert.equal(created,1);
});

test("first-party assets are versioned and browser policy disallows runtime third-party downloads",()=>{
 assert.match(html,/href="\/fonts\/5\.3\.1\/400\.css"/);
 assert.match(html,/href="\/fonts\/5\.3\.1\/700\.css"/);
 assert.match(html,/OCR_ENTRY="\/ocr\/5\.1\.1\/tesseract\.min\.js"/);
 assert.match(html,/OCR_WORKER="\/ocr\/5\.1\.1\/worker\.min\.js"/);
 assert.ok(!html.includes("cdn.jsdelivr.net"));assert.ok(!html.includes("fonts.googleapis.com"));
 const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,"../vercel.json"),"utf8")),csp=cfg.headers[0].headers.find(h=>h.key==="Content-Security-Policy").value;
 assert.ok(!csp.includes("https://"));assert.match(csp,/connect-src 'self' blob: data:/);
 assert.equal(cfg.outputDirectory,"dist");assert.match(cfg.buildCommand,/scripts\/build-assets\.cjs/);
 const b=fs.readFileSync(path.join(__dirname,"../scripts/build-assets.cjs"),"utf8");
 assert.equal((b.match(/"integrity": "sha512-/g)||[]).length,42);
 assert.match(b,/package integrity verification failed/);
 assert.match(b,/tesseract-core-simd-lstm\.wasm\.js/);
 const sw=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8");assert.match(sw,/fonts\/5\.3\.1\/400\.css/);
});

// ---- Regression tests for the Dec 20, 2026 browser test of list.marsnivo.com ----
function bootUI(stored={},extra={}){
 const script=html.slice(html.indexOf("<script>")+8,html.lastIndexOf("</script>"));
 const state={focused:null,confirms:[],confirmAnswer:true};
 class Node {
  constructor(id){this.id=id;this.value="";this.textContent="";this.hidden=false;this.open=false;this.disabled=false;this.checked=false;this.children=[];this.listeners={};this.style={};this.classList={add(){},remove(){},toggle(){}};this.parentElement={setAttribute(){}}}
  addEventListener(name,fn){this.listeners[name]=fn}
  fire(name,event={}){const e={preventDefault(){},target:this,...event};if(this.listeners[name])return this.listeners[name](e);return this["on"+name]?.(e)}
  setAttribute(){} setCustomValidity(){} reportValidity(){} select(){}
  focus(){state.focused=this.id}
  querySelector(){return new Node()}
  showModal(){this.open=true}
  close(){this.open=false;this.fire("close")}
  replaceChildren(){this.children=[];this.value=""}
  append(node){this.children.push(node)}
 }
 const byId=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Node(m[1])]));
 const get=id=>{assert.ok(byId.has(id),"missing DOM id "+id);return byId.get(id)};
 const records=new Map(Object.entries(stored)),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
 const timers=[];
 const ctx={document:{getElementById:get,createElement:()=>new Node(),documentElement:{classList:{add(){},remove(){}},scrollTop:0},activeElement:null,...(extra.doc||{})},
  window:{confirm:m=>{state.confirms.push(m);return state.confirmAnswer},scrollTo(){},scrollY:0,crypto:{subtle:{}}},localStorage:storage,sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},
  location:{hostname:"list.marsnivo.com",protocol:"https:",href:"https://list.marsnivo.com/"},navigator:{onLine:true,clipboard:{writeText:async()=>{}}},
  matchMedia:()=>({matches:false}),addEventListener(){},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},...extra};
 vm.runInNewContext(script,ctx);
 const saved=()=>JSON.parse(records.get("aisle-list-v1"));
 return {get,state,records,saved,timers,ctx};
}
const sortText=(ui,text)=>{ui.get("input").value=text;ui.get("sort").fire("click")};
const visibleText=ui=>ui.get("list").innerHTML.replace(/<svg[\s\S]*?<\/svg>/g,"");

test("Spanish item names sort into store sections, with or without accents",()=>{
 const {api:a}=create();
 for(const [input,expected] of Object.entries({
  "leche":"Dairy & eggs","huevos":"Dairy & eggs","queso":"Dairy & eggs","manzanas":"Produce","plátanos":"Produce","platanos":"Produce","limones":"Produce",
  "pollo":"Meat & seafood","camarones":"Meat & seafood","jamón":"Meat & seafood","arroz":"Pasta, rice & grains","frijoles":"Canned & jarred",
  "azúcar":"Pantry & baking","sal":"Spices & condiments","agua":"Drinks","helado":"Frozen","papel higiénico":"Household","jabón":"Personal care & pharmacy",
  "jabón para platos":"Household","pasta de dientes":"Personal care & pharmacy","pañales":"Baby & kids","comida para perro":"Pet","pan dulce":"Bakery & bread"
 }))assert.equal(a.guess(input),expected,input);
 // English words that share letters keep their sections.
 for(const [input,expected] of Object.entries({"salsa":"Canned & jarred","pan":"Home & kitchen","pasta":"Pasta, rice & grains","salt":"Spices & condiments"}))assert.equal(a.guess(input),expected,input);
 assert.deepEqual(a.parse("leche huevos queso").map(x=>x.t),["leche","huevos","queso"]);
});
test("compound products and shorthand land in the right section",()=>{
 const {api:a}=create();
 for(const [input,expected] of Object.entries({
  "salt and pepper":"Spices & condiments","Salt and Pepper":"Spices & condiments","mac and cheese":"Pasta, rice & grains","mac n cheese":"Pasta, rice & grains",
  "frozen mac and cheese":"Frozen","lightbulb":"Household","lightbulbs":"Household","light bulb":"Household","Light bulbs":"Household","tp":"Household","TP":"Household",
  "pepper":"Produce","cheese":"Dairy & eggs"
 }))assert.equal(a.guess(input),expected,input);
 assert.deepEqual(a.parse("salt and pepper\nmac and cheese").map(x=>x.t),["salt and pepper","mac and cheese"]);
});
test("a photo's list title is not added as an item",()=>{
 const withoutTitles=new Function("localStorage",logic+";return withoutTitles")({getItem:()=>null,setItem(){}});
 const {api:a}=create();
 const read=t=>a.parse(withoutTitles(t)).map(x=>x.t);
 assert.deepEqual(read("Shopping List\nMilk\nEggs"),["Milk","Eggs"]);
 assert.deepEqual(read("GROCERY LIST:\n- Bread\nMy shopping list\nLista de compras\nTo-do\nApples"),["Bread","Apples"]);
 // Items that only contain a title word stay.
 assert.deepEqual(read("Store bought cookies\nList of things\nShopping bags"),["Store bought cookies","List of things","Shopping bags"]);
});
test("the same item in another word order is merged, different products are not",()=>{
 const {api:a}=create();
 assert.deepEqual(a.parse("AA batteries\nbatteries AA\neggs\nEGGS").map(x=>x.t),["AA batteries","eggs"]);
 assert.deepEqual(a.parse("chocolate milk\nmilk chocolate").map(x=>x.t),["chocolate milk","milk chocolate"]);
 const ui=bootUI();sortText(ui,"AA batteries\nMilk");
 ui.get("addi").value="batteries AA";ui.get("addf").fire("submit");
 assert.deepEqual(ui.saved().map(x=>x.t),["AA batteries","Milk"]);assert.equal(ui.get("msg").textContent,"Already on your list.");
});
test("Back opens the main screen and the edit screen shows plain item names",()=>{
 const ui=bootUI();sortText(ui,"eggs\nmilk\nAA batteries");
 const list=ui.saved();list[0].d=true;ui.records.set("aisle-list-v1",JSON.stringify(list));
 const ui2=bootUI(Object.fromEntries(ui.records));
 ui2.get("back").fire("click");
 assert.equal(ui2.get("paste").hidden,false);assert.equal(ui2.get("input").value,"");assert.equal(ui2.get("sort").textContent,"Sort my list");assert.equal(ui2.get("cancel").hidden,false);
 ui2.get("cancel").fire("click");
 ui2.get("edit").fire("click");
 assert.equal(ui2.get("input").value,"eggs\nmilk\nAA batteries");assert.doesNotMatch(ui2.get("input").value,/\[/);
 assert.equal(ui2.get("sort").textContent,"Save changes");
 // Saving keeps checked status, ids and whole item names; new lines still split.
 ui2.get("input").value+="\nbread, butter";ui2.get("sort").fire("click");
 const after=ui2.saved();
 assert.deepEqual(after.map(x=>x.t),["eggs","milk","AA batteries","bread","butter"]);
 assert.equal(after[0].d,true);assert.equal(after[0].id,list[0].id);assert.equal(ui2.state.confirms.length,0);
 // An edit copy left on the input screen is not shown again by Back.
 ui2.get("edit").fire("click");ui2.get("cancel").fire("click");ui2.get("back").fire("click");
 assert.equal(ui2.get("input").value,"");assert.equal(ui2.get("sort").textContent,"Sort my list");
 // An unsorted draft is kept.
 ui2.get("cancel").fire("click");ui2.get("new").fire("click");ui2.get("input").value="draft item";ui2.get("cancel").fire("click");ui2.get("back").fire("click");
 assert.equal(ui2.get("input").value,"draft item");
});
test("items that contain commas or several product words are not re-split when the list is edited",()=>{
 const ui=bootUI();sortText(ui,'"beans, unsalted"\nmilk');
 const ids=ui.saved().map(x=>x.id);
 ui.get("edit").fire("click");assert.equal(ui.get("input").value,"beans, unsalted\nmilk");
 ui.get("sort").fire("click");
 assert.deepEqual(ui.saved().map(x=>x.t),["beans, unsalted","milk"]);assert.deepEqual(ui.saved().map(x=>x.id),ids);
});
test("status messages fade, clear on screen change, and name the button as it reads",async()=>{
 const ui=bootUI();sortText(ui,"milk");
 ui.get("addi").value="eggs";ui.get("addf").fire("submit");assert.equal(ui.get("msg").textContent,"Added 1 item.");
 const fade=ui.timers.find(t=>t.ms===8000);assert.ok(fade,"confirmation has a fade timer");fade.fn();assert.equal(ui.get("msg").textContent,"");
 ui.get("addi").value="bread";ui.get("addf").fire("submit");assert.ok(ui.get("msg").textContent);
 ui.get("edit").fire("click");assert.equal(ui.get("msg").textContent,"");
 // Photo reading while editing says Save changes, as the button does.
 const worker=Buffer.from("zxn+VqofFzXpH99dUb3fa4ywoSBQJPy6/6oEaJHPlblZXr53a0g1Jl6720vgSzB7","base64");
 const Tesseract={recognize:async()=>({data:{text:"Shopping List\nApples\nBananas"}})};
 const ui2=bootUI(Object.fromEntries(ui.records),{Tesseract,crypto:{subtle:{digest:async()=>Uint8Array.from(worker)}},fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}),AbortController,btoa,Blob,URL:{createObjectURL:()=>"blob:x",revokeObjectURL(){}}});
 ui2.ctx.window.Tesseract=Tesseract;
 ui2.get("edit").fire("click");
 await ui2.get("photo").fire("change",{target:{files:[{}],value:""}});
 assert.equal(ui2.get("live").textContent,"Added 2 items. Check them, then tap Save changes.");
 assert.match(ui2.get("input").value,/\nApples\nBananas$/);assert.doesNotMatch(ui2.get("input").value,/Shopping List/);
 // Typing clears an old status line.
 ui2.get("input").fire("input");assert.equal(ui2.get("live").textContent,"");
});
test("Privacy and learning panels open with focus on Done, not on a delete action",()=>{
 const ui=bootUI();sortText(ui,"milk");
 ui.get("privacy-open").fire("click");assert.equal(ui.get("privacy-dialog").open,true);assert.equal(ui.state.focused,"privacy-close");
 ui.get("privacy-close").fire("click");
 ui.get("learning-open").fire("click");assert.equal(ui.state.focused,"learning-close");
 assert.equal(ui.saved().length,1);
});
test("sections follow a store walk, Pet includes animals, and old Animals items move to Pet",()=>{
 const {api:a}=create();
 const order=html.slice(html.indexOf("const STORE_WALK="),html.indexOf("const order="));
 const names=new Function(logic+";return OTHER_CATEGORIES")();
 assert.deepEqual(names.slice(0,4),["Produce","Bakery & bread","Meat & seafood","Dairy & eggs"]);
 assert.equal(names.at(-1),"Other");assert.ok(!names.includes("Animals"));assert.ok(order.length>0);
 for(const w of ["goldfish","puppy","hamster","dog food"])assert.equal(a.guess(w),"Pet",w);
 const old=create({"aisle-list-v1":JSON.stringify([{id:"a1",t:"Goldfish",c:"Animals",d:true}]),"aisle-learn":'{"nemo":"Animals"}'}).api;
 assert.deepEqual(old.items,[{id:"a1",t:"Goldfish",c:"Pet",d:true}]);assert.equal(old.guess("nemo"),"Pet");
 assert.deepEqual(a.parse("Animals\n[x] Goldfish"),[{t:"Goldfish",d:true,c:"Pet"}]);
});
test("hide checked resets for a new list, and the page declares its icon",()=>{
 const ui=bootUI();sortText(ui,"milk");
 ui.get("hide-done").fire("click");assert.equal(ui.get("hide-done").textContent,"Show checked");
 ui.get("new").fire("click");sortText(ui,"eggs");
 assert.equal(ui.get("hide-done").textContent,"Hide checked");
 assert.match(html,/<link rel="icon" href="icon\.png">/);
});
test("the photo button shows only a camera icon and keeps a spoken label",()=>{
 const cam=/<label id="cam"[^>]*>([\s\S]*?)<\/label>/.exec(html)[1];
 assert.match(cam,/<svg aria-hidden="true"[\s\S]*?<\/svg>/);
 assert.match(cam,/<span id="caml" class="vh">Take a photo of your list<\/span>/);
 assert.equal(cam.replace(/<svg[\s\S]*?<\/svg>/,"").replace(/<span id="caml" class="vh">[^<]*<\/span>/,"").replace(/<input[^>]*>/,"").trim(),"","no other visible text");
 assert.match(html,/\.vh\{position:absolute;width:1px;height:1px;[^}]*clip-path:inset\(50%\)/);
 assert.match(html,/\$\("caml"\)\.textContent=T\("Take a photo of your list"\)/,"label text restored after reading");
});
test("wording is short and plain, with one clear first step",()=>{
 const body=html.slice(html.indexOf("<body>"),html.indexOf("<script>")).replace(/<style>[\s\S]*?<\/style>/g,"").replace(/<svg[\s\S]*?<\/svg>/g,"");
 const visible=body.replace(/<[^>]+>/g,"\n").split("\n").map(x=>x.trim()).filter(Boolean);
 assert.ok(visible.includes("Type, talk or take a photo of your list."),"first step hint");
 assert.match(body,/<span id="micl" class="vh">Tap to talk<\/span>/,"the talk button shows only its mic; screen readers still hear Tap to talk");
 for(const label of ["Sort my list","Edit list","New list","Saved fixes","Delete all my data"])assert.ok(visible.includes(label),label);
 // No technical words a shopper would have to look up.
 for(const word of [/OCR/,/dictation/i,/compound/i,/department preference/i,/encrypted vault/i,/hosting provider/i])assert.ok(!visible.some(t=>word.test(t)),String(word));
 // Buttons stay short.
 const buttons=[...body.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m=>m[1].trim()).filter(Boolean);
 for(const b of buttons)assert.ok(b.split(/\s+/).length<=4,"button too long: "+b);
});

// ---- Languages: the app opens in the phone's language and loads only that language ----
const {englishKeys}=require("./i18n-keys.cjs");
const LANG_FILES=fs.readdirSync(path.join(__dirname,"../lang")).filter(f=>f.endsWith(".json")).map(f=>f.replace(".json",""));
const readPack=code=>JSON.parse(fs.readFileSync(path.join(__dirname,"../lang/"+code+".json"),"utf8"));
function withLanguage(navigatorLike,stored={}){
 const store=new Map(Object.entries(stored));
 const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 return new Function("localStorage","navigator",logic+";"+voiceLogic+";return {LANG,pickLang,applyPack,T,catName,headingCat,guess,parse,withoutTitles,splitLine,voiceItems,OCR_MODELS,LANGS,get PACK_OCR(){return PACK_OCR},get PACK_SAMPLE(){return PACK_SAMPLE},get PACK_DIR(){return PACK_DIR}}")(localStorage,navigatorLike);
}
test("the phone's first language picks the app's language, with English as the fallback",()=>{
 const a=withLanguage(undefined);
 assert.equal(a.pickLang(["ko-KR","en-US"]),"ko");
 assert.equal(a.pickLang(["es-MX"]),"es");
 assert.equal(a.pickLang(["en-GB","es-ES"]),"en","English listed first stays English");
 assert.equal(a.pickLang(["xh-ZA","es-US"]),"es","a language without a file is skipped");
 assert.equal(a.pickLang(["xh-ZA","zu-ZA"]),"en");assert.equal(a.pickLang(["de-DE"]),"de");
 assert.equal(a.pickLang(["zh-CN"]),"zh");assert.equal(a.pickLang(["zh-Hans-SG"]),"zh");
 assert.equal(a.pickLang(["zh-TW","en"]),"zht","Traditional Chinese readers get Traditional");
 assert.equal(a.pickLang(["zh-Hant-HK"]),"zht");assert.equal(a.pickLang(["zh-MO"]),"zht");
 assert.equal(a.pickLang(["iw-IL"]),"he");assert.equal(a.pickLang(["in-ID"]),"id");assert.equal(a.pickLang(["ar-EG"]),"ar");assert.equal(a.pickLang(["pt-PT"]),"pt");
 assert.equal(a.pickLang(["fil-PH"]),"tl");assert.equal(a.pickLang(["vi_VN"]),"vi");
 assert.equal(a.pickLang([]),"en");assert.equal(a.pickLang(null),"en");assert.equal(a.pickLang([null,"__proto__","constructor"]),"en");
 assert.equal(withLanguage({languages:["ko-KR"],language:"ko-KR"}).LANG,"ko");
 assert.equal(withLanguage({languages:[],language:"fr-CA"}).LANG,"fr");
 // The language menu is gone: an old saved choice no longer overrides the phone.
 const store=new Map([["aisle-lang",'"es"']]);
 const b=new Function("localStorage","navigator",logic+";return LANG")({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},{languages:["ko-KR"]});
 assert.equal(b,"ko");assert.equal(store.has("aisle-lang"),false);
 assert.ok(!/<select id="lang"/.test(html),"no language menu on the page");
});
test("every language file matches the app and covers every phrase",()=>{
 const a=withLanguage(undefined),keys=englishKeys();
 assert.deepEqual(Object.keys(a.LANGS).filter(c=>c!=="en").sort(),[...LANG_FILES].sort(),"LANGS lists exactly the files in lang/");
 assert.equal(LANG_FILES.length+1,40,"40 languages including English");
 for(const code of LANG_FILES){
  const p=readPack(code);
  assert.equal(p.lang,code);
  const missing=keys.filter(k=>typeof p.ui[k]!=="string");assert.deepEqual(missing,[],code+" is missing phrases");
  const extra=Object.keys(p.ui).filter(k=>!keys.includes(k));assert.deepEqual(extra,[],code+" has phrases the app no longer shows");
  for(const k of keys){const want=(k.match(/\{\w+\}/g)||[]).sort().join();assert.equal((p.ui[k].match(/\{\w+\}/g)||[]).sort().join(),want,code+": "+k)}
  const names=Object.values(p.cats);assert.equal(names.length,26);assert.equal(new Set(names.map(x=>x.toLowerCase())).size,26,code+" section names are unique");
  assert.ok(a.OCR_MODELS[p.ocr],code+" photo model is published");
  assert.equal(p.dir,["ar","fa","ur","he"].includes(code)?"rtl":"ltr",code+" reading direction");
  assert.match(p.note,/Machine-written/,code+" is flagged for native review");
  assert.ok(Buffer.byteLength(JSON.stringify(p))<40000,code+" stays small");
 }
});
test("each language sorts its own sample list into real sections",()=>{
 for(const code of LANG_FILES){
  const a=withLanguage(undefined),p=readPack(code);
  assert.equal(a.applyPack(code,p),true);
  const others=a.PACK_SAMPLE.filter(x=>a.guess(x)==="Other");
  assert.deepEqual(others,[],code+" sample items landed in Other");
  assert.ok(a.PACK_SAMPLE.length>=20);
 }
});
test("non-English items sort, split and keep their section headings",()=>{
 const ko=withLanguage(undefined);ko.applyPack("ko",readPack("ko"));
 assert.equal(ko.guess("우유"),"Dairy & eggs");assert.equal(ko.guess("우유랑"),"Dairy & eggs","an attached particle still matches");
 assert.equal(ko.guess("사과"),"Produce");assert.equal(ko.guess("화장지"),"Household");
 assert.equal(ko.guess("milk"),"Dairy & eggs","English still works");
 assert.deepEqual(ko.parse("우유, 계란\n두부").map(x=>x.t),["우유","계란","두부"]);
 const copy=ko.parse(ko.catName("Dairy & eggs")+"\n[x] 우유");assert.deepEqual(copy,[{t:"우유",d:true,c:"Dairy & eggs"}]);
 assert.equal(ko.T("{done} of {total}",{done:2,total:5}),readPack("ko").ui["{done} of {total}"].replace("{done}","2").replace("{total}","5"));
 assert.equal(ko.PACK_OCR,"kor");
 const zh=withLanguage(undefined);zh.applyPack("zh",readPack("zh"));
 assert.equal(zh.guess("牛奶"),"Dairy & eggs");assert.equal(zh.guess("买牛奶"),"Dairy & eggs","Chinese matches without spaces");
 assert.deepEqual(zh.parse("牛奶、鸡蛋，面包").map(x=>x.t),["牛奶","鸡蛋","面包"]);
 const es=withLanguage(undefined);es.applyPack("es",readPack("es"));
 assert.equal(es.guess("tortillas de harina"),"Bakery & bread");assert.equal(es.guess("Jabón para trastes"),"Household");
 assert.deepEqual(es.parse("leche y huevos").map(x=>x.t),["leche","huevos"]);
 assert.deepEqual(es.parse(es.withoutTitles("Lista del súper:\nLeche")).map(x=>x.t),["Leche"]);
 const vi=withLanguage(undefined);vi.applyPack("vi",readPack("vi"));
 assert.equal(vi.guess("sữa"),"Dairy & eggs");assert.equal(vi.guess("thịt bò"),"Meat & seafood");assert.equal(vi.guess("bơ"),"Dairy & eggs","tone marks tell butter from beef");assert.equal(vi.guess("bò"),"Meat & seafood");
 // English words never match inside other words.
 const en=withLanguage(undefined);assert.equal(en.guess("rice"),"Pasta, rice & grains");assert.equal(en.guess("price tag"),"Other");
});
test("language files are plain data: bad files are ignored and text never becomes markup",()=>{
 const a=withLanguage(undefined);
 assert.equal(a.applyPack("es",{lang:"ko"}),false);assert.equal(a.applyPack("xx",{lang:"xx"}),false);assert.equal(a.applyPack("es",null),false);assert.equal(a.applyPack("es",[]),false);
 assert.equal(a.applyPack("es",{lang:"es",ui:{"Add":"<b>Agregar</b>","Undo":{x:1}},cats:{"__proto__":"x","Nope":"y","Pet":"Mascotas"},words:{"Pet":["perrito",{}],"constructor":["x"]},ocr:"../evil",speech:"es-MX\"><"}),true);
 assert.equal(a.T("Add"),"<b>Agregar</b>","stored as text; the page places it with textContent or esc()");
 assert.equal(a.T("Undo"),"Undo");assert.equal(a.catName("Pet"),"Mascotas");assert.equal(a.catName("Nope"),"Nope");
 assert.equal(a.guess("perrito"),"Pet");assert.equal(a.PACK_OCR,null);
 assert.ok(!/innerHTML\s*=\s*[^;]*\bT\(/.test(html.replace(/esc\(T\([^)]*\)\)/g,"")),"translated text placed in markup is escaped");
});
test("the service worker caches only the language file this device used",async()=>{
 const script=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8"),handlers={},saved=new Map();
 const base="https://list.marsnivo.com/";
 const cache={addAll:async urls=>{for(const u of urls)saved.set(u,1)},put:async(k)=>saved.set(k,1),match:async k=>saved.has(k)?new Response("cached"):undefined};
 vm.runInNewContext(script,{self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},fetch:async()=>new Response("{}",{headers:{"content-type":"application/json"}}),URL,Response});
 let p;handlers.install({waitUntil:x=>p=x});await p;
 assert.ok(![...saved.keys()].some(k=>k.includes("/lang/")),"no language file is precached");
 let r;handlers.fetch({request:{url:base+"lang/ko.json",mode:"cors",method:"GET"},respondWith:x=>r=x});await r;
 assert.ok(saved.has(base+"lang/ko.json"));assert.ok(!saved.has(base+"lang/es.json"));
 r=undefined;handlers.fetch({request:{url:base+"lang/../sw.js",mode:"cors",method:"GET"},respondWith:x=>r=x});assert.equal(r,undefined);
});
test("photo reading downloads the model for the app's language only when a photo is read",()=>{
 assert.match(html,/const ocrLang=PACK_OCR\|\|"eng";/);assert.match(html,/langPath:OCR_MODELS\[ocrLang\]/);
 const b=fs.readFileSync(path.join(__dirname,"../scripts/build-assets.cjs"),"utf8");
 for(const l of ["spa","kor","chi_sim","vie","fra"]){assert.match(b,new RegExp('"'+l+'": \\{'));assert.match(html,new RegExp(l+'-1\\.0\\.0/'))}
 const sw=fs.readFileSync(path.join(__dirname,"../sw.js"),"utf8");assert.ok(!sw.includes("traineddata"));
});

test("a Korean phone opens the app in Korean and sorts a Korean list",async()=>{
 const pack=readPack("ko"),fetched=[];let reloads=0;
 // A tiny page: text, a placeholder and an aria-label, as the browser would see them.
 const text=v=>({nodeType:3,nodeValue:v});
 const el=(id,attrs,kids)=>({nodeType:1,id,namespaceURI:"http://www.w3.org/1999/xhtml",childNodes:kids,getAttribute:a=>attrs[a]??null,setAttribute(a,v){attrs[a]=v}});
 const sortLabel=text(" Sort my list "),help=text("Tap an item to check it off."),mine=text("Milk");
 const addAttrs={placeholder:"Add an item","aria-label":"Add an item"},boxAttrs={"aria-label":"Shopping list"};
 const body=el("",{},[el("",{},[sortLabel]),el("",{},[help]),el("addi",addAttrs,[]),el("input",boxAttrs,[]),el("list",{},[mine])]);
 const root={classList:{list:new Set(),add(c){this.list.add(c)},remove(c){this.list.delete(c)}},scrollTop:0};
 const ui=bootUI({},{navigator:{onLine:true,languages:["ko-KR","en-US"],language:"ko-KR",clipboard:{writeText:async()=>{}}},
  fetch:async url=>{fetched.push(url);return {ok:true,json:async()=>pack}},AbortController,doc:{body,documentElement:root},
  location:{hostname:"list.marsnivo.com",protocol:"https:",href:"https://list.marsnivo.com/",reload(){reloads++}}});
 assert.ok(root.classList.list.has("i18n-wait"),"English is hidden briefly while Korean loads");
 for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
 assert.deepEqual(fetched,["/lang/ko.json"],"only the Korean file is downloaded");
 assert.equal(root.lang,"ko");assert.equal(root.classList.list.has("i18n-wait"),false);
 assert.equal(sortLabel.nodeValue," "+pack.ui["Sort my list"]+" ");assert.equal(help.nodeValue,pack.ui["Tap an item to check it off."]);
 assert.equal(addAttrs.placeholder,pack.ui["Add an item"],"the add box's hint is translated");assert.equal(addAttrs["aria-label"],pack.ui["Add an item"]);assert.equal(boxAttrs["aria-label"],pack.ui["Shopping list"]);assert.equal(mine.nodeValue,"Milk","the list itself is never translated");
 assert.equal(ui.get("sort").textContent,pack.ui["Sort my list"]);
 sortText(ui,"우유\n사과\n화장지");
 assert.deepEqual(ui.saved().map(x=>x.c),["Dairy & eggs","Produce","Household"],"sections are saved in English, so switching language keeps the list");
 assert.match(visibleText(ui),new RegExp(pack.cats["Dairy & eggs"].replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
 assert.equal(ui.get("count").textContent,pack.ui["{done} of {total}"].replace("{done}","0").replace("{total}","3"));
 assert.equal(reloads,0);
});
test("an English or unsupported phone downloads no language file",async()=>{
 for(const languages of [["en-US","ko-KR"],["de-DE"],["zh-TW"]]){
  let fetched=0;
  const ui=bootUI({},{navigator:{onLine:true,languages,language:languages[0],clipboard:{writeText:async()=>{}}},fetch:async()=>{fetched++;return {ok:false}}});
  await new Promise(r=>setImmediate(r));
  assert.equal(fetched,0,languages.join());sortText(ui,"milk");assert.equal(ui.saved()[0].c,"Dairy & eggs");
 }
});
test("a missing or broken language file leaves the app in English",async()=>{
 for(const fetch of [async()=>({ok:false}),async()=>({ok:true,json:async()=>({lang:"xx"})}),async()=>{throw Error("offline")}]){
  const root={classList:{list:new Set(),add(c){this.list.add(c)},remove(c){this.list.delete(c)}},scrollTop:0};
  const ui=bootUI({},{navigator:{onLine:true,languages:["es-MX"],language:"es-MX",clipboard:{writeText:async()=>{}}},fetch,AbortController,doc:{documentElement:root}});
  for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
  assert.equal(root.classList.list.has("i18n-wait"),false,"never stays hidden");assert.equal(root.lang,undefined);
  assert.equal(ui.get("sort").textContent,"");
 }
});

test("right-to-left languages and scripts without spaces sort and split",()=>{
 const ar=withLanguage(undefined);ar.applyPack("ar",readPack("ar"));
 assert.equal(ar.PACK_DIR,"rtl");assert.equal(ar.guess("حليب"),"Dairy & eggs");assert.equal(ar.guess("الحليب"),"Dairy & eggs","the article ال is allowed in front");
 const he=withLanguage(undefined);he.applyPack("he",readPack("he"));assert.equal(he.PACK_DIR,"rtl");assert.equal(he.guess("חלב"),"Dairy & eggs");
 const hi=withLanguage(undefined);hi.applyPack("hi",readPack("hi"));assert.equal(hi.guess("दूध"),"Dairy & eggs");assert.equal(hi.PACK_DIR,"ltr");
 const ja=withLanguage(undefined),jp=readPack("ja");ja.applyPack("ja",jp);
 assert.equal(ja.guess("牛乳"),"Dairy & eggs");
 const next=jp.connectors.find(w=>[...w].length>1);
 assert.deepEqual(ja.voiceItems("牛乳"+next+"りんご").map(x=>x.toLowerCase()),["牛乳","りんご"],"spoken Japanese splits on its joining word without spaces");
 const zh=withLanguage(undefined);zh.applyPack("zh",readPack("zh"));assert.deepEqual(zh.voiceItems("和牛"),["和牛"],"one-character joining words never cut an item");
 const th=withLanguage(undefined);th.applyPack("th",readPack("th"));assert.equal(th.guess("ซื้อนม"),"Dairy & eggs","Thai matches without spaces");
 assert.match(html,/\[dir=rtl\] \.back\{unicode-bidi:plaintext\}/);assert.match(html,/margin-inline-start:-8px/);assert.ok(!/padding-left|text-align:right/.test(html),"layout uses start/end so it flips for right-to-left");
 assert.match(html,/<span dir="auto">\$\{esc\(it\.t\)\}<\/span>/,"each item keeps its own direction");
});

test("messy handwriting: close misspellings still find their section, and the words stay as written",()=>{
 const {api:a}=create();
 for(const [input,expected] of Object.entries({"vegtebels":"Produce","lolipops":"Snacks","Corrots":"Produce","bananna":"Produce","lettice":"Produce","chiken":"Meat & seafood","spagetti":"Pasta, rice & grains","yogert":"Dairy & eggs","choclate":"Snacks","paper towles":"Household","Chocolate":"Snacks","water":"Drinks"}))assert.equal(a.guess(input),expected,input);
 for(const input of ["price tag","mother","people","rando stuff","unknown thing"])assert.equal(a.guess(input),"Other",input+" is not forced into a section");
 assert.deepEqual(a.parse("1. Carrots\n2) lolipops\n3. vegtebels\n4: water\n5.Chocolate\n1,000 napkins").map(x=>x.t),["Carrots","lolipops","vegtebels","water","Chocolate","1,000 napkins"],"list numbers go, the words stay as written");
});
test("photo reading keeps the lines it can read and leaves out a scrawl",()=>{
 const {api:a}=create();
 const line=(text,confidence,words)=>({text,confidence,words:(words||text.split(" ")).map(w=>({text:w}))});
 // What the reader returned for a handwritten list it could not read: nothing worth keeping.
 const scrawl=[line("5 = \u201c E \u2122 - - - . oo -",27),line("esi",14),line("pri >",61),line("oS Se Sl a \u00ae",0),line("a | 5 Sent bs he!",36),line("Eig loc Baa a",32)];
 assert.deepEqual(a.ocrLines(scrawl),{text:"",skipped:6});
 // A printed list reads cleanly; numbers like "2," go.
 assert.deepEqual(a.ocrLines([line("1. Milk",95),line("2, Eggs",94),line("4. Dog food",96)]),{text:"Milk\nEggs\nDog food",skipped:0});
 // A shaky line is kept when it holds a known item, even misspelled, so it can be fixed in the list.
 assert.deepEqual(a.ocrLines([line("1. Corrots",48),line("2. lolipops",41),line("TT .",0)]),{text:"Corrots\nlolipops",skipped:0});
 assert.match(html,/return lines\.length\?ocrLines\(lines\):r\.data\.text;/,"lines come from the reader's own confidence");
 assert.match(html,/skipped\?T\("I couldn't read that writing\. Try neat print, or tap the mic\."\)/,"a clear message instead of junk");
});
test("clearing the draft asks first, keeps the saved list, and can be undone",()=>{
 const ui=bootUI();sortText(ui,"milk eggs");const before=JSON.stringify(ui.saved());
 ui.get("new").fire("click");ui.get("input").value="bread\napples";
 ui.state.confirmAnswer=false;ui.get("clear-input").fire("click");
 assert.equal(ui.get("input").value,"bread\napples","No keeps the text");assert.equal(ui.state.confirms.length,1);
 ui.state.confirmAnswer=true;ui.get("clear-input").fire("click");
 assert.equal(ui.get("input").value,"");assert.equal(ui.get("undo-input").hidden,false);assert.equal(JSON.stringify(ui.saved()),before,"the saved list is untouched");
 ui.get("undo-input").fire("click");assert.equal(ui.get("input").value,"bread\napples","Undo brings the text back");
});
test("the footer links and Share app sit at the bottom of the screen on a short page",()=>{
 assert.match(html,/main\{display:flex;flex-direction:column;min-height:100vh;min-height:100dvh\}/,"the page fills the screen");
 assert.match(html,/main>footer\{margin-top:auto;/,"the footer is pushed to the bottom, not floated over the list");
 assert.ok(!/footer\{[^}]*position:(?:fixed|sticky)/.test(html),"nothing covers the list while scrolling");
});
test("Share app sits last in the footer, small and quiet",()=>{
 const foot=html.slice(html.indexOf('<footer aria-label="Sharing">'),html.indexOf("</footer>"));
 assert.ok(foot.indexOf('class="learning-links"')<foot.indexOf('id="share-app"'),"share comes after Saved fixes, Feedback, Help and Privacy");
 assert.match(foot,/<button type="button" id="share-app">/,"not the big red style");
 assert.match(html,/#share-app\{font-size:13px;font-weight:600;color:var\(--mute\);background:none;border:0;min-height:44px/,"small and quiet but still easy to tap");
});
test("Sort my list is one big button right under the list box, above talk and camera",()=>{
 const box=html.indexOf('<textarea id="input"'),sort=html.indexOf('<button class="pri" id="sort">Sort my list</button>'),tools=html.indexOf('<div class="tools">');
 assert.ok(box>0&&sort>box&&tools>sort,"list box, then Sort, then talk and camera");
 assert.match(html.slice(box),/^<textarea[^>]*><\/textarea>\n<div class="row"><button class="pri" id="sort">Sort my list<\/button><\/div>\n/,"nothing between the list box and Sort");
 assert.match(html,/#sort\{width:100%;min-height:64px;border-radius:18px;font-size:17px;font-weight:700\}/,"full width, big and rounded");
 assert.match(html,/<div class="row input-actions"><button id="sample">Try a sample<\/button><button id="cancel" hidden>Back to list<\/button><\/div>/,"the smaller buttons stay together below");
});
test("talk and camera are two same-size buttons with small captions; talk stays red while listening",()=>{
 const start=html.indexOf('<div class="tools">'),tools=html.slice(start,html.indexOf('Photo list</span></div></div>',start)+29);
 assert.match(tools,/^<div class="tools"><div class="toolbox" id="micbox" hidden><button type="button" id="mic" class="toolbtn" hidden aria-pressed="false"><svg aria-hidden="true"[\s\S]*?<\/svg><span id="micl" class="vh">Tap to talk<\/span><\/button><span class="cap" aria-hidden="true">Speak list<\/span><\/div><div class="toolbox"><label id="cam" class="btnlike toolbtn">/);
 assert.match(tools,/<\/label><span class="cap" aria-hidden="true">Photo list<\/span><\/div><\/div>$/);
 assert.equal((html.match(/<button[^>]*id="mic"/g)||[]).length,1,"no separate big talk button");
 assert.ok(!/id="pause"|pausebox|setPause|pauseOn|id="pm"|id="pause-opt"/.test(html),"no pause option");
 assert.match(html,/\.toolbox\{flex:1 1 0;/,"talk and camera are the same size");
 assert.match(html,/\.toolbtn\{width:100%;min-width:72px;min-height:56px;[^}]*background:var\(--panel\)/,"both start plain");
 assert.match(html,/#mic\.pri\{background:var\(--acc\);border-color:var\(--acc\);color:#fff/,"red while listening");
 assert.match(html,/mic\.hidden=\$\("micbox"\)\.hidden=false/,"the caption shows with the talk button");
 assert.match(html,/mic\.classList\.toggle\("pri",on\)/,"a second tap stops it and it turns plain again");
 for(const code of LANG_FILES){const ui=readPack(code).ui;assert.ok(ui["Speak list"]&&ui["Photo list"],code+" names the talk and camera buttons")}
});
