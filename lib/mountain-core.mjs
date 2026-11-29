import {XMLParser,XMLValidator} from "fast-xml-parser";
import {MOUNTAIN_AREAS,WEATHER_REGIONS} from "./mountain-sources.mjs";
import {plainText,stableIncidentId} from "./incident-core.mjs";
import {mountainCoordinate} from "./mountain-display.mjs";
export {mountainCoordinate,mountainPointVisible} from "./mountain-display.mjs";

const day=86400000;
const text=value=>value&&typeof value==="object"?value["#text"]??"":value??"";
const array=value=>Array.isArray(value)?value:value?[value]:[];

export function mountainLink(value,host){
  try{
    const url=new URL(String(text(value)).replace(/&amp;/g,"&"));
    if(url.protocol!=="https:"||url.username||url.password||url.href.length>2500)return null;
    if(host&&url.hostname!==host)return null;
    return url.href;
  }catch{return null;}
}

function timestamp(value,now){
  const raw=String(text(value)).trim();
  if(!/(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i.test(raw))return null;
  const at=Date.parse(raw);
  return Number.isFinite(at)&&at>0&&at<=now+60000?at:null;
}

function syndication(xml){
  if(typeof xml!=="string"||xml.length>524288||/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)||XMLValidator.validate(xml)!==true)throw Error("Invalid mountain syndication feed.");
  const parsed=new XMLParser({ignoreAttributes:false,processEntities:false,parseTagValue:false,trimValues:true,removeNSPrefix:true}).parse(xml);
  if(parsed.rss?.channel&&typeof parsed.rss.channel==="object"&&!Array.isArray(parsed.rss.channel))return {entries:array(parsed.rss.channel.item),atom:false};
  if(parsed.feed&&typeof parsed.feed==="object"&&!Array.isArray(parsed.feed))return {entries:array(parsed.feed.entry),atom:true};
  throw Error("Expected one RSS or Atom feed.");
}

function entryLink(entry,atom,host){
  if(!atom)return mountainLink(entry.link,host);
  for(const link of array(entry.link))if(!link?.["@_rel"]||link["@_rel"]==="alternate"){
    const url=mountainLink(link?.["@_href"],host);if(url)return url;
  }
  return null;
}

export function mountainAreaPoints(){
  return MOUNTAIN_AREAS.map(area=>({id:`conditions-${area.id}`,layer:"conditions",title:area.name,lat:area.lat,lon:area.lon,
    locationBasis:"Regional reference point; not a hazard boundary or rescue location",
    sourceName:"Scottish Avalanche Information Service",sourceId:`sais-${area.id}`,sourceUrl:area.forecast,
    attribution:"sportscotland Avalanche Information Service",status:"waiting",
    links:[{label:"Current official avalanche forecast",url:area.forecast},{label:"Official conditions blog",url:area.blog},{label:"Mountain weather forecast",url:area.weather},{label:"Recorded avalanche map",url:"https://www.sais.gov.uk/avalanche_map/"}],
  }));
}

export function parseMountainConditions(xml,source,now=Date.now()){
  const {entries,atom}=syndication(xml),area=MOUNTAIN_AREAS.find(area=>area.id===source.areaId);
  if(!area)throw Error("Unknown condition region.");
  const host=new URL(area.blog).hostname;
  const reports=entries.slice(0,30).map(entry=>({title:plainText(entry.title,200),url:entryLink(entry,atom,host),at:timestamp(entry.pubDate??entry.published??entry.updated,now)})).filter(row=>row.title&&row.url&&row.at).sort((a,b)=>b.at-a.at);
  const latest=reports[0];
  return {points:[{...mountainAreaPoints().find(point=>point.id===`conditions-${area.id}`),
    status:latest?now-latest.at<=7*day?"published":"seasonal":"waiting",
    reportTitle:latest?.title??null,reportUrl:latest?.url??null,observedAt:latest?.at??null,
  }],latestSourceAt:latest?.at??null,receivedItems:entries.length};
}

