import directory from "../data/mountain-rescue.json";
import type {MountainPoint} from "./mountain-types";
import {MOUNTAIN_SOURCES,MOUNTAIN_LINK_SOURCES} from "./mountain-sources.mjs";
import {mountainAreaPoints,mountainPointVisible,mountainRetryDelay,parseMountainConditions,parseMountainWarnings,parseMountainLevels} from "./mountain-core.mjs";
import {RESERVE_POLL_SQL,DAY_MS} from "./tracking-core.mjs";
import {fetchWithoutRedirect} from "./edge-fetch.mjs";

type Row={id:string;snapshot:string;fetched_at:number;next_poll_at:number;window_start:number;requests:number;blocked_until:number;last_error:string|null};
type Result={points:MountainPoint[];latestSourceAt:number|null;receivedItems:number};
function stored(row?:Row){try{const data=JSON.parse(row?.snapshot||"{}");return Array.isArray(data.points)?data:{points:[]};}catch{return {points:[]};}}

async function limitedText(response:Response,limit:number){
  if(Number(response.headers.get("Content-Length")||0)>limit)throw Error("Oversized mountain source.");
  if(!response.body)throw Error("Empty mountain source.");
  const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,result="";
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit)throw Error("Oversized mountain source.");result+=decoder.decode(value,{stream:true});}return result+decoder.decode();}
  finally{await reader.cancel().catch(()=>{});}
}

// One fixed, durable reservation per source. No visitor-supplied URL, credential,
// provider subscription, new schema, or change to aircraft/AIS quotas.
export async function refreshMountainFeeds(db:D1Database,now=Date.now()){
  const rows=await db.prepare("SELECT * FROM feed_state WHERE id LIKE 'mountain-source-%'").all<Row>();
  const known=new Map((rows.results||[]).map(row=>[row.id,row]));
  await Promise.allSettled(MOUNTAIN_SOURCES.map(async source=>{
    const id=`mountain-source-${source.id}`,before=known.get(id);
    if(before&&(before.next_poll_at>now||before.blocked_until>now||(before.requests>=source.limit&&now-before.window_start<DAY_MS)))return;
    if(!before)await db.prepare("INSERT INTO feed_state(id,snapshot) VALUES(?,'{}') ON CONFLICT(id) DO NOTHING").bind(id).run();
    if(!await db.prepare(RESERVE_POLL_SQL).bind(now+source.intervalMs,now-DAY_MS,now,id,source.limit).first())return;
    try{
      const response=await fetchWithoutRedirect(source.url,{headers:{Accept:source.kind==="river"?"application/geo+json, application/json":"application/rss+xml, application/atom+xml, application/xml, text/xml","User-Agent":"IncidOSINT/1.0 (+https://incidosint.com/)"},signal:AbortSignal.timeout(8000)});
      if(!response.ok){
        const until=now+mountainRetryDelay(response.headers.get("Retry-After"),response.status,source.intervalMs,now);
        await response.body?.cancel().catch(()=>{});
        await db.prepare("UPDATE feed_state SET blocked_until=?,last_error=? WHERE id=?").bind(until,`Source returned HTTP ${response.status}; previous publication times retained.`,id).run();return;
      }
      const body=await limitedText(response,source.maxBytes);
      const result:Result=source.kind==="river"?parseMountainLevels(JSON.parse(body),source,now):source.kind==="weather"?parseMountainWarnings(body,source,now):parseMountainConditions(body,source,now);
      const snapshot=JSON.stringify({...result,points:result.points.map(point=>({...point,checkedAt:now}))});
      await db.prepare("UPDATE feed_state SET snapshot=?,fetched_at=?,blocked_until=0,last_error=NULL WHERE id=?").bind(snapshot,now,id).run();
    }catch{await db.prepare("UPDATE feed_state SET blocked_until=?,last_error=? WHERE id=?").bind(now+source.intervalMs,"Source unavailable or invalid; original publication times retained.",id).run();}
  }));
}

export async function mountainSnapshot(db:D1Database|null,now=Date.now()){
  const rows=db?await db.prepare("SELECT * FROM feed_state WHERE id LIKE 'mountain-source-%'").all<Row>():{results:[] as Row[]};
  const map=new Map((rows.results||[]).map(row=>[row.id,row]));
  const points=new Map<string,MountainPoint>([...directory.points as MountainPoint[],...mountainAreaPoints() as MountainPoint[]].map(point=>[point.id,point]));
  const sources=MOUNTAIN_SOURCES.map(source=>{
    const row=map.get(`mountain-source-${source.id}`),data=stored(row);
    for(const point of data.points)if(mountainPointVisible(point,now))points.set(point.id,point);
    const capped=Boolean(row&&row.requests>=source.limit&&now-row.window_start<DAY_MS);
    const old=Boolean(data.latestSourceAt&&now-data.latestSourceAt>(source.kind==="conditions"?7*DAY_MS:DAY_MS));
    return {id:source.id,name:source.name,home:source.home,note:source.note,checkedAt:row?.fetched_at||null,latestSourceAt:data.latestSourceAt||null,
      status:!db?"unavailable":row?.last_error||capped?"paused":!row?.fetched_at?"waiting":old?"seasonal":"connected",
      message:row?.last_error||"",requestsUsed:row?.requests||0,limit:source.limit,
      nextCheckAt:row?Math.max(row.next_poll_at,row.blocked_until,capped?row.window_start+DAY_MS:0):null};
  });
  return {points:[...points.values()],sources:[...sources,...MOUNTAIN_LINK_SOURCES],servedAt:now,
    message:"Rescue facilities, team-directory references, regional conditions, regional weather warnings and gauge observations are distinct. None establishes a live rescue callout.",
    directory:directory.metadata};
}
