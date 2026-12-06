import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {SCOTLAND_BOUNDS,mountainCoordinate,mountainPointVisible} from "../lib/mountain-display.mjs";
import {inRegion,normalizeAircraft,aircraftPositionVisible,normalizeVessels} from "../lib/tracking-core.mjs";
import {subscription,decodePosition} from "../collector/ais-codec.mjs";

const now=Date.parse("2026-12-06T17:00:00Z");
const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),"utf8"));

test("Scotland navigation includes the Northern Isles and western islands",()=>{
  for(const [name,lat,lon] of [["Lerwick",60.15324,-1.14059],["Aith",60.28631,-1.37521],["Sumburgh",59.878899,-1.29556],["Unst",60.746716,-.853775],["Fair Isle",59.5358,-1.6281],["Foula",60.121916,-2.053439],["Kirkwall",58.98,-2.96],["St Kilda",57.815,-8.58]]){
    assert.ok(lat>=SCOTLAND_BOUNDS[0][0]&&lat<=SCOTLAND_BOUNDS[1][0]&&lon>=SCOTLAND_BOUNDS[0][1]&&lon<=SCOTLAND_BOUNDS[1][1],name);
    assert.equal(mountainCoordinate(lat,lon),true,name);
  }
  assert.equal(mountainPointVisible({layer:"river",lat:60.2593269,lon:-1.288604022,observedAt:now},now),true);
});

test("both Shetland lifeboats are subscribed and received reports pass the collector and site filters",async()=>{
  const ids=await json("../collector/cloudflare/mmsis.json"),fleet=(await json("../data/vessels.json")).records;
  for(const [mmsi,name,lat,lon] of [["232003052","Charles Lidbury",60.28631,-1.37521],["232002490","Michael and Jane Vernon",60.15324,-1.14059]]){
    const index=ids.indexOf(mmsi);assert.ok(index>=0,name);
    const batch=subscription("test-key",ids.slice(Math.floor(index/200)*200,Math.floor(index/200)*200+200));
    assert.ok(batch.FiltersShipMMSI.includes(mmsi));
    const [[south,west],[north,east]]=batch.BoundingBoxes[0];
    assert.ok(lat>=south&&lat<=north&&lon>=west&&lon<=east);
    const report=decodePosition({MessageType:"PositionReport",MetaData:{MMSI:mmsi,time_utc:new Date(now).toISOString()},Message:{PositionReport:{Latitude:lat,Longitude:lon,Valid:true,Sog:0}}},new Set(ids),now);
    assert.ok(report);const [record]=normalizeVessels([report],fleet,now);
    assert.equal(record.name,name);assert.equal(record.lat,lat);assert.equal(record.lon,lon);
  }
});

test("a received Coastguard aircraft position at Sumburgh passes tracking and display filters",async()=>{
  const fleet=await json("../data/aircraft.json"),aircraft=fleet.find(r=>r.registration==="G-MCGL");
  assert.ok(aircraft);assert.equal(inRegion(59.878899,-1.29556),true);
  const {records}=normalizeAircraft({now,ac:[{hex:aircraft.icao_hex,r:aircraft.registration,lat:59.878899,lon:-1.29556,seen_pos:0,seen:0,alt_baro:"ground"}]},fleet,now);
  assert.equal(records.length,1);assert.equal(aircraftPositionVisible(records[0],now),true);
});
