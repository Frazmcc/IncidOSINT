import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {mountainAreaPoints,mountainLink,mountainRetryDelay,parseMountainConditions,parseMountainWarnings,parseMountainLevels} from "../lib/mountain-core.mjs";
import {mountainPointVisible} from "../lib/mountain-display.mjs";
import {MOUNTAIN_SOURCES} from "../lib/mountain-sources.mjs";

const now=Date.parse("2026-11-29T22:00:00Z"),day=86400000;
const source=id=>MOUNTAIN_SOURCES.find(source=>source.id===id);
const rss=items=>`<rss><channel><pubDate>${new Date(now).toUTCString()}</pubDate>${items}</channel></rss>`;

test("SAIS keeps source publication times, only official blog links, and seasonal context",()=>{
  const at=now-14*day;
  const xml=rss(`<item><title>Old snow observation</title><link>https://lochaberblog.sais.gov.uk/2026/11/old/</link><pubDate>${new Date(at).toUTCString()}</pubDate><description>Full report must not be copied.</description></item><item><title>External</title><link>https://unexpected.test/</link><pubDate>${new Date(now).toUTCString()}</pubDate></item>`);
  const result=parseMountainConditions(xml,source("sais-lochaber"),now);
  assert.equal(result.latestSourceAt,at);assert.equal(result.points.length,1);
  assert.equal(result.points[0].observedAt,at);assert.equal(result.points[0].status,"seasonal");
  assert.match(result.points[0].locationBasis,/Regional reference point/);
  assert.equal(JSON.stringify(result).includes("Full report"),false);
  assert.equal(mountainAreaPoints().length,6);
});

test("Met Office RSS and Atom keep warning links without inventing issue times or exact areas",()=>{
  const s=source("metoffice-he");
  const result=parseMountainWarnings(rss('<item><title>Yellow warning of rain</title><link>https://www.metoffice.gov.uk/weather/warnings#?id=example&amp;region=he</link><description>Warning affects the named region.</description></item>'),s,now);
  assert.equal(result.points.length,1);assert.equal(result.points[0].observedAt,null);assert.equal(result.latestSourceAt,null);
  assert.match(result.points[0].locationBasis,/not|precise/);assert.equal(result.points[0].severity,"yellow");
  const atom=`<feed xmlns="http://www.w3.org/2005/Atom"><updated>${new Date(now).toISOString()}</updated><entry><id>warning</id><title>Amber warning of snow</title><updated>${new Date(now-60000).toISOString()}</updated><link rel="alternate" href="https://weather.metoffice.gov.uk/warnings?id=example"/><summary>Official snow warning</summary></entry></feed>`;
  const parsed=parseMountainWarnings(atom,s,now);assert.equal(parsed.points.length,1);assert.equal(parsed.points[0].observedAt,now-60000);
  assert.equal(parseMountainWarnings(rss('<item><title>Red warning</title><link>https://unexpected.test/capture</link></item>'),s,now).points.length,0);
  assert.equal(parseMountainWarnings(rss(`<item><title>Red warning</title><link>https://www.metoffice.gov.uk/warnings</link><pubDate>${new Date(now+day).toUTCString()}</pubDate></item>`),s,now).points.length,0);
});

test("syndication rejects DTD, oversized input, invalid XML, and credentialed or unsafe links",()=>{
  for(const xml of ['<!DOCTYPE rss><rss><channel/></rss>',"x".repeat(524289),'<rss><channel>'])assert.throws(()=>parseMountainConditions(xml,source("sais-lochaber"),now));
  assert.equal(mountainLink("javascript:alert(1)"),null);assert.equal(mountainLink("https://user:password@example.test/"),null);
  assert.equal(mountainLink("https://wrong.test/","lochaberblog.sais.gov.uk"),null);
});

test("SEPA validates real points, local-datum units, timestamps and unique stations",()=>{
  const feature=(overrides={},geometry={type:"Point",coordinates:[-4.5,56.2]})=>({type:"Feature",geometry,properties:{timestamp:new Date(now-1800000).toISOString(),station_name:"Example gauge",station_no:"12345",ts_value:.7,q_code:254,ts_unitsymbol:"m",...overrides}});
  const result=parseMountainLevels({type:"FeatureCollection",features:[feature(),feature({timestamp:new Date(now-60000).toISOString(),ts_value:.9}),feature({station_no:"old",timestamp:new Date(now-2*day).toISOString()}),feature({station_no:"67890"},{type:"Point",coordinates:[75,25]}),feature({station_no:"34567",ts_value:"0.7"}),feature({station_no:"45678",ts_value:-999}),feature({station_no:"56789",timestamp:new Date(now+day).toISOString()})]},source("sepa-levels"),now);
  assert.equal(result.points.length,1);assert.equal(result.points[0].value,.9);assert.equal(result.points[0].observedAt,now-60000);
  assert.equal(result.points[0].layer,"river");assert.match(result.points[0].locationBasis,/not river depth/);
  assert.equal(result.points[0].status,"observed");assert.equal(result.points[0].eventType,undefined);
  assert.throws(()=>parseMountainLevels({type:"FeatureCollection",crs:{name:"EPSG:27700"},features:[]},source("sepa-levels"),now));
});

test("weather cache and gauge timestamps expire even with polling paused",()=>{
  const point={lat:57,lon:-4};
  assert.equal(mountainPointVisible({...point,layer:"weather",checkedAt:now-3600001},now),false);
  assert.equal(mountainPointVisible({...point,layer:"weather",checkedAt:now,expiresAt:now-1},now),false);
  assert.equal(mountainPointVisible({...point,layer:"river",observedAt:now-day-1},now),false);
  assert.equal(mountainPointVisible({...point,layer:"base"},now),true);
  assert.equal(mountainPointVisible({...point,layer:"team"},now),true);
});

test("provider retry deadlines stay bounded without discarding valid Retry-After",()=>{
  assert.equal(mountainRetryDelay("7200",429,900000,now),7200000);
  assert.equal(mountainRetryDelay("999999999999999",429,900000,now),3600000);
  assert.equal(mountainRetryDelay("",403,900000,now),day);
  assert.equal(mountainRetryDelay(new Date(now+2*day).toUTCString(),429,900000,now),day);
});

test("facility data preserves mapped bases and directory reference locations separately",async()=>{
  const directory=JSON.parse(await readFile(new URL("../data/mountain-rescue.json",import.meta.url),"utf8"));
  assert.equal(directory.points.filter(point=>point.layer==="base").length,16);
  assert.equal(directory.points.filter(point=>point.layer==="base"&&/Skye/.test(point.title)).length,2);
  assert.equal(new Set(directory.points.map(point=>point.id)).size,directory.points.length);
  for(const point of directory.points){assert.equal(mountainPointVisible(point,now),true);assert.ok(mountainLink(point.sourceUrl));assert.ok(point.locationBasis);if(point.layer==="team")assert.match(point.locationBasis,/not independently verified/);}
});
