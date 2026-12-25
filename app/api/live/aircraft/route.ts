import {parseJsonObject} from "../../../../lib/json-input";
import type {FastAircraftFeed,Track} from "../../../../lib/tracking-types";
import {runtimeEnv} from "../../../../lib/live-store";
import {combineAircraftSnapshots} from "../../../../lib/aircraft-fusion.mjs";
import {fetchWithoutRedirect} from "../../../../lib/edge-fetch.mjs";
import {fastUpdateCursor,FAST_CONNECT_TIMEOUT_MS,FAST_USER_AGENT} from "../../../../lib/aircraft-fast-policy.mjs";
import {groupFor} from "../../../../lib/tracking-core.mjs";
import fleet from "../../../../data/aircraft.json";
export const dynamic="force-dynamic";
let memo:{at:number;body:FastAircraftFeed}|null=null,pending:Promise<FastAircraftFeed>|null=null,pendingUpdate:Promise<FastAircraftFeed>|null=null;
const publicHeaders={"Cache-Control":"public, max-age=0, s-maxage=2","X-Content-Type-Options":"nosniff"};
const liveHeaders={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
function remember(body:FastAircraftFeed){
 if(memo&&!body.fetchedAt){const saved=combineAircraftSnapshots([memo.body],Date.now(),fleet);memo={at:Date.now(),body:{...body,...saved,fetchedAt:memo.body.fetchedAt}};return;}
 if(!memo||(body.fetchedAt||0)>=(memo.body.fetchedAt||0))memo={at:Date.now(),body};
}
export async function GET(request:Request){
 const requestUrl=new URL(request.url),after=fastUpdateCursor(requestUrl.searchParams.get("after"));
 if(after===undefined||requestUrl.searchParams.getAll("after").length>1)return Response.json({error:"Invalid aircraft update cursor"},{status:400,headers:liveHeaders});
 const live=after!==null,headers=live?liveHeaders:publicHeaders;
 const env=runtimeEnv(),origin=env.ADSB_FI_FAST_URL,token=env.ADSB_FI_COLLECTOR_TOKEN;
 if(!origin||!token)return Response.json({enabled:false},{headers:live?liveHeaders:{"Cache-Control":"public, max-age=0, s-maxage=60"}});
 let url:URL;try{url=new URL("/snapshot",origin);if(url.protocol!=="https:"||!/^([a-z0-9-]+\.)?onrender\.com$/.test(url.hostname)||url.username||url.password||url.port)throw Error();}catch{return Response.json({enabled:false},{headers});}
 const read=async(cursor:number|null):Promise<FastAircraftFeed>=>{
  try{
   const target=new URL(url);if(cursor!==null)target.searchParams.set("after",String(cursor));
   const response=await fetchWithoutRedirect(target,{headers:{Authorization:`Bearer ${token}`,"User-Agent":FAST_USER_AGENT,Accept:"application/json"},signal:AbortSignal.timeout(FAST_CONNECT_TIMEOUT_MS)});
   if(!response.ok)throw Error();const raw=await response.text();if(raw.length>500_000)throw Error();
   const value=parseJsonObject(raw);if(!value)throw Error();const known=new Map(fleet.map(a=>[a.icao_hex,a]));
   const fields=["id","kind","identifier","name","lat","lon","observedAt","receivedAt","speed","heading","altitude","onGround","squawk","squawkObservedAt","typeCode","timeBasis","lastSeenAt","callsign"];
   const pick=(value:unknown)=>{const r=value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};return Object.fromEntries(fields.filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));};
   const records=Array.isArray(value.records)?value.records.slice(0,200).map(pick):[];
   const unpositioned=Array.isArray(value.unpositioned)?value.unpositioned.slice(0,200).map(pick).filter(r=>typeof r.identifier==="string"&&known.has(r.identifier)&&typeof r.lastSeenAt==="number"&&Number.isFinite(r.lastSeenAt)&&Date.now()-r.lastSeenAt<=120_000&&r.lastSeenAt<=Date.now()+60_000):[];
   const filtered=combineAircraftSnapshots([{records,unpositioned}],Date.now(),fleet);
   filtered.records=filtered.records.map((r:Track)=>{const meta=known.get(r.identifier)!;return {...r,service:meta.service,category:groupFor(meta.category),fleetCategory:meta.category,territory:meta.territory,typeCode:meta.type_code||r.typeCode,notes:meta.notes,fleetStatus:meta.fleet_status,sourceUrl:meta.identity_source,fleetSource:meta.fleet_source,feedProvider:"adsb.fi"};});
   return {enabled:true,...filtered,fetchedAt:Number(value.fetchedAt)||null,nextPollAt:Number(value.nextPollAt)||null,status:typeof value.status==="string"&&["receiving","waiting","paused"].includes(value.status)?value.status:"waiting",message:String(value.message||"").slice(0,200),intervalSeconds:2.1,waitSupported:value.waitSupported===true};
  }catch{return {enabled:true,records:[],unpositioned:[],status:"waiting",message:"The free aircraft collector is waking or temporarily unavailable. Startup can take about a minute; saved positions keep their original report times.",fetchedAt:null,intervalSeconds:2.1};}
 };
 if(live){
  if(memo&&Date.now()-memo.at<2_000&&(memo.body.fetchedAt||0)>after)return Response.json(memo.body,{headers});
  // All viewers in this isolate await one collector update. A cursor never
  // creates a provider poll or changes its durable request budget.
  const update=pendingUpdate||=(read(memo?.body.fetchedAt||after));
  try{const body=await update;remember(body);return Response.json(body,{headers});}
  finally{if(pendingUpdate===update)pendingUpdate=null;}
 }
 const cache=(caches as CacheStorage&{default?:Cache}).default,key=new Request(new URL("/api/live/aircraft",request.url).href);
 try{const hit=await cache?.match(key);if(hit)return hit;}catch{}
 if(!memo||Date.now()-memo.at>=2_000){
  const snapshot=pending||=read(null);
  try{remember(await snapshot);}finally{if(pending===snapshot)pending=null;}
 }
 const response=Response.json(memo!.body,{headers});try{await cache?.put(key,response.clone());}catch{}return response;
}
