// Lists every English phrase LISTNIVO can show, so language files can be checked against it.
// Run: node tests/i18n-keys.cjs   (prints JSON)
"use strict";
const fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const decode=s=>s.replace(/&#10;/g,"\n").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,"&");
function englishKeys(){
 const keys=new Set();
 // Fixed page text: text between tags and the attributes people see or hear.
 let page=html.slice(html.indexOf("<body>"),html.indexOf("<script>"));
 page=page.replace(/<style>[\s\S]*?<\/style>/g,"").replace(/<svg[\s\S]*?<\/svg>/g,"");
 for(const m of page.matchAll(/>([^<]+)</g)){const t=decode(m[1]).trim();if(t&&t!=="LISTNIVO"&&/[A-Za-z]/.test(t))keys.add(t)}
 for(const m of page.matchAll(/\s(?:placeholder|aria-label|title)="([^"]*)"/g)){const t=decode(m[1]).trim();if(t)keys.add(t)}
 // Messages the app shows later.
 const script=html.slice(html.indexOf("<script>"),html.lastIndexOf("</script>"));
 for(const m of script.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g))keys.add(JSON.parse('"'+m[1]+'"'));
 for(const m of script.matchAll(/\bT\([^"()]*\?"((?:[^"\\]|\\.)*)":"((?:[^"\\]|\\.)*)"/g)){keys.add(JSON.parse('"'+m[1]+'"'));keys.add(JSON.parse('"'+m[2]+'"'))}
 return [...keys].sort();
}
module.exports={englishKeys};
if(require.main===module)console.log(JSON.stringify(englishKeys(),null,1));
