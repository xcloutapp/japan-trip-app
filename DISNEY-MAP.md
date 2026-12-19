# Disney park maps

Open Disney Day → Park map. The classic tile map and the whole day plan are available above the sheet. The map uses the phone's current position when the browser has a recent, sufficiently accurate fix near a walkway. Otherwise it estimates from a completed stop or the gate. The locate button centres the map. Raw positions stay in memory on the phone.

The tilted view compresses the vertical axis and raises illustrated roofs. Both views use the same route. Pin numbers are minutes. A tilde marks an estimate, a question mark means unknown and × means unavailable. Tap a pin for details. Voting and the original ranking remain separate from browsing the park. Choosing a new ride or marking it done adds it to the shared day. Saved ordering takes priority over automatic suggestions when feasible.

## Data and limits

Park shapes and pedestrian links in [tdl.json](data/tdl.json) and [tds.json](data/tds.json) are derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The JSON files are the editable derived databases. Coordinates are in local metres from the origin using the transform in js/disney-paths.js. Layers are SVG path strings. The graph stores the largest connected component of mapped footways, pedestrian lines and steps within the park outlines (ways 1282875870 and 203538370). Rows hold x, y and the indices of adjacent nodes with higher indices. Paths are treated as bidirectional.

Attraction names and approximate positions come from [ThemeParks.wiki](https://themeparks.wiki/) park children, matched by local catalogue ID. Attraction pins use a nearby connected path, with a leader line when displaced. The decorative landmarks are illustrative. Distances use a 65 m/min pace. Indoor positions, queue entrances, stairs, temporary restrictions and one-way flows require local judgement. Follow signs and staff directions. The map is not an accessible routing service.

The map ranks up to three successive stops using the day plan, priorities, waits, path lengths and the next timed stop. Uncatalogued durations default to 10 minutes and unknown queues use a planning estimate. The app cannot verify a booking with the resort. Return windows come from the family planner. Review the day plan after changes.

Before release, verify both views and classic mode on a phone, deny location, try offline after caching, and check route endpoints against park signs. Run node tools/release.mjs when updating offline files.
