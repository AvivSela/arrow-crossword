# 0002. Derive arrows and cell roles; never store them

> **Status:** accepted.

- **Context:** Storing direction, arrows or a cell's role next to the path would create a second source of truth that can disagree with the geometry.
- **Decision:** Only `cells` (block/open) and placements (`clueCellPos`, `path`, `clueId`) are stored. Direction comes from consecutive path coordinates (`direction(from, to)`); a cell's role and bent arrows are computed at render time (`analyzeBoard`, `getCellInfo`).
- **Consequences:** Geometry has one source of truth. Malformed paths crash rendering, so validate (`src/validateBoard.js`) before writing.
