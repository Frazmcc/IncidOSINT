"use client";

import {useEffect,useMemo,useRef,useState,type RefObject} from "react";
import type * as Leaflet from "leaflet";
import {ChevronDown,Clock3,ExternalLink,LocateFixed,MountainSnow,RefreshCw,X} from "lucide-react";
import directory from "../data/mountain-rescue.json";
import {mountainPointVisible,SCOTLAND_BOUNDS} from "../lib/mountain-display.mjs";
import type {MountainLayerId,MountainPoint,MountainSnapshot} from "../lib/mountain-types";
import {useStoredFlag} from "../hooks/use-stored-flag";

const initial:MountainSnapshot={points:directory.points as MountainPoint[],sources:[],servedAt:0};
const labels:Record<MountainLayerId,string>={base:"Mapped rescue facilities",team:"Team directory locations",conditions:"Mountain conditions",weather:"Regional weather warnings",river:"River & tidal gauges"};
const kinds:MountainLayerId[]=["base","team","conditions","weather","river"];
const esc=(value:unknown)=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const href=(value:string|undefined|null)=>{try{const url=new URL(value||"");return url.protocol==="https:"&&!url.username&&!url.password?url.href:undefined;}catch{return undefined;}};
const date=(value:number|string)=>new Date(value).toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Europe/London"});
const paths:Record<MountainLayerId,string>={
  base:'<path d="m2 19 7-13 5 8 3-5 5 10Z"/><path d="M10 10v6m-3-3h6"/>',
  team:'<path d="m2 19 7-13 5 8 3-5 5 10Z"/><path d="M9 4V1m-3 2h6"/>',
  conditions:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 4 4-4M8 20l4-4 4 4M3 11l5-1-1-5M21 13l-5 1 1 5M7 19l1-5-5-1M17 5l-1 5 5 1"/>',
  weather:'<path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3h.01"/>',
  river:'<path d="M2 9c3-4 5 4 8 0s5 4 8 0 4 0 4 0M2 15c3-4 5 4 8 0s5 4 8 0 4 0 4 0"/>',
};

