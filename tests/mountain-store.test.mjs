import test from "node:test";
import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {build} from "esbuild";
import {Miniflare} from "./helpers/miniflare.mjs";

test("mountain API shares durable leases, isolates credentials and enforces bounded retries and caps",async()=>{
  const compiled=await build({stdin:{contents:'import {GET} from "./app/api/mountains/route.ts";export default {fetch:GET};',resolveDir:process.cwd()},bundle:true,format:"esm",platform:"neutral",mainFields:["module","main"],external:["cloudflare:workers"],write:false});
  let requests=0,mode="normal";const hosts=[];
  const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:"2026-05-22",d1Databases:{DB:"mountain-test"},bindings:{ADSB_LOL_FREE_KEY:"synthetic-aircraft-secret",VESSEL_INGEST_TOKEN:"synthetic-ais-secret"},outboundService:request=>{
    const url=new URL(request.url);hosts.push(url.hostname);requests++;
    assert.ok(url.hostname.endsWith(".sais.gov.uk")||url.hostname==="www.metoffice.gov.uk"||url.hostname==="timeseries.sepa.org.uk");
    for(const name of ["Authorization","OAI-Sites-Authorization","x-api-key"])assert.equal(request.headers.get(name),null);
    assert.equal(request.method,"GET");
    if(mode==="rate")return new Response("rate limited",{status:429,headers:{"Retry-After":"999999999"}});
    if(mode==="redirect")return new Response(null,{status:302,headers:{Location:"https://unexpected.test/capture"}});
    const at=new Date(Date.now()-60000).toISOString();
    if(url.hostname==="timeseries.sepa.org.uk")return Response.json({type:"FeatureCollection",features:[{type:"Feature",geometry:{type:"Point",coordinates:[-4.5,56.2]},properties:{station_name:"Test gauge",station_no:"12345",ts_value:.7,ts_unitsymbol:"m",q_code:254,timestamp:at}}]});
    if(url.hostname==="www.metoffice.gov.uk")return new Response('<rss><channel><item><title>Yellow warning of rain</title><link>https://www.metoffice.gov.uk/weather/warnings#?id=test</link><description>Regional official warning</description></item></channel></rss>');
    return new Response(`<rss><channel><item><title>Field observation</title><link>https://${url.hostname}/2026/11/test/</link><pubDate>${new Date(at).toUTCString()}</pubDate></item></channel></rss>`);
  }});
  try{
    const db=await mf.getD1Database("DB"),first=(await readdir(new URL("../drizzle/",import.meta.url))).find(name=>name.startsWith("0000_")&&name.endsWith(".sql"));
    const sql=await readFile(new URL("../drizzle/"+first,import.meta.url),"utf8");
    for(const statement of sql.replace(/--> statement-breakpoint/g,"").split(";").map(value=>value.trim()).filter(Boolean))await db.prepare(statement).run();
    await Promise.all(Array.from({length:20},()=>mf.dispatchFetch("https://site.test/api/mountains?url=https://unexpected.test/").then(response=>response.json())));
    assert.equal(requests,13);
    let snapshot=await(await mf.dispatchFetch("https://site.test/api/mountains")).json();
    assert.equal(snapshot.points.filter(point=>point.layer==="base").length,16);
    assert.equal(snapshot.points.filter(point=>point.layer==="team").length,20);
    assert.equal(snapshot.points.filter(point=>point.layer==="conditions").length,6);
    assert.equal(snapshot.points.filter(point=>point.layer==="weather").length,6);
    assert.equal(snapshot.points.filter(point=>point.layer==="river").length,1);
    assert.ok(snapshot.sources.filter(source=>source.id.startsWith("sais-")&&source.id!=="sais-avalanches").every(source=>source.status==="connected"));
    assert.equal(JSON.stringify(snapshot).includes("synthetic-"),false);
    const observedAt=snapshot.points.find(point=>point.layer==="river").observedAt;
    await db.prepare("UPDATE feed_state SET requests=99999,next_poll_at=0 WHERE id LIKE 'mountain-source-%'").run();
    await mf.dispatchFetch("https://site.test/api/mountains");assert.equal(requests,13);
    await db.prepare("UPDATE feed_state SET requests=0,next_poll_at=0 WHERE id LIKE 'mountain-source-%'").run();mode="rate";
    const before=Date.now();await mf.dispatchFetch("https://site.test/api/mountains");assert.equal(requests,26);
    const row=await db.prepare("SELECT blocked_until FROM feed_state WHERE id='mountain-source-sepa-levels'").first();
    assert.ok(row.blocked_until<=Date.now()+86400000&&row.blocked_until>=before+86399000);
    snapshot=await(await mf.dispatchFetch("https://site.test/api/mountains")).json();
    assert.equal(snapshot.points.find(point=>point.layer==="river").observedAt,observedAt);
    await db.prepare("UPDATE feed_state SET blocked_until=0,next_poll_at=0 WHERE id LIKE 'mountain-source-%'").run();mode="redirect";
    await mf.dispatchFetch("https://site.test/api/mountains");assert.equal(requests,39);assert.equal(hosts.includes("unexpected.test"),false);
    assert.equal(hosts.some(host=>/adsb|aisstream|rnli/.test(host)),false);
  }finally{await mf.dispose();}
});

test("mountain API keeps static reference points and source links when no database is bound",async()=>{
  const compiled=await build({stdin:{contents:'import {GET} from "./app/api/mountains/route.ts";export default {fetch:GET};',resolveDir:process.cwd()},bundle:true,format:"esm",platform:"neutral",mainFields:["module","main"],external:["cloudflare:workers"],write:false});
  const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:"2026-05-22",outboundService:()=>{throw Error("No upstream request is expected without shared storage");}});
  try{
    const response=await mf.dispatchFetch("https://site.test/api/mountains"),snapshot=await response.json();
    assert.equal(response.status,200);assert.equal(snapshot.points.length,42);
    assert.ok(snapshot.sources.filter(source=>source.id.startsWith("metoffice-")).every(source=>source.status==="unavailable"));
    assert.ok(snapshot.points.filter(point=>point.layer==="conditions").every(point=>point.links.length>=3));
  }finally{await mf.dispose();}
});
