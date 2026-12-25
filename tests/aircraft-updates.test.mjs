import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {build} from "esbuild";
import {Miniflare} from "./helpers/miniflare.mjs";
import {createFastCollector,startFastCollector} from "../collector/render-aircraft.mjs";
import {watchAircraftUpdates} from "../lib/aircraft-updates-client.mjs";
import {fastUpdateCursor,FAST_POLL_MS,FAST_UPDATE_WAIT_MS,FAST_UPDATE_MAX_WAITERS} from "../lib/aircraft-fast-policy.mjs";
import {normalizeAircraft} from "../lib/tracking-core.mjs";

const fleet=JSON.parse(await readFile(new URL("../data/aircraft.json",import.meta.url),"utf8")),plane=fleet[0],token="synthetic-update-transport-secret-1234567890";
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const fix=now=>({now,ac:[{hex:plane.icao_hex,r:plane.registration,lat:55.8,lon:-4.2,seen_pos:0,seen:0,alt_baro:1000}]});

test("waiting maps receive a fix inside the active batch, before its archive report, without additional provider requests",async()=>{
 let now=Date.now(),requests=0,reports=0;const timers=[];
 const collector=createFastCollector({siteUrl:"https://site.test",token,fleet,clock:()=>now,schedule:(callback,delay)=>{timers.push({callback,delay,at:now+delay});return timers.length;},fetcher:async(input,init)=>{
  if(new URL(input).hostname==="site.test"){
   const body=JSON.parse(init.body);
   if(body.action==="lease")return Response.json({acquired:true,pollId:"updates",url:`https://opendata.adsb.fi/api/v2/icao/${plane.icao_hex}`,expiresAt:now+30000,intervalMs:FAST_POLL_MS,maximumRequests:3});
   reports++;return Response.json({accepted:true});
  }
  requests++;return Response.json(fix(now));
 }});
 try{
  collector.demand();for(let i=0;i<30&&!collector.view().fetchedAt;i++)await flush();
  const first=collector.view().fetchedAt;assert.ok(first);
  let delivered=0;const viewers=Array.from({length:40},()=>collector.waitForUpdate(first).then(value=>{delivered++;return value;}));
  for(let i=0;i<40;i++)collector.demand();await flush();assert.equal(delivered,0);assert.equal(requests,1);
  const next=timers.find(timer=>timer.delay===FAST_POLL_MS);assert.ok(next);now=next.at;next.callback();
  const values=await Promise.all(viewers);
  assert.equal(requests,2);assert.equal(reports,0);assert.equal(delivered,40);
  for(const value of values){assert.ok(value.fetchedAt>first);assert.equal(value.waitSupported,true);assert.equal(value.records.length,1);assert.ok(!JSON.stringify(value).includes(token));}
 }finally{collector.stop();}
});

test("collector waiters are bounded, release on cancellation and timeout, and do not poll the provider",async()=>{
 let now=Date.now(),requests=0;const timers=[];
 const collector=createFastCollector({siteUrl:"https://site.test",token,fleet,clock:()=>now,schedule:(callback,delay)=>{timers.push({callback,delay,at:now+delay});return timers.length;},fetcher:async(input,init)=>{
  if(new URL(input).hostname==="site.test"){
   if(JSON.parse(init.body).action==="lease")return Response.json({acquired:true,pollId:"bounded",url:`https://opendata.adsb.fi/api/v2/icao/${plane.icao_hex}`,expiresAt:now+30000,intervalMs:FAST_POLL_MS,maximumRequests:1});
   return Response.json({accepted:true});
  }
  requests++;return Response.json(fix(now));
 }});
 try{
  collector.demand();for(let i=0;i<30&&!collector.view().fetchedAt;i++)await flush();
  const first=collector.view().fetchedAt,abort=new AbortController();
  const cancelled=collector.waitForUpdate(first,abort.signal);abort.abort();assert.equal((await cancelled).fetchedAt,first);
  const waiting=Array.from({length:FAST_UPDATE_MAX_WAITERS},()=>collector.waitForUpdate(first));
  await assert.rejects(collector.waitForUpdate(first),/capacity/);
  let timedOut=false;waiting.at(-1).then(()=>{timedOut=true;});
  const deadline=timers.filter(timer=>timer.delay===FAST_UPDATE_WAIT_MS).at(-1);now=deadline.at;deadline.callback();await flush();assert.equal(timedOut,true);
  collector.stop();for(const value of await Promise.all(waiting))assert.equal(value.fetchedAt,first);
  assert.equal(requests,1);
 }finally{collector.stop();}
});

