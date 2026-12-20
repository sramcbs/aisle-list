// Optional browser smoke test. Requires Playwright + Chromium and a locally hosted copy.
// Run: node tests/browser.cjs http://localhost:8765/
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const url=process.argv[2]||"http://localhost:8765/";
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [320,390,768,1280]){
   const context=await browser.newContext({viewport:{width,height:844},colorScheme:width===390?"dark":"light"});
   const page=await context.newPage(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.goto(url);await page.locator("#input").fill("Bananas\nMilk\nBread\nIce cream\nconstructor");
   await page.locator("#sort").click();
   await page.getByRole("checkbox",{name:"Bananas",exact:true}).check();
   assert.equal(await page.locator("#count").innerText(),"1 of 5");
   assert.equal(await page.getByRole("checkbox",{name:"constructor",exact:true}).count(),1);
   await page.getByRole("button",{name:"Edit, move or delete Milk",exact:true}).click();
   await page.locator("#item-cat").selectOption("Frozen");
   await page.getByRole("button",{name:"Save",exact:true}).click();
   await page.reload();
   assert.equal(await page.locator("#count").innerText(),"1 of 5");
   assert.equal(await page.getByRole("button",{name:"Edit, move or delete Milk",exact:true}).count(),1);
   await page.getByRole("button",{name:"Edit list"}).click();
   await page.locator("#input").fill((await page.locator("#input").inputValue())+"\nApples");
   await page.getByRole("button",{name:"Save changes"}).click();
   assert.equal(await page.locator("#count").innerText(),"1 of 6");
   await page.getByRole("button",{name:"Hide checked"}).click();
   assert.equal(await page.getByRole("checkbox",{name:"Bananas",exact:true}).count(),0);
   assert.equal(await page.locator("#count").innerText(),"1 of 6");
   await page.getByRole("button",{name:"Show checked"}).click();
   await page.getByRole("button",{name:"Edit, move or delete Apples",exact:true}).click();
   await page.getByRole("button",{name:"Delete",exact:true}).click();
   assert.equal(await page.locator("#count").innerText(),"1 of 5");
   await page.getByRole("button",{name:"Undo",exact:true}).click();
   assert.equal(await page.locator("#count").innerText(),"1 of 6");
   await page.getByRole("button",{name:"Remove checked"}).click();
   assert.equal(await page.locator("#count").innerText(),"0 of 5");
   await page.getByRole("button",{name:"Undo",exact:true}).click();
   assert.equal(await page.locator("#count").innerText(),"1 of 6");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   assert.equal(overflow,false);
   // Service worker has been installed on localhost/HTTPS. Check offline navigation.
   await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Service worker not ready")),10000))]));
   await page.reload();await context.setOffline(true);await page.reload();
   assert.equal(await page.locator("#count").innerText(),"1 of 6");
   await page.locator("#addi").fill("Tea");await page.getByRole("button",{name:"Add",exact:true}).click();
   assert.equal(await page.locator("#count").innerText(),"1 of 7");
   assert.deepEqual(errors,[]);
   console.log("PASS",width,"px");
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
