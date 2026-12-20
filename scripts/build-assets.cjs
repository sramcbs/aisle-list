// Build LISTNIVO's static, first-party assets. No npm lifecycle scripts are run.
// Packages contain third-party open-source code/data; pinned npm tarball
// digests must match before any extracted asset is published.
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,".."),out=path.join(root,"dist");
const packages={
  "tess": {
    "url": "https://registry.npmjs.org/tesseract.js/-/tesseract.js-5.1.1.tgz",
    "integrity": "sha512-lzVl/Ar3P3zhpUT31NjqeCo1f+D5+YfpZ5J62eo2S14QNVOmHBTtbchHm/YAbOOOzCegFnKf4B3Qih9LuldcYQ=="
  },
  "core": {
    "url": "https://registry.npmjs.org/tesseract.js-core/-/tesseract.js-core-5.1.1.tgz",
    "integrity": "sha512-KX3bYSU5iGcO1XJa+QGPbi+Zjo2qq6eBhNjSGR5E5q0JtzkoipJKOUQD7ph8kFyteCEfEQ0maWLu8MCXtvX5uQ=="
  },
  "eng": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/eng/-/eng-1.0.0.tgz",
    "integrity": "sha512-mbTumm6KQPUHyzTPQaF3ObXYnx0SqqfV2nabqFVQBwD6Kl7PhGSLSzOlfFTWy0P3BjghaSKA2W9GB19Jk+ZcTg=="
  },
  "font": {
    "url": "https://registry.npmjs.org/@fontsource/schibsted-grotesk/-/schibsted-grotesk-5.3.1.tgz",
    "integrity": "sha512-YrQIiSMt6wiMdAnYQo/rQaYHH/M7iVbM/or4V52pIVX4Ee+0gEUCEQH0ypVcr6mbzeBa9cDVuXFu4N2vJwpfJw=="
  }
};
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"listnivo-assets-")),stage=path.join(scratch,"dist"),manifest={packages,assets:{}};
const safePath=(relative)=>{if(!/^[a-zA-Z0-9._/-]+$/.test(relative)||relative.split("/").some(x=>x===".."||x==="")||path.isAbsolute(relative))throw Error("Unsafe asset path");return path.join(stage,relative)};
const hash=(b,algo)=>algo+"-"+crypto.createHash(algo).update(b).digest("base64");
function write(relative,bytes){
 const destination=safePath(relative);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,bytes);
 manifest.assets[relative]={bytes:bytes.length,sha256:hash(bytes,"sha256"),sha384:hash(bytes,"sha384")};
}
function archive(name){
 const p=packages[name],local=process.env.LISTNIVO_ASSET_CACHE?path.join(process.env.LISTNIVO_ASSET_CACHE,name+".tgz"):path.join(scratch,name+".tgz");
 if(!process.env.LISTNIVO_ASSET_CACHE)execFileSync("curl",["--fail","--silent","--show-error","--location","--proto","=https","--proto-redir","=https","--max-time","120","--max-filesize","25000000","--retry","2","--output",local,p.url],{stdio:"inherit"});
 const bytes=fs.readFileSync(local);if(hash(bytes,"sha512")!==p.integrity)throw Error(name+" package integrity verification failed");
 return local;
}
function member(archive,entry){return execFileSync("tar",["-xOf",archive,"package/"+entry],{maxBuffer:16000000})}
function copy(archive,entry,dest){const bytes=member(archive,entry);write(dest,bytes);return bytes}
try{
 fs.mkdirSync(stage,{recursive:true});
 for(const f of ["index.html","manifest.json","sw.js","icon.png"])write(f,fs.readFileSync(path.join(root,f)));
 const tess=archive("tess"),core=archive("core"),eng=archive("eng"),font=archive("font");
 const ocr="ocr/5.1.1/",fonts="fonts/5.3.1/";
 const entry=copy(tess,"dist/tesseract.min.js",ocr+"tesseract.min.js");
 const worker=copy(tess,"dist/worker.min.js",ocr+"worker.min.js");
 if(hash(entry,"sha384")!=="sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F")throw Error("Unexpected OCR entry hash");
 if(hash(worker,"sha384")!=="sha384-zxn+VqofFzXpH99dUb3fa4ywoSBQJPy6/6oEaJHPlblZXr53a0g1Jl6720vgSzB7")throw Error("Unexpected OCR worker hash");
 // LSTM-only English OCR selects SIMD or scalar automatically. These JS files contain their WASM payloads.
 for(const f of ["tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js"]){
  const b=copy(core,f,ocr+"core/"+f);if(!b.includes(Buffer.from("data:application/octet-stream;base64,")))throw Error("Core is not self-contained: "+f);
 }
 copy(eng,"4.0.0_best_int/eng.traineddata.gz",ocr+"lang/eng-1.0.0/eng.traineddata.gz");
 copy(tess,"LICENSE.md","licenses/tesseract-js.txt");
 copy(tess,"dist/tesseract.min.js.LICENSE.txt","licenses/tesseract-bundle.txt");
 copy(tess,"dist/worker.min.js.LICENSE.txt","licenses/tesseract-worker.txt");
 copy(core,"LICENSE","licenses/tesseract-core.txt");
 copy(eng,"README.md","licenses/tesseract-english-package.txt");copy(eng,"package.json","licenses/tesseract-english-metadata.json");
 copy(font,"LICENSE","licenses/schibsted-grotesk.txt");
 for(const weight of ["400","700"]){
  const css=copy(font,weight+".css",fonts+weight+".css").toString("utf8");
  for(const match of css.matchAll(/url\(\.\/(files\/[a-zA-Z0-9._-]+\.woff2?)\)/g))copy(font,match[1],fonts+match[1]);
  if(/url\((?!\.\/files\/)/.test(css))throw Error("Unexpected external font URL");
 }
 write("licenses/NOTICE.txt",Buffer.from("LISTNIVO includes Tesseract.js and Tesseract.js-core 5.1.1 (Apache-2.0), @tesseract.js-data/eng 1.0.0 (package metadata MIT; upstream Tesseract trained models Apache-2.0, see Tesseract core license and https://github.com/tesseract-ocr/tessdata), and Schibsted Grotesk via Fontsource 5.3.1 (SIL OFL-1.1). Package and file integrity information is published in /asset-integrity.json. These components remain subject to their original licenses. LISTNIVO is not affiliated with their creators.\n"));
 fs.writeFileSync(path.join(stage,"asset-integrity.json"),JSON.stringify(manifest,null,2)+"\n");
 fs.rmSync(out,{recursive:true,force:true});fs.cpSync(stage,out,{recursive:true});
 console.log("Verified "+Object.keys(manifest.assets).length+" assets, generated static site in dist.");
}finally{fs.rmSync(scratch,{recursive:true,force:true})}