test("a restarted collector surfaces a durable provider cooldown without sending an upstream request",async()=>{
 let upstream=0;const now=Date.now();
 const collector=createFastCollector({siteUrl:"https://site.test",token,fleet,clock:()=>now,schedule:()=>0,fetcher:async(input)=>{
  if(new URL(input).hostname!=="site.test"){upstream++;throw Error("Unexpected provider request");}
  return Response.json({acquired:false,status:"paused",message:"adsb.fi returned HTTP 429; collection paused.",nextPollAt:now+3600000});
 }});
 collector.demand();for(let i=0;i<20&&collector.view().status!=="paused";i++)await flush();
 assert.equal(upstream,0);assert.equal(collector.view().status,"paused");assert.match(collector.view().message,/429/);collector.stop();
});

test("the real collector HTTP endpoint authenticates before waiting and releases the next received report",async()=>{
 let now=Date.now(),requests=0,reports=0;const timers=[];
 const {server,collector}=await startFastCollector({SITE_URL:"https://site.test",ADSB_FI_COLLECTOR_TOKEN:token,PORT:"0"},{clock:()=>now,schedule:(callback,delay)=>{timers.push({callback,delay,at:now+delay});return timers.length;},fetcher:async(input,init)=>{
  if(new URL(input).hostname==="site.test"){
   if(JSON.parse(init.body).action==="lease")return Response.json({acquired:true,pollId:"http-updates",url:`https://opendata.adsb.fi/api/v2/icao/${plane.icao_hex}`,expiresAt:now+30000,intervalMs:FAST_POLL_MS,maximumRequests:3});
   reports++;return Response.json({accepted:true});
  }
  requests++;return Response.json(fix(now));
 }});
 try{
  if(!server.listening)await new Promise(resolve=>server.once("listening",resolve));
  const origin=`http://127.0.0.1:${server.address().port}`,headers={Authorization:`Bearer ${token}`};
  assert.equal((await fetch(origin+"/snapshot?after=0")).status,401);
  assert.equal((await fetch(origin+"/snapshot?after=bad",{headers})).status,400);assert.equal(requests,0);
  collector.demand();for(let i=0;i<30&&!collector.view().fetchedAt;i++)await flush();
  const first=collector.view().fetchedAt;
  const observed=new Promise(resolve=>server.once("request",resolve));
  const pending=fetch(`${origin}/snapshot?after=${first}`,{headers});await observed;await flush();
  const next=timers.find(timer=>timer.delay===FAST_POLL_MS);now=next.at;next.callback();
  const response=await pending,body=await response.json();assert.equal(response.headers.get("Cache-Control"),"no-store");assert.ok(body.fetchedAt>first);assert.equal(body.waitSupported,true);assert.equal(requests,2);assert.equal(reports,0);assert.ok(!JSON.stringify(body).includes(token));
 }finally{collector.stop();await new Promise(resolve=>server.close(resolve));}
});

