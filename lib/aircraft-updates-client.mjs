import {FAST_CLIENT_TIMEOUT_MS} from "./aircraft-fast-policy.mjs";

// Keep one request waiting for the next collector report. No polling interval
// sits between a received report and its delivery to a visible map.
export function watchAircraftUpdates({onFeed,current,fetcher=fetch,clock=Date.now,schedule=setTimeout,cancel=clearTimeout,visible=()=>document.visibilityState!=="hidden",subscribe=listener=>{document.addEventListener("visibilitychange",listener);return()=>document.removeEventListener("visibilitychange",listener);}}){
 let active=true,busy=false,timer=null,controller=null,nextCheckAt=0;
 const later=delay=>{if(timer!==null)cancel(timer);if(active&&visible())timer=schedule(()=>{timer=null;void run();},delay);};
 async function run(){
  if(!active||!visible())return;
  if(busy){later(100);return;}
  if(clock()<nextCheckAt){later(nextCheckAt-clock());return;}
  busy=true;let delay=1000;
  const request=new AbortController();controller=request;
  const deadline=schedule(()=>request.abort(),FAST_CLIENT_TIMEOUT_MS);
  try{
   const after=current()?.fetchedAt||0;
   const response=await fetcher(`/api/live/aircraft?after=${after}`,{cache:"no-store",signal:request.signal});
   if(!response.ok)return;
   const incoming=await response.json();if(!active||request.signal.aborted)return;
   if(incoming.enabled===false){nextCheckAt=clock()+60_000;delay=60_000;return;}
   onFeed(incoming);
   delay=incoming.status==="paused"?5000:incoming.waitSupported===true&&incoming.status==="receiving"?200:1000;
  }catch{ /* Keep the archive and its original observation times. */ }
  finally{cancel(deadline);if(controller===request)controller=null;busy=false;later(delay);}
 }
 const visibility=()=>{if(!visible()){if(timer!==null){cancel(timer);timer=null;}controller?.abort();}else void run();};
 const unsubscribe=subscribe(visibility);void run();
 return()=>{active=false;unsubscribe();if(timer!==null)cancel(timer);controller?.abort();};
}