function useMountainFeed(paused:boolean){
  const [data,setData]=useState<MountainSnapshot>(initial),[error,setError]=useState("");
  useEffect(()=>{
    if(paused)return;
    const controller=new AbortController();let active=true,busy=false;
    async function refresh(){
      if(busy||document.visibilityState==="hidden")return;busy=true;
      try{
        const response=await fetch("/api/mountains",{signal:controller.signal}),value:MountainSnapshot=await response.json();
        if(!response.ok||!Array.isArray(value.points)||!Array.isArray(value.sources))throw Error();
        if(active){setData(value);setError("");}
      }catch{if(active&&!controller.signal.aborted)setError("Live mountain updates are temporarily unavailable. Official source links remain available.");}
      finally{busy=false;}
    }
    void refresh();const timer=setInterval(()=>void refresh(),60000);document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[paused]);
  return {data,error};
}

function MountainDetail({point,sourceStatus,now,onClose}:{point:MountainPoint;sourceStatus?:string;now:number;onClose:()=>void}){
  const source=href(point.sourceUrl),licence=href(point.licenceUrl),report=href(point.reportUrl);
  const kind=point.layer;
  const heading=kind==="base"?"MAPPED RESCUE FACILITY":kind==="team"?"TEAM DIRECTORY REFERENCE":kind==="conditions"?"REGIONAL MOUNTAIN CONDITIONS":kind==="weather"?"REGIONAL WEATHER WARNING":"RIVER / TIDAL GAUGE";
  return <article className={`selection-card mountain-detail mountain-detail-${kind}`} aria-label="Selected mountain information">
    <button className="selection-close icon-button" aria-label="Close mountain information" onClick={onClose}><X size={19}/></button>
    <span className="eyebrow"><MountainSnow size={15}/>{heading}</span>
    <h2>{point.title}</h2><p className="selection-subtitle">{point.sourceName}</p>
    {kind==="river"&&<><div className={`mountain-reading ${now-(point.observedAt||0)>3600000?"mountain-reading-old":""}`}><strong>{point.value?.toFixed(3)}</strong><span>m above local gauge datum</span></div><p className="record-note">Gauge level is not river depth or a flood-warning category. Readings may be provisional and do not establish whether a crossing is safe.</p></>}
    {kind==="conditions"&&<><p className="mountain-context">Official avalanche forecasts and field observations for this region.</p>{point.reportTitle&&<div className="mountain-update"><span>{now-(point.observedAt||0)>7*86400000?"Last seasonal field update":"Latest published field update"}</span>{report?<a href={report} target="_blank" rel="noreferrer">{point.reportTitle}<ExternalLink size={13}/></a>:<strong>{point.reportTitle}</strong>}</div>}<p className="record-note">The marker is a regional reference point. Open the current SAIS forecast for avalanche hazard, affected aspects, elevations and validity. A blog update is a field observation, not an avalanche warning.</p></>}
    {kind==="weather"&&<><p className={`mountain-warning-level level-${point.severity}`}>{point.severity} warning · {point.region}</p><p className="mountain-warning-text">{point.summary}</p><p className="record-note">This pin identifies the named region, not the warning boundary. Open the Met Office warning for its precise affected area and valid times.</p></>}
    {(kind==="base"||kind==="team")&&<><p className="mountain-context">{kind==="base"?"A publicly mapped rescue building or post.":"A team location published in the Scottish Mountain Rescue directory. This reference point has not been verified as a physical base."}</p><p className="record-note">This is not a rescue location or a live team position. Public callout reports can be delayed or incomplete. A secondary round-up may contain automated-summary errors; check the original team report.</p></>}
    <dl>
      {point.observedAt&&<div><dt>{kind==="river"?"Reading observed":"Published"}</dt><dd>{date(point.observedAt)}</dd></div>}
      {point.checkedAt&&<div><dt>Source checked</dt><dd>{date(point.checkedAt)}</dd></div>}
      {point.snapshotAt&&<div><dt>Directory snapshot</dt><dd>{new Date(point.snapshotAt).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"Europe/London"})}</dd></div>}
      <div><dt>{kind==="conditions"||kind==="weather"||kind==="team"?"Reference point":"Mapped coordinates"}</dt><dd>{point.lat.toFixed(5)}, {point.lon.toFixed(5)}</dd></div>
    </dl>
    <p className="mountain-location-basis">{point.locationBasis}</p>
    {(kind==="weather"||kind==="river")&&!mountainPointVisible(point,now)&&<p className="incident-warning">This cached record has expired from the map. Open the official source for the latest information.</p>}
    {sourceStatus==="paused"&&<p className="incident-warning">Source updates are paused. Check the original source for the latest information.</p>}
    <div className="mountain-detail-links">{source&&<a className="mountain-primary-link" href={source} target="_blank" rel="noreferrer">{kind==="conditions"?"Current SAIS avalanche forecast":kind==="weather"?"Open official weather warning":kind==="river"?"Open SEPA water levels":kind==="team"?"Open official team directory":"View mapped source"}<ExternalLink size={14}/></a>}{point.links?.filter(link=>href(link.url)&&link.url!==source).map(link=><a key={link.url} href={href(link.url)} target="_blank" rel="noreferrer">{link.label}<ExternalLink size={13}/></a>)}</div>
    <p className="incident-attribution">{point.attribution}{licence&&<> · <a href={licence} target="_blank" rel="noreferrer">Terms / licence</a></>}</p>
  </article>;
}

