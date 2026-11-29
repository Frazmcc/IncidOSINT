const hour = 3_600_000;

// These are display reference points for named regions, not incident positions,
// forecast boundaries, danger areas, or inferred locations of rescue teams.
export const MOUNTAIN_AREAS = Object.freeze([
  {id:"lochaber",name:"Lochaber",lat:56.82,lon:-4.96,forecast:"https://www.sais.gov.uk/lochaber/",blog:"https://lochaberblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/west-highlands"},
  {id:"glencoe",name:"Glencoe",lat:56.64,lon:-4.96,forecast:"https://www.sais.gov.uk/glencoe/",blog:"https://glencoeblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/west-highlands"},
  {id:"ncairngorms",name:"Northern Cairngorms",lat:57.12,lon:-3.65,forecast:"https://www.sais.gov.uk/northern-cairngorms/",blog:"https://ncairngormsblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/cairngorms-np-and-monadhliath"},
  {id:"scairngorms",name:"Southern Cairngorms",lat:56.95,lon:-3.5,forecast:"https://www.sais.gov.uk/southern-cairngorms/",blog:"https://scairngormsblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/cairngorms-np-and-monadhliath"},
  {id:"meagaidh",name:"Creag Meagaidh",lat:56.94,lon:-4.6,forecast:"https://www.sais.gov.uk/creag-meagaidh/",blog:"https://meagaidhblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/west-highlands"},
  {id:"torridon",name:"Torridon",lat:57.58,lon:-5.43,forecast:"https://www.sais.gov.uk/torridon/",blog:"https://torridonblog.sais.gov.uk/",weather:"https://www.mwis.org.uk/forecasts/scottish/the-northwest-highlands"},
]);

export const WEATHER_REGIONS = Object.freeze([
  {id:"os",name:"Orkney & Shetland",lat:59.65,lon:-1.85},
  {id:"he",name:"Highlands & Eilean Siar",lat:57.7,lon:-4.7},
  {id:"gr",name:"Grampian",lat:57.25,lon:-2.7},
  {id:"st",name:"Strathclyde",lat:55.9,lon:-4.95},
  {id:"ta",name:"Central, Tayside & Fife",lat:56.5,lon:-3.35},
  {id:"dg",name:"SW Scotland, Lothian & Borders",lat:55.45,lon:-3.4},
]);

export const MOUNTAIN_SOURCES = Object.freeze([
  ...MOUNTAIN_AREAS.map(area=>({
    id:`sais-${area.id}`,kind:"conditions",areaId:area.id,name:`SAIS · ${area.name}`,
    url:`${area.blog}feed/`,home:area.forecast,intervalMs:hour,limit:24,maxBytes:524288,
    attribution:"sportscotland Avalanche Information Service",terms:"https://www.sais.gov.uk/participation-statement/",
    note:"Official condition-blog RSS. Original headline, publication time and link only; open SAIS for the full current avalanche forecast. Seasonal coverage.",
  })),
  ...WEATHER_REGIONS.map(area=>({
    id:`metoffice-${area.id}`,kind:"weather",areaId:area.id,name:`Met Office · ${area.name}`,
    url:`https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/${area.id}`,
    home:"https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings",intervalMs:900000,limit:96,maxBytes:524288,
    attribution:"Met Office · © Crown copyright",terms:"https://weather.metoffice.gov.uk/guides/rss",
    note:"Official regional warning RSS/Atom, with attribution and a direct warning link. A region marker is not the precise affected area.",
  })),
  {
    id:"sepa-levels",kind:"river",name:"SEPA river & tidal levels",
    url:"https://timeseries.sepa.org.uk/KiWIS/KiWIS?service=kisters&type=queryServices&datasource=0&request=getTimeseriesValueLayer&timeseriesgroup_id=41804&format=geojson&returnfields=timestamp,ts_value,q_code&metadata=true&md_returnfields=station_name,station_no,ts_unitsymbol",
    home:"https://waterlevels.sepa.org.uk/",intervalMs:1800000,limit:48,maxBytes:1048576,
    attribution:"© Scottish Environment Protection Agency · Open Government Licence 3.0",
    terms:"https://timeseriesdoc.sepa.org.uk/",licenceUrl:"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    note:"Official gauge observations. Values are relative to each gauge datum, not river depth, flood severity or safe-crossing advice. Readings may be provisional.",
  },
]);

export const MOUNTAIN_LINK_SOURCES = Object.freeze([
  {id:"galloway",name:"Galloway published callouts",home:"https://gallowaymrt.org.uk/callouts/",status:"link_only",note:"Official report and map links. No bulk callout republication licence established."},
  {id:"skye",name:"Skye published reports",home:"https://skyemrt.org/category/news/",status:"link_only",note:"Official links from team markers. Skye's RSS terms restrict aggregation with other feeds."},
  {id:"mrt-news",name:"mrt.news callout round-up",home:"https://mrt.news/",status:"link_only",note:"Secondary, automatically summarised public reports linked from team markers. Incomplete coverage and possible errors; verify the originating report."},
  {id:"sais-avalanches",name:"SAIS recorded avalanches",home:"https://www.sais.gov.uk/avalanche_map/",status:"link_only",note:"Official recorded-avalanche map. An avalanche report does not establish a rescue callout."},
]);
