// Service Worker: hält die App und die Übungsbilder offline bereit.
// Bei jeder neuen App-Version VERSION erhöhen, dann lädt das iPhone die neuen Dateien.
var VERSION='v2.4';
var SHELL='shell-'+VERSION;
var FILES=['./','index.html','css/app.css','js/app.js','js/catalog.js','js/db.js','js/import.js','js/pdfimport.js','vendor/pdf.min.mjs','vendor/pdf.worker.min.mjs','vendor/xlsx.full.min.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(SHELL).then(function(c){return c.addAll(FILES.map(function(f){return new Request(f,{cache:'reload'});}));}).then(function(){return self.skipWaiting();}));});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(keys){return Promise.all(keys.filter(function(k){return k.indexOf('shell-')===0&&k!==SHELL;}).map(function(k){return caches.delete(k);}));}).then(function(){return self.clients.claim();}));});
self.addEventListener('fetch',function(e){
  var req=e.request;if(req.method!=='GET')return;var url=new URL(req.url);
  if(url.hostname==='raw.githubusercontent.com'){ // Übungsbilder: zuerst aus dem Speicher, sonst laden und merken
    e.respondWith(caches.open('ex-images-v1').then(function(c){return c.match(req.url).then(function(hit){return hit||fetch(req.url,{mode:'cors'}).then(function(r){if(r.ok)c.put(req.url,r.clone());return r;});});}));return;
  }
  if(url.origin!==location.origin)return;
  if(req.mode==='navigate'){e.respondWith(caches.match('index.html').then(function(hit){return hit||fetch(req);}));return;}
  e.respondWith(caches.match(req,{ignoreSearch:true}).then(function(hit){return hit||fetch(req);}));
});