test("the public update route coalesces viewers, bypasses cached snapshots and preserves private authentication",async()=>{
 const compiled=await build({stdin:{contents:`import {GET} from './app/api/live/aircraft/route.ts';export default{fetch:GET};`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"neutral",mainFields:["module","main"],external:["cloudflare:workers"],write:false});
 const at=Date.now()-5000,normalized=normalizeAircraft(fix(at),fleet,at);let calls=0,release,started,viewers=[];
 const waiting=new Promise(resolve=>{started=resolve;});
 const body=stamp=>({...normalized,fetchedAt:stamp,status:"receiving",waitSupported:true,apiKey:token});
 const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:"2026-05-22",bindings:{ADSB_FI_COLLECTOR_TOKEN:token,ADSB_FI_FAST_URL:"https://collector-test.onrender.com"},outboundService:request=>{
  calls++;assert.equal(request.headers.get("Authorization"),`Bearer ${token}`);
  const url=new URL(request.url);assert.equal(url.pathname,"/snapshot");
  if(calls===1){assert.equal(url.searchParams.get("after"),"0");return Response.json(body(at));}
  assert.equal(url.searchParams.get("after"),String(at));return new Promise(resolve=>{release=()=>resolve(Response.json(body(at+1000)));started();});
 }});
 try{
  const first=await mf.dispatchFetch("https://site.test/api/live/aircraft?after=0");assert.equal(first.headers.get("Cache-Control"),"no-store");assert.equal((await first.json()).fetchedAt,at);
  viewers=Array.from({length:30},()=>mf.dispatchFetch(`https://site.test/api/live/aircraft?after=${at}`));
  const completed=Promise.all(viewers);completed.catch(()=>{});await waiting;assert.equal(calls,2);
  const cached=await mf.dispatchFetch("https://site.test/api/live/aircraft");assert.equal((await cached.json()).fetchedAt,at);
  release();
  for(const response of await completed){assert.equal(response.headers.get("Cache-Control"),"no-store");const text=await response.text();assert.ok(!text.includes(token));assert.ok(!text.includes("apiKey"));const value=JSON.parse(text);assert.equal(value.fetchedAt,at+1000);assert.equal(value.waitSupported,true);}
  assert.equal(calls,2);
  for(const query of ["after=NaN","after=999999999999999","after=0&after=1"]){assert.equal((await mf.dispatchFetch(`https://site.test/api/live/aircraft?${query}`)).status,400);}
  assert.equal(calls,2);
 }finally{release?.();await Promise.allSettled(viewers);await mf.dispose();}
});

test("the browser immediately waits for the next report and cancels requests when hidden or stopped",async()=>{
 let now=Date.now(),feed=null,shown=true,visibility,resolveFetch,signal,requests=0,applied=0;const timers=new Map();let id=0;
 const stop=watchAircraftUpdates({current:()=>feed,onFeed:value=>{feed=value;applied++;},visible:()=>shown,subscribe:listener=>{visibility=listener;return()=>{};},clock:()=>now,schedule:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},cancel:id=>timers.delete(id),fetcher:(url,init)=>{
  requests++;assert.equal(url,`/api/live/aircraft?after=${feed?.fetchedAt||0}`);assert.equal(init.cache,"no-store");signal=init.signal;
  return new Promise(resolve=>{resolveFetch=resolve;});
 }});
 resolveFetch(Response.json({enabled:true,fetchedAt:now,status:"receiving",waitSupported:true,records:[]}));await flush();
 assert.equal(applied,1);const [timerId,next]=[...timers].find(([,timer])=>timer.delay<1000);assert.ok(next);timers.delete(timerId);now+=next.delay;next.callback();assert.equal(requests,2);
 shown=false;visibility();assert.equal(signal.aborted,true);resolveFetch(Response.json({enabled:true,fetchedAt:now+1000,status:"receiving"}));await flush();assert.equal(applied,1);assert.equal(timers.size,0);
 shown=true;visibility();assert.equal(requests,3);stop();assert.equal(signal.aborted,true);resolveFetch(Response.json({enabled:true,fetchedAt:now+2000,status:"receiving"}));await flush();assert.equal(applied,1);assert.equal(timers.size,0);
});

test("update cursors cannot select endpoints or create distant wait deadlines",()=>{
 const now=Date.now();assert.equal(fastUpdateCursor(null,now),null);assert.equal(fastUpdateCursor("0",now),0);assert.equal(fastUpdateCursor(String(now),now),now);
 for(const value of ["-1","NaN","Infinity","https://other.test",String(now+60001),"9007199254740991",""])assert.equal(fastUpdateCursor(value,now),undefined);
});
