export type MountainLayerId="base"|"team"|"conditions"|"weather"|"river";
export type MountainPoint={
  id:string;layer:MountainLayerId;title:string;lat:number;lon:number;
  sourceId?:string;sourceName:string;sourceUrl:string;attribution:string;licenceUrl?:string;
  locationBasis:string;links?:{label:string;url:string}[];snapshotAt?:string;
  reportTitle?:string|null;reportUrl?:string|null;observedAt?:number|null;checkedAt?:number;
  summary?:string;severity?:string;region?:string;expiresAt?:number|null;status?:string;
  value?:number;unit?:string;qualityCode?:string;
};
export type MountainSource={id:string;name:string;home:string;note:string;status:string;checkedAt?:number|null;latestSourceAt?:number|null;message?:string;nextCheckAt?:number|null;requestsUsed?:number;limit?:number};
export type MountainSnapshot={points:MountainPoint[];sources:MountainSource[];servedAt:number;error?:string;message?:string};
