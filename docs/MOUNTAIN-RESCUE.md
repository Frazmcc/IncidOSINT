# Scotland mountain rescue and environmental map layers

The main map includes a compact **Mountain rescue** control. Layers and the main visibility switch are browser preferences; the existing sidebar remains hidden by default. Selecting a marker opens source-linked details in the existing map selection area and closes any other selected record.

The **Scotland** shortcut uses the same geographic extent as point validation, including Orkney, Shetland and the western islands. The earlier shortcut stopped at 58.9°N and excluded the Northern Isles. Facility pins remain optional and appear from zoom level 9; enabling **Coastguard bases** and **Lifeboat stations** shows the existing Sumburgh, Aith and Lerwick references. These fixed locations do not establish a live aircraft or boat position.

Shetland coverage check, 6 December 2026: the RNLI fleet service confirms Charles Lidbury (`232003052`, Aith) and Michael and Jane Vernon (`232002490`, Lerwick); both are in the collector subscriptions. The live site had no stored position for either vessel. Both aircraft providers returned an empty 80-NM area query around 60.3°N, 1.3°W during this check; this is an observation about source reception at that time, not evidence that no aircraft were operating. The SEPA feed supplied a recent Weisdale Mill observation; gauges require their layer to be enabled. The mountain directory and six SAIS regions do not supply a Shetland mountain-rescue marker. Regression tests exercise Shetland navigation, AIS subscription/decoding and aircraft acceptance with synthetic position fixtures.

## Locations and sources

- **16 mapped rescue facilities** use OpenStreetMap data: 15 `emergency=mountain_rescue` facilities from the 27 November 2026 snapshot, plus the explicitly mapped Cairngorm team-office node at St Columba’s Rescue Base, checked against the team’s official address on 29 November. Coordinates for buildings are map-feature centres, not precise entrances. Two distinct Skye facilities are retained. Unnamed facilities retain generic names. ODbL attribution and a licence link appear on the map, in each facility card, and in `data/mountain-rescue.json`.
- **20 additional directory references** retain the coordinates published by Scottish Mountain Rescue. Teams already represented by named OSM facilities are omitted from this layer to reduce duplicate pins. These points are explicitly labelled as team-directory references, not independently verified physical bases. They include support organisations and the directory's public Police/RAF entries. Neither location layer shows a live team position or rescue location.
- **Six SAIS regional reference points** link to the official avalanche forecast, field blog, MWIS forecast and recorded-avalanche map. Official, publicly advertised RSS supplies only the original latest headline, publication date and link. Full forecast text, photographs, map boundaries, third-party map keys and avalanche records are not copied. Reports older than seven days are labelled seasonal, and a blog update never establishes an avalanche warning or rescue callout. Display reference coordinates are explicitly approximate regional markers.
- **Six Scottish Met Office regional feeds** are read as RSS or Atom. Original warning text and direct warning links are retained with Met Office attribution, as required by its [RSS guidance](https://weather.metoffice.gov.uk/guides/rss). Some RSS items omit issue times; the channel/fetch time is never substituted. Warning pins identify named regions, not precise warning boundaries. Explicit expiry is honoured; cached warning listings disappear after an hour without a successful check.
- **SEPA gauge observations** use the documented `getTimeseriesValueLayer` GeoJSON query for group `41804`. Actual point coordinates, units and observation times are validated; malformed, non-numeric, future and over-24-hour readings are excluded. Duplicate stations retain the newest observation. The layer is off by default, viewport-filtered, and appears from zoom level 9. Readings over an hour old use a grey style. Values are metres above each local gauge datum, not river depth or flood severity; data may be provisional. [API documentation](https://timeseriesdoc.sepa.org.uk/api-documentation/api-endpoint-examples/time-series-data-queries/) and OGL attribution are retained.

Static directory coverage is incomplete and is not a national operational resource register. `data/mountain-rescue.json` preserves provenance for every location. Public directory facts are kept separate from ODbL-derived mapped facilities.

## Public callout reports

Relevant team markers link directly to official team websites and published callout pages, plus a clearly secondary mrt.news round-up where a matching team is listed. Their coordinates remain facility/directory locations. No report is plotted at a base as if the base were its incident location.

Galloway's callout-specific feed works but no bulk republication licence was established; its official map is linked. Skye's terms restrict merging its feed with others, so no Skye JSON/RSS content is harvested into the combined layer. mrt.news contains automated-summary errors and incomplete coverage. Its documented iframe endpoint returned `X-Frame-Options: SAMEORIGIN`; the application uses direct links, not an embed or header-stripping proxy. No source requiring registration, operational SARCALL access, a paid plan or private team data has been connected. All link-only sources are visible in **Sources & coverage**.

## Shared collection

`GET /api/mountains` reads and refreshes bounded snapshots in the existing D1 `feed_state` table, under `mountain-source-*` keys. No new schema, credentials, external collector or scheduled infrastructure is needed. Source URLs and budgets are fixed in code; request query parameters cannot alter them. Atomic reservations prevent concurrent viewers multiplying source calls. Redirects are rejected and no Site, aircraft or AIS credentials are forwarded.

| Source | Shared interval | Rolling daily cap |
| --- | --- | --- |
| Each SAIS regional RSS | 1 hour | 24 |
| Each Met Office region | 15 minutes | 96 |
| SEPA gauge layer | 30 minutes | 48 |

These are on-demand shared checks while the site is viewed. The client reads the shared API every minute, pauses with the existing update control and avoids hidden-tab polling. It does not create individual provider connections. Response sizes, feature counts and source retries are bounded. `Retry-After` is respected up to a day; malformed values cannot create an impossible retry deadline. Errors retain original publication/observation times. If D1 or live sources fail, static facilities, regional reference points and official links still work.

Aircraft, AIS, RNLI, existing incident storage and their quotas remain separate. No changes to the site's public audience, custom domain, runtime secrets or database binding are required.

## Validation

`tests/mountain-layers.test.mjs` verifies timestamp and coordinate provenance, RSS/Atom compatibility, host/link restrictions, XML limits, seasonal reports, gauge validation and expiry. `tests/mountain-store.test.mjs` runs the real Worker/D1 route against concurrent viewers, daily caps, redirects, bounded rate limits and a missing database, and checks that aircraft/AIS credentials and requests remain isolated.

Source and link review: 29 November 2026.
