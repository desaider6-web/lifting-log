// Keeps the app working offline. The newest version is used whenever the internet answers in time.
const CACHE="lifting-log-2";
const FILES=["./","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","fonts/figtree.woff2","fonts/barlow-condensed-700.woff2"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)))});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("lifting-log-")&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const u=e.request.url;
  if(e.request.method!=="GET"||!u.startsWith(self.registration.scope)||u.endsWith("?check"))return;
  const page=e.request.mode==="navigate",key=page?"./":e.request;
  // Always ask the server for the page itself, so updates show up right away
  const net=(page?fetch(u,{cache:"no-cache"}):fetch(e.request)).then(async r=>{
    if(r.ok){const copy=r.clone();await (await caches.open(CACHE)).put(key,copy)}
    return r;
  });
  e.waitUntil(net.catch(()=>{}));
  e.respondWith((async()=>{
    const saved=await (await caches.open(CACHE)).match(key);
    if(!saved)return net;
    if(!page)return saved; // fonts and icons: show the saved copy, refresh it quietly
    // No answer in 3 seconds, or a broken answer: open the saved copy
    const late=new Promise(ok=>setTimeout(()=>ok(null),3000));
    const r=await Promise.race([net.catch(()=>null),late]);
    return r&&r.ok?r:saved;
  })());
});
// Tapping "Rest is over" brings the app back
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(c=>{const w=c.find(w=>w.url.startsWith(self.registration.scope));return w?w.focus():self.clients.openWindow("./")}))});
// Sent by the rest-alerts service. The words were saved on this phone when the timer began: show each one that is due.
self.addEventListener("push",e=>e.waitUntil((async()=>{
  const due=[];
  try{
    const c=await caches.open("lifting-rest");
    for(const k of ["rest","long","test"]){
      const r=await c.match("./"+k);if(!r)continue;
      const x=await r.json();
      if(x.at>Date.now()+2500)continue;
      if(x.at>Date.now()-120000)due.push({...x,k});
      await c.delete("./"+k);
    }
  }catch{}
  if(!due.length)due.push({k:"rest",title:"Rest is over",body:"Time for your next set."});
  await Promise.all(due.map(x=>self.registration.showNotification(x.title,{body:x.body,tag:x.k,renotify:true,icon:"icon-192.png",vibrate:[200,100,200]})));
})()));
