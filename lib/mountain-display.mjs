const day=86400000;
// Navigation and validation share an extent that includes the Northern Isles.
/** @type {[[number, number], [number, number]]} */
export const SCOTLAND_BOUNDS=[[54.6,-8.8],[61.2,-0.4]];
export const mountainCoordinate=(lat,lon)=>typeof lat==="number"&&typeof lon==="number"&&Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=SCOTLAND_BOUNDS[0][0]&&lat<=SCOTLAND_BOUNDS[1][0]&&lon>=SCOTLAND_BOUNDS[0][1]&&lon<=SCOTLAND_BOUNDS[1][1];

export function mountainPointVisible(point,now=Date.now()){
  if(!mountainCoordinate(point?.lat,point?.lon))return false;
  if(point.layer==="river")return Number.isFinite(point.observedAt)&&point.observedAt<=now+60000&&now-point.observedAt<=day;
  if(point.layer==="weather")return Number.isFinite(point.checkedAt)&&now-point.checkedAt<=3600000&&(!point.expiresAt||point.expiresAt>now);
  return ["base","team","conditions"].includes(point.layer);
}
