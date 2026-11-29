const day=86400000;
export const mountainCoordinate=(lat,lon)=>typeof lat==="number"&&typeof lon==="number"&&Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=54.6&&lat<=61.2&&lon>=-8.8&&lon<=-0.4;

export function mountainPointVisible(point,now=Date.now()){
  if(!mountainCoordinate(point?.lat,point?.lon))return false;
  if(point.layer==="river")return Number.isFinite(point.observedAt)&&point.observedAt<=now+60000&&now-point.observedAt<=day;
  if(point.layer==="weather")return Number.isFinite(point.checkedAt)&&now-point.checkedAt<=3600000&&(!point.expiresAt||point.expiresAt>now);
  return ["base","team","conditions"].includes(point.layer);
}
