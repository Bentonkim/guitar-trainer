const PREFIX = 'guitar-lab-shell-';
const CACHE = PREFIX + '9';
const ASSETS = ['./','./index.html','./style.css','./manifest.webmanifest','./icon.svg','./apple.png',
  './icon192.png','./icon512.png','./app.js','./board.js','./music.js','./training.js','./data.js','./stats.js','./guitar.js'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    if(request.mode==='navigate') return (await cache.match('./index.html')) ?? fetch(request);
    return (await cache.match(request)) ?? fetch(request);
  }));
});
