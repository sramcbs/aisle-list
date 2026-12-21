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
  "spa": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/spa/-/spa-1.0.0.tgz",
    "integrity": "sha512-9Ln+QKq/TNu4Hy4aOp5b4nXo9U0C6IqJMzNDpAJZe/fNtz6jXG9G/hQgR/Irxj+RGf0M7Xy1MNx1yl4wQUIfeg=="
  },
  "kor": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/kor/-/kor-1.0.0.tgz",
    "integrity": "sha512-tepYhsYiRJ8E44R27MHxVteEDDLfYQxuvM6u4JlEHcCYqwpefvI5TGzoMgB67kunOvtyEJYtT5zfJ/6R6FVU9w=="
  },
  "chi_sim": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/chi_sim/-/chi_sim-1.0.0.tgz",
    "integrity": "sha512-iuErURkPbECDUazgsLn/r3c+tU2y5o5S/w14d0A/YiagfsjYyZKgTo75RUpsGJ311qtu0dIX4hqnXAAjmqf2CA=="
  },
  "vie": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/vie/-/vie-1.0.0.tgz",
    "integrity": "sha512-hFxBtxSiCw6+64uxf0psrlLvcYA5kQimYhTSx1RwjbD5jSxe1bWg3EmipAozkzELQIFAMkJC5vu+ONGRem7YLA=="
  },
  "fra": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/fra/-/fra-1.0.0.tgz",
    "integrity": "sha512-pp58gMaoyidoBBLd5y5rnf0WW0Y1994QrGqZrYatITqIU/AReUJMykD+YY3JDgvnmgz7uAx1UmhjjuyEmV8JEA=="
  },
  "chi_tra": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/chi_tra/-/chi_tra-1.0.0.tgz",
    "integrity": "sha512-uz0gqF7ncrJS4UTHGCkPntZXpoyo+mIg0Zs8QhF0TH3uzj2HkJpYmi8u1Pdwt2NW65UWJ51hzILWWy838da5dw=="
  },
  "hin": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/hin/-/hin-1.0.0.tgz",
    "integrity": "sha512-MB6WY6g4SAtrs+Xuyz5JDDsLFCykCwIESV7M9KkyxF71bxBqhLa8e7GJi5yGa/Wl6V4nuC7LWX/EMdSyTINTvg=="
  },
  "ara": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ara/-/ara-1.0.0.tgz",
    "integrity": "sha512-bB60Av6dsv9LRUrlaM6SgnAwjUpdbanw9Jf3mbhDCZAhX7Cp8u7YjI8EWfCvMhH3R2QJT/2EA8cijqPANOhwaA=="
  },
  "por": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/por/-/por-1.0.0.tgz",
    "integrity": "sha512-sQ7GqYUgKaMmV0vNujYoXLlXUp2e5RGGkJxQ3L59kUOaupIugLJeb1dqhrfgyb71XQw7ltdSuXdQIoaoS/rpsQ=="
  },
  "ben": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ben/-/ben-1.0.0.tgz",
    "integrity": "sha512-KFbl8YlVGZnhlJmlM45j1Cndek8QCGMwXu8JNtE8c4oDgKCy8c1PviIWC5ih5hBGjMPHi6yBaR+Gr0FRda/pIg=="
  },
  "rus": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/rus/-/rus-1.0.0.tgz",
    "integrity": "sha512-GVOaLultru90gsuVGjXyPCKsg4SMeExnqSnzb8Gb+9zZ0F4wbA6bgWu/metQlcmU7OwTnYVd4UdSH9D4yBMZEA=="
  },
  "jpn": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/jpn/-/jpn-1.0.0.tgz",
    "integrity": "sha512-nUq2xHUjiWE6FRqkvLIIbByLZ39B8qNaBSOnVP4XIKGPKtZ1e0hiRnK7WhPfl8A+Fe7aNE1u/QoXXUym3TbSCA=="
  },
  "deu": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/deu/-/deu-1.0.0.tgz",
    "integrity": "sha512-3ter1p2gFAiCd5CMC+PodZ9YY2UDomkKj+ytlKeeZqOUmhLx1SDnYPf5zog0g5MBbxYveW+8omI3PUflqHfZ4Q=="
  },
  "tur": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/tur/-/tur-1.0.0.tgz",
    "integrity": "sha512-510AUJda8BsgrTchfIIH1uV1wfYp28+PLy74sxSQiHM0sLv9kjbNyooxUCo/R4TOjLQY0fXQ2QWwozWlSlXrkw=="
  },
  "ita": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ita/-/ita-1.0.0.tgz",
    "integrity": "sha512-Sx19NVYve5VAxEBDL6CWTX+evlvzV+iAS5ejJywcHVsmir/C9Tzw2fExoh97QFc06t48tYZA8VrMobsBzMAEhA=="
  },
  "ind": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ind/-/ind-1.0.0.tgz",
    "integrity": "sha512-bykwjIpoIR9jqHm+juv2FSMR8Xg3gNnAqYzu6nI01wMiTTMamyZE6r27Kvp39Mi34j9XHsvNAuKdZKzqV+YcgA=="
  },
  "urd": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/urd/-/urd-1.0.0.tgz",
    "integrity": "sha512-+a8CpG65EGXRGAu4+JXCF4jQPw40a2y9D9uiPebV8ZA8ViuHg0QVt5wETfVqLAgqqpyL/kQxjRTJwx3sJolEkg=="
  },
  "fas": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/fas/-/fas-1.0.0.tgz",
    "integrity": "sha512-TA2y9dabKPx5Uy9LHvsrkwljJfbyGhtHlfyLyNob6oYz2rTnj02cygUwFrGqlog5MRNSZOebJ9fzzrMuNHJSDQ=="
  },
  "tam": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/tam/-/tam-1.0.0.tgz",
    "integrity": "sha512-WzseHnA88dfhrGZJ8DWHc2+o3l3L+yA/LTAGHPrpgIUD1I24kfd9dhQ+s8CvxLxa1awr7fdncUsQIqo0p+HRnQ=="
  },
  "tel": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/tel/-/tel-1.0.0.tgz",
    "integrity": "sha512-mAVHC7M5ZSK+NxC3dvdB6hFf6tAZBU/EU+QOcse1lDm4ca19Sro7flYpXpSNIXujow/jwPUWY4xpbH2Fm3rIUg=="
  },
  "mar": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/mar/-/mar-1.0.0.tgz",
    "integrity": "sha512-3B83EhpgASO72vWSCqVUWDscEeN5e1vGEEeVrm2HNvu7k7yG/zNK6LRy8T9XlBd5aT7S69vOoHPz7dBcEzXmyQ=="
  },
  "guj": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/guj/-/guj-1.0.0.tgz",
    "integrity": "sha512-/Ldf24kEMKeZ1h/W+F8HinqujdWMfNS8yORPm4E/zCMwkyEsod1D9ywCeaNLm/m8voDob1tdgjGuRnCiJPq3Nw=="
  },
  "pan": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/pan/-/pan-1.0.0.tgz",
    "integrity": "sha512-Ta6T8XrXldXxxDq+xQpUKMKsaY9Z14WSbrD1JMoHjQu3ys7+2xJYXtDUWwxe3y3RoifJ+dWXp30q+k6C97pCkw=="
  },
  "tha": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/tha/-/tha-1.0.0.tgz",
    "integrity": "sha512-0OzEL5P9b0PLukjrUbQUJFWC41V6Ti/Cxgm7pFJ6btk3IPS3EZc2PPjji7eFzbc/Zf7LDKxkzvlW1nd0NmrEug=="
  },
  "pol": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/pol/-/pol-1.0.0.tgz",
    "integrity": "sha512-e9naSi/5kIXIMsymriFMUXJ2XWxRY/09qU9pkmEN28nAeMyF70EYkn4G3iHoB2oF/HNhZpy8lCIe1/I2L/BqKA=="
  },
  "ukr": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ukr/-/ukr-1.0.0.tgz",
    "integrity": "sha512-W/i5g9xbyBHJxklEb0mU2iLENBzU9CgXk1LVg82aQ95IaRwNFjY1z5y0vMcydEHQLx/TeawGrHiqlWoyXWCDzA=="
  },
  "nld": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/nld/-/nld-1.0.0.tgz",
    "integrity": "sha512-Fq9TDxewYAw3YBLqLYEu3rziNUHq0F1NnnM49vI0E5o6S2oKcirhTumGvv8ws088+li1llyKXT9nfrHuxxetHQ=="
  },
  "swa": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/swa/-/swa-1.0.0.tgz",
    "integrity": "sha512-fjBWuw3eSgJxU44j8gx89DGAYd9iifUbRNVcd1uCduGm/fZMXcOatBieI5OKF8kxUEkWuQ8707bQXdT2yTE96g=="
  },
  "msa": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/msa/-/msa-1.0.0.tgz",
    "integrity": "sha512-cbsAdIO+rkDcqFE2lOm22v9i9fuYAaVWq3MfMNpTpP5Nt8Exd9AMkl0uCMc1MJXN7dYSxAB8hP7XwH6cE7vucg=="
  },
  "ron": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ron/-/ron-1.0.0.tgz",
    "integrity": "sha512-UdjCzTs3prY8J5CrCV3tPteGx8aE3TNMypYCtAy5vv4Yc4NlwYQaoDHY87Mo8ORcbAFec6ipRjN63usyuQIH6g=="
  },
  "ell": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ell/-/ell-1.0.0.tgz",
    "integrity": "sha512-cCdWHcxHupC9YltWAoscqnw1QAIo4ENgaXNNVXfN+FBvSncnx3lgnNcyRdCvGSi31buwr7vPY156WHu2Yubg4A=="
  },
  "heb": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/heb/-/heb-1.0.0.tgz",
    "integrity": "sha512-t70MeqlBqOsf+pINWgG32gaVsXG2LUiOFMMzeJLl+bDEjRK9nXUqF/xzl37xP2IdwZcOsd6BnQRbZDN/8AAWlA=="
  },
  "ces": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/ces/-/ces-1.0.0.tgz",
    "integrity": "sha512-mXnVy8WoG/ImbrpN5oggaBBMSrHQH+hKbgkbPQeVY6MChIDDZT1H+e2I4eiAvl+fypfIbiqpIcodGex03PXvfw=="
  },
  "hun": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/hun/-/hun-1.0.0.tgz",
    "integrity": "sha512-HoMZ/9ULBzp6WBFLz8H3dBfeO9OK5E5kUL17oQp9wRbslXqpYdxeXMX2WLHrdZzeuGCGu+CByoMWKkDbX+BvqQ=="
  },
  "swe": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/swe/-/swe-1.0.0.tgz",
    "integrity": "sha512-9BRWhTs8THTaBtFNvaTSZbL8gb14CH86TsdNjpDVBgm4kOS5RW8V6xfM91SEho4rlxyzAJPA909GRD1xsJbyJg=="
  },
  "hat": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/hat/-/hat-1.0.0.tgz",
    "integrity": "sha512-oDr2On6Gg+utp+ozDZ5f8QvjaUEfmiJyTaCEo1nLuIOcmxuZn0byKhkZtyf8sLtfqgvIbKvl7i1/p4DPKTAosA=="
  },
  "amh": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/amh/-/amh-1.0.0.tgz",
    "integrity": "sha512-buKCJA8g4FwpJ4eCO9L9W2j+I07DZJ7HR9/dFMtLL8rSQDZkUJ1ZJRQUdfKw7YKCjUt/nPNWkkPaNzRhNYEUuw=="
  },
  "nep": {
    "url": "https://registry.npmjs.org/@tesseract.js-data/nep/-/nep-1.0.0.tgz",
    "integrity": "sha512-lALdgtijuk+vi0youLJAP/xQAEbrI8vPGVZ/+em//VoAccwM3ANzuReDK2b8ifL1NltXdmQgI5jkzH0vrA+glQ=="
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
 if(!process.env.LISTNIVO_ASSET_CACHE)execFileSync("curl",["--fail","--silent","--show-error","--location","--proto","=https","--proto-redir","=https","--max-time","120","--max-filesize","40000000","--retry","2","--output",local,p.url],{stdio:"inherit"});
 const bytes=fs.readFileSync(local);if(hash(bytes,"sha512")!==p.integrity)throw Error(name+" package integrity verification failed");
 return local;
}
function member(archive,entry){return execFileSync("tar",["-xOf",archive,"package/"+entry],{maxBuffer:16000000})}
function copy(archive,entry,dest){const bytes=member(archive,entry);write(dest,bytes);return bytes}
try{
 fs.mkdirSync(stage,{recursive:true});
 for(const f of ["index.html","manifest.json","sw.js","icon.png","og.png"])write(f,fs.readFileSync(path.join(root,f)));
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
 // Other photo-reading models are published too, but a browser downloads one only
 // when someone using that language reads a photo.
 const OCR_LANGS=["spa","kor","chi_sim","chi_tra","vie","fra","hin","ara","por","ben","rus","jpn","deu","tur","ita","ind","urd","fas","tam","tel","mar","guj","pan","tha","pol","ukr","nld","swa","msa","ron","ell","heb","ces","hun","swe","hat","amh","nep"];
 for(const l of OCR_LANGS){const a=archive(l);copy(a,"4.0.0_best_int/"+l+".traineddata.gz",ocr+"lang/"+l+"-1.0.0/"+l+".traineddata.gz");copy(a,"package.json","licenses/tesseract-"+l+"-metadata.json")}
 // Language packs are plain data. Each must be valid JSON for the language its file names.
 const langDir=path.join(root,"lang");
 for(const f of fs.readdirSync(langDir).sort()){
  const m=/^([a-z]{2,3})\.json$/.exec(f);if(!m)throw Error("Unexpected file in lang/: "+f);
  const pack=JSON.parse(fs.readFileSync(path.join(langDir,f),"utf8"));
  if(pack.lang!==m[1])throw Error(f+" must declare \"lang\": \""+m[1]+"\"");
  if(pack.ocr&&pack.ocr!=="eng"&&!OCR_LANGS.includes(pack.ocr))throw Error(f+" names an OCR model that is not published");
  const bytes=Buffer.from(JSON.stringify(pack));if(bytes.length>65536)throw Error(f+" is too large");
  write("lang/"+f,bytes);
 }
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
 write("licenses/NOTICE.txt",Buffer.from("LISTNIVO includes Tesseract.js and Tesseract.js-core 5.1.1 (Apache-2.0), @tesseract.js-data language models 1.0.0 (one per language listed in /asset-integrity.json) (package metadata MIT; upstream Tesseract trained models Apache-2.0, see Tesseract core license and https://github.com/tesseract-ocr/tessdata), and Schibsted Grotesk via Fontsource 5.3.1 (SIL OFL-1.1). Package and file integrity information is published in /asset-integrity.json. These components remain subject to their original licenses. LISTNIVO is not affiliated with their creators.\n"));
 fs.writeFileSync(path.join(stage,"asset-integrity.json"),JSON.stringify(manifest,null,2)+"\n");
 fs.rmSync(out,{recursive:true,force:true});fs.cpSync(stage,out,{recursive:true});
 console.log("Verified "+Object.keys(manifest.assets).length+" assets, generated static site in dist.");
}finally{fs.rmSync(scratch,{recursive:true,force:true})}