export function parseMountainWarnings(xml,source,now=Date.now()){
  const {entries,atom}=syndication(xml),area=WEATHER_REGIONS.find(area=>area.id===source.areaId);
  if(!area)throw Error("Unknown warning region.");
  const points=[],ids=new Set();let latestSourceAt=null;
  for(const entry of entries.slice(0,40)){
    const title=plainText(entry.title,240),url=entryLink(entry,atom,"www.metoffice.gov.uk")||entryLink(entry,atom,"weather.metoffice.gov.uk");
    if(!title||!url||!/\bwarning\b/i.test(title)||!/\b(?:yellow|amber|red)\b/i.test(title))continue;
    const at=timestamp(entry.pubDate??entry.published??entry.updated,now);
    const rawAt=entry.pubDate??entry.published??entry.updated;
    if(rawAt&&!at)continue;
    const expires=timestamp(entry.expires??entry.expiry,now+14*day);
    if(expires&&expires<=now)continue;
    const id=`warning-${area.id}-${stableIncidentId(url)}`;if(ids.has(id))continue;ids.add(id);
    if(at)latestSourceAt=Math.max(latestSourceAt||0,at);
    points.push({id,layer:"weather",title,lat:area.lat,lon:area.lon,region:area.name,
      summary:plainText(entry.description??entry.summary,1400),severity:title.match(/\b(yellow|amber|red)\b/i)[1].toLowerCase(),
      sourceId:source.id,sourceName:"Met Office",sourceUrl:url,attribution:source.attribution,licenceUrl:source.terms,
      observedAt:at,expiresAt:expires,locationBasis:"Regional reference point; open the official warning for its precise area and validity",status:"listed",
    });
  }
  return {points,latestSourceAt,receivedItems:entries.length};
}

export function parseMountainLevels(payload,source,now=Date.now()){
  if(payload?.type!=="FeatureCollection"||!Array.isArray(payload.features)||payload.features.length>1000)throw Error("Invalid SEPA gauge layer.");
  if(payload.crs&&!/CRS84|4326/i.test(JSON.stringify(payload.crs)))throw Error("Unexpected gauge coordinate system.");
  const points=new Map();let latestSourceAt=null;
  for(const feature of payload.features){
    const [lon,lat]=feature?.geometry?.type==="Point"&&Array.isArray(feature.geometry.coordinates)?feature.geometry.coordinates:[];
    const p=feature?.properties||{},at=timestamp(p.timestamp,now),value=p.ts_value,name=plainText(p.station_name,160),station=String(p.station_no??"");
    if(!mountainCoordinate(lat,lon)||!at||typeof value!=="number"||!Number.isFinite(value)||value<=-100||value>=200||!name||!/^\d{1,12}$/.test(station)||p.ts_unitsymbol!=="m")continue;
    latestSourceAt=Math.max(latestSourceAt||0,at);
    if(now-at>day)continue;
    const id=`sepa-${station}`,prior=points.get(id);if(prior&&prior.observedAt>=at)continue;
    points.set(id,{id,layer:"river",title:name,lat,lon,observedAt:at,value,unit:"m",qualityCode:String(p.q_code??""),
      sourceId:source.id,sourceName:"SEPA",sourceUrl:source.home,attribution:source.attribution,licenceUrl:source.licenceUrl,
      locationBasis:"Published gauge location; level above local gauge datum, not river depth",status:now-at>3600000?"older":"observed",
    });
  }
  return {points:[...points.values()].slice(0,600),latestSourceAt,receivedItems:payload.features.length};
}

export function mountainRetryDelay(header,status,intervalMs,now=Date.now()){
  const raw=String(header||"").trim(),seconds=/^\d{1,9}$/.test(raw)?Number(raw):NaN;
  const date=raw&&!Number.isFinite(seconds)?Date.parse(raw):NaN;
  const requested=Number.isFinite(seconds)?seconds*1000:Number.isFinite(date)?Math.max(0,date-now):0;
  return Math.min(86400000,Math.max(status===401||status===403?86400000:status===429?3600000:intervalMs,requested));
}