export function MountainLayer({mapRef,ready,showLabels,paused,now,selected,onSelect,onClose}:{
  mapRef:RefObject<Leaflet.Map|null>;ready:boolean;showLabels:boolean;paused:boolean;now:number;
  selected:MountainPoint|null;onSelect:(point:MountainPoint)=>void;onClose:()=>void;
}){
  const {data,error}=useMountainFeed(paused),[open,setOpen]=useState(false);
  const [enabled,setEnabled]=useStoredFlag("incidosint-mountains-v1"),[bases,setBases]=useStoredFlag("incidosint-mountain-bases-v1"),[teams,setTeams]=useStoredFlag("incidosint-mountain-teams-v1"),[conditions,setConditions]=useStoredFlag("incidosint-mountain-conditions-v1"),[warnings,setWarnings]=useStoredFlag("incidosint-mountain-warnings-v1"),[hideGauges,setHideGauges]=useStoredFlag("incidosint-mountain-hide-gauges-v1");
  const flags=useMemo(()=>({base:bases,team:teams,conditions,weather:warnings,river:!hideGauges}),[bases,teams,conditions,warnings,hideGauges]);
  const toggles:Record<MountainLayerId,(value:boolean)=>void>={base:setBases,team:setTeams,conditions:setConditions,weather:setWarnings,river:value=>setHideGauges(!value)};
  const selectRef=useRef(onSelect),currentTime=useRef(now),layer=useRef<Leaflet.LayerGroup|null>(null),markers=useRef(new Map<string,{marker:Leaflet.Marker;html:string;tooltip:string}>());
  useEffect(()=>{selectRef.current=onSelect;},[onSelect]);
  useEffect(()=>{currentTime.current=now;},[now]);
  const selectedId=selected?.id;
  const currentSelected=selected?data.points.find(point=>point.id===selected.id)||selected:null;
  const counts=useMemo(()=>Object.fromEntries(kinds.map(kind=>[kind,data.points.filter(point=>point.layer===kind&&mountainPointVisible(point,now)).length])),[data.points,now]);
  // Expiry is checked by the existing ten-second map clock, independently of
  // polling or the pause toggle. River stations only draw within the viewport.
  const visiblePoints=useMemo(()=>data.points.filter(point=>mountainPointVisible(point,now)),[data.points,now]);
  useEffect(()=>{
    const map=mapRef.current;if(!ready||!map)return;
    const entries=markers.current,group=window.L.layerGroup().addTo(map);layer.current=group;
    return()=>{group.remove();entries.clear();layer.current=null;};
  },[mapRef,ready]);
  useEffect(()=>{
    const map=mapRef.current,group=layer.current;if(!ready||!map||!group)return;
    const L=window.L,entries=markers.current;
    function draw(){
      const bounds=map!.getBounds().pad(.08),zoom=map!.getZoom(),wanted=new Set<string>();
      if(enabled)for(const point of visiblePoints){
        if(!flags[point.layer]||!bounds.contains([point.lat,point.lon])||(point.layer==="river"&&zoom<9))continue;
        wanted.add(point.id);let entry=entries.get(point.id);
        const kind=point.layer,old=kind==="river"&&currentTime.current-(point.observedAt||0)>3600000;
        const tone=kind==="weather"&&["red","amber","yellow"].includes(point.severity||"")?` severity-${point.severity}`:"";
        const html=`<span class="mountain-marker mountain-marker-${kind}${tone}${old?" mountain-marker-old":""}${selectedId===point.id?" mountain-marker-selected":""}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths[kind]}</svg></span>`;
        if(!entry){entry={marker:L.marker([point.lat,point.lon],{keyboard:true,zIndexOffset:650,title:`${point.title} · ${labels[kind]}`}),html:"",tooltip:""};entries.set(point.id,entry);group!.addLayer(entry.marker);}
        const marker=entry.marker;
        if(entry.html!==html){marker.setIcon(L.divIcon({className:"mountain-marker-wrap",html,iconSize:[25,25],iconAnchor:[12,12]}));entry.html=html;}
        marker.options.title=`${point.title} · ${labels[kind]}`;
        marker.off("click");marker.on("click",()=>{setOpen(false);selectRef.current(point);});
        const tooltip=esc(`${point.title} · ${kind==="river"?`${point.value?.toFixed(2)} m · gauge level`:kind==="team"?"team reference":kind==="conditions"?"regional conditions":kind==="base"?"rescue facility":"regional warning"}`),key=`${tooltip}:${showLabels&&zoom>=9}`;
        if(entry.tooltip!==key){marker.unbindTooltip();marker.bindTooltip(tooltip,{permanent:showLabels&&zoom>=9,direction:"right",offset:[9,0],className:"track-label"});entry.tooltip=key;}
      }
      for(const [id,entry] of entries)if(!wanted.has(id)){group!.removeLayer(entry.marker);entries.delete(id);}
    }
    draw();map.on("moveend",draw);
    return()=>{map.off("moveend",draw);};
  },[mapRef,ready,enabled,flags,visiblePoints,showLabels,selectedId]);

  return <>
    <div className="mountain-map-controls">
      <button className={`mountain-menu-button ${enabled?"mountain-menu-enabled":""}`} onClick={()=>setOpen(value=>!value)} aria-expanded={open} aria-controls="mountain-map-panel"><MountainSnow size={18}/><span>Mountain rescue</span><ChevronDown size={14}/></button>
      {open&&<section id="mountain-map-panel" className="mountain-map-panel" aria-label="Mountain rescue map layers">
        <div className="mountain-panel-heading"><div><span className="eyebrow">SCOTLAND</span><h2>Rescue & mountain context</h2></div><button className="icon-button" aria-label="Close mountain layers" onClick={()=>setOpen(false)}><X size={18}/></button></div>
        <p>Rescue locations, regional conditions and observations. Public reports open from team markers.</p>
        <div className="mountain-panel-actions"><label><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>Show mountain layers</label><button title="Show all Scotland, including Orkney and Shetland" onClick={()=>{setEnabled(true);mapRef.current?.fitBounds(SCOTLAND_BOUNDS,{padding:[40,40]});}}><LocateFixed size={14}/>Scotland</button></div>
        <div className="mountain-layer-toggles">{kinds.map(kind=><label key={kind}><span className={`mountain-layer-key mountain-marker-${kind}`}><svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{__html:paths[kind]}}/></span><span>{labels[kind]}</span><b>{counts[kind]||0}</b><input type="checkbox" checked={flags[kind]} disabled={!enabled} onChange={event=>toggles[kind](event.target.checked)}/></label>)}</div>
        <p className="mountain-panel-note">Gauges appear from zoom level 9. Region markers are reference points; they do not show exact hazard boundaries. These layers do not indicate a live rescue.</p>
        {error&&<p className="incident-warning" role="status">{error}</p>}
        {data.sources.some(source=>source.status==="unavailable")&&<p className="incident-warning">Live sources are unavailable. Static locations and source links remain visible.</p>}
        <div className="mountain-panel-footer"><span>{paused?<Clock3 size={13}/>:<RefreshCw size={13}/>} {paused?"Updates paused":data.servedAt?"Shared source checks":"Checking sources…"}</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OSM contributors</a></div>
        <details className="mountain-source-list"><summary>Sources & coverage</summary><p>Mapped facilities are incomplete. Directory references have not been verified as bases. Condition blogs are seasonal. River levels are provisional observations, not flood alerts.</p>{data.sources.map(source=><div key={source.id}><a href={href(source.home)} target="_blank" rel="noreferrer">{source.name}</a><span>{source.status.replaceAll("_"," ")}</span><small>{source.note}</small>{source.checkedAt&&<small>Checked {date(source.checkedAt)}</small>}{source.message&&<small className="incident-warning">{source.message}</small>}</div>)}<a href="https://www.scottishmountainrescue.org/facts-and-statistics/" target="_blank" rel="noreferrer">Scottish Mountain Rescue annual statistics</a></details>
      </section>}
    </div>
    {currentSelected&&<MountainDetail point={currentSelected} now={now} sourceStatus={data.sources.find(source=>source.id===currentSelected.sourceId)?.status} onClose={onClose}/>}
    <span className="mountain-attribution">{enabled&&<>Rescue locations: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OSM contributors · ODbL</a> · <a href="https://www.scottishmountainrescue.org/teams/" target="_blank" rel="noreferrer">SMR</a></>}</span>
  </>;
}

