# Map pin grouping: how bridge pins combine

**Status:** live on the website's street map (`/bridges`) since 2026-12-11 (commit 418359f). The iOS app has no
grouping today. This doc is the reference for reviewing the behaviour and, if we want it, porting
it to the app. All numbers below are what the website does now.

**Code:**
- Rules (pure geometry, no DOM): `src/components/map/pinGroupLayout.ts`
- Drawing, animation and clicks: `src/components/map/bridgePinGroups.ts`
- Wiring and the hover card: `src/components/BridgeMap.tsx`
- Tests: `src/components/map/pinGroupLayout.test.mjs` (`npm test`)

## Why

At the zoom levels people actually use, several bridges sit within a pin's width of each other:
- the St. Catharines chain;
- Port Colborne's three (7-22 px apart on a phone's opening view);
- the Victoria pair;
- Kahnawake CP 7A/7B, about 9 m apart.

Their pins piled on top of each other, and the one underneath was unreadable. We tried moving
pins apart (spreading them along the canal, stacking them); it looked broken, because the pins
no longer sat on their bridges. So pins never move. When they overlap too much, they combine into
one group pin instead.

## What it looks like

| Zoomed out: groups of 4 and 3 on the Welland Canal | After clicking the St. Catharines group |
|---|---|
| ![Grouped pins on the Welland Canal](map-pin-grouping/live-welland-grouped.png) | ![The group separated](map-pin-grouping/live-after-click.png) |

Hovering a group shows its bridges:

![A group's hover card](map-pin-grouping/live-hover-list.png)

Mockups of the chosen design ("B1", first row) on the dark map and in light mode. The status
combinations are made up to show every case. They were drawn at 30 px and 38 px; desktop pins are
now 34 px.

![B1 group pins, dark](map-pin-grouping/mockup-dark.png)
![B1 group pins, light](map-pin-grouping/mockup-light.png)

## Sizes

| | Mouse (desktop) | Touch (phones) |
|---|---|---|
| Pin disc at zoom 6.9 and above | 34 px | 38 px (the app's 38 pt) |
| Pin disc at zoom 6.2 and below | 30.6 px (90%) | 34.2 px (90%) |
| Group count text | 11 px bold | 12 px bold |

- **Zoom scale:** between zoom 6.2 and 6.9 the scale is a smoothstep from 0.9 to 1.0
  (`pinScale`): `s = 0.9 + 0.1 · p²(3 − 2p)`, with `p = (zoom − 6.2) / 0.7`.
- **Group pins** are always exactly the size of a bridge pin at the same zoom.
- **Zoom levels** are Mapbox's (512 px tiles). At latitude φ, one screen point covers
  `40,075,016.686 · cos φ / (512 · 2^zoom)` metres.

## The grouping rule

**Overlap** between two pins = `1 − (distance between their centres on screen) / (disc diameter)`,
using the disc size at the current zoom. Pins that just touch have 0% overlap. Pins drawn exactly
on top of each other have 100%.

- **Combine:** two pins combine when their overlap is more than **40%**, i.e. their centres are
  closer than **0.60 × disc** (20.4 px for a 34 px disc).
- **Separate:** pins that are already in one group stay together until their overlap drops below
  **25%**, i.e. their centres are **0.75 × disc** apart or more (25.5 px). The gap between 40%
  and 25% is hysteresis: pinching right at the threshold never makes pins flicker between
  combined and separate.
- **Chaining:** if A overlaps B and B overlaps C, all three are one group even if A and C don't
  overlap.
- **When:** the rule is evaluated on every camera change, synchronously, with every bridge's
  current screen point.

```
on every camera change:
    disc   = baseDisc × pinScale(zoom)            // 34 or 38 × 0.9…1.0
    P[i]   = screen point of bridge i
    before = the group each bridge was in after the previous pass
    union-find over every pair (i, j):
        d = |P[i] − P[j]|
        if d < 0.60 × disc:                       join(i, j)   // > 40% overlap
        elif d < 0.75 × disc and before[i] == before[j]: join(i, j)   // still > 25%: stay together
    each set of 2+ bridges is a group; every other bridge is a normal pin
```

**Where a group pin sits:** in the middle of its bridges, the midpoint of two or the centroid of
three or more, taken on the flat (Web Mercator) map (`groupCentre`). It is not snapped to one of
the bridges.

## What a group pin shows (design "B1")

The pin is the normal disc: black on the dark map, white in light mode, with the same shadow.
- **The ring:** the status icon's ring is cut into one equal arc per bridge.
- **The count:** the number of bridges sits in the middle, white on the dark map. The mockup's
  light-mode version uses #1C1C1E.
- **Same-status groups** look the same way, just with every arc in one colour.

**Arc colours.** Each arc is that bridge's status colour at full strength, from
`bridge-up-app/docs/status-colours.json`:
- **Closing soon:** the warning triangle's colour, solid yellow on dark (#FFD600) and orange in
  light (#FF8D28). It is never half green, half yellow.
- **Closing** uses Closed's red.

**Arc order.**
- **Two bridges:** the ring is cut across the line joining them, and each half faces its own
  bridge. A north/south pair splits top/bottom with the northern bridge on top, and a diagonal
  pair splits diagonally. The rotation is recomputed from the two bridges' screen points as the
  map moves (`pairRotation`): `rotation = atan2(a.x − b.x, b.y − a.y) − 90°` (screen y down,
  degrees clockwise). Screen points follow the map's rotation, so on a rotated map each half
  still faces its own bridge. Below 1 px apart the Mercator positions, turned by the map's bearing,
  are used instead, to avoid jitter.
- **Three or more:** the arcs go in route order, clockwise from 12 o'clock (`routeOrder`). On
  the Welland Canal that's north to south; on the St. Lawrence it's west to east. A group whose
  mean longitude is west of 77°W counts as the canal.

**Geometry, as fractions of the disc diameter D.**
- The icon box is 0.976 D, so the ring's outer diameter is 0.736 D, the app's 28/38.
- The ring's centre line has radius 0.3375 D and its stroke is 0.061 D wide.
- The arcs have round caps, with a 1.8 px visible gap at each cut.
- An arc too short for its gaps, such as one growing in during an animation, is drawn as a dot.

**Accessibility.** A group pin is a button. Its label lists every bridge with its status, for
example "3 bridges: Main St., Closed now; Mellanby Ave., Open now; Clarence St., Open now. Zoom in
to separate them." The label is translated (en/fr/es), and Enter or Space acts like a click.

## Animation

Each change takes **200 ms**. Two things are always true:
- No pin or group ever goes see-through or blank mid-change.
- Two different counts never show at once.

The changes:
- **Combining:** the pin nearest the new middle becomes the group disc and glides to the middle.
  The other pins slide in underneath it, and its icon cross-fades into the cut ring. The count
  fades in only after any old count has gone.
- **Separating:** the disc glides from the middle to the bridge that's left as a single pin, or
  to a new sub-group's middle. The other pins slide out from under it to their bridges.
- **Gaining or losing a bridge:** the disc glides to the new middle and the arcs morph. Arcs
  present before and after resize, a joining arc grows from nothing, a leaving arc shrinks away,
  and colours blend around the hue wheel. If the ring would have to spin more than 100°, it
  cross-fades instead.
- **A status change:** the affected arc recolours in place.
- **Reduced motion:** with the system setting on, every change is instant.

At rest, every single pin is exactly on its bridge and every group pin exactly in the middle of
its bridges (measured within 0.7 px, which is the map's whole-pixel rounding).

## Clicking (or tapping) a group

1. **Target zoom.**
   - **Rule:** the smallest zoom at which every pair of the group's bridges is at least one disc
     plus a **6 px gap** apart. The closest pair decides. The disc is taken at that zoom's scale.
   - **Cap:** zoom 19. Kahnawake 7A/7B part at about 17.8 on desktop and 18.0 on touch.
   - **Above the cap:** a group that would need more than zoom 19 opens its list instead. None do
     today.
2. **Motion.** The camera never pans and zooms at the same time, because that makes points swing
   out and back along a curve. It reads as disorienting.
   - **Zoom in place:** if every bridge would land inside the clear area (below the header, above
     the region cards or chips) when zooming around the group's middle, the map zooms straight in
     around that point (600 ms). The group stays exactly where you clicked and its bridges spread
     out from it.
   - **Slide, then zoom:** otherwise it first slides in a straight line at the current zoom,
     putting the group in the middle of the clear area (300 ms), then zooms in around it (600 ms).
   - **Too spread out:** if the bridges can't all fit at the target zoom, it frames their bounds
     at the largest zoom that fits instead. The Montréal-area group of five does this and needs a
     second click for the Victoria pair.
3. **Double-tap or double-click.** This counts as one click. The map's own double-tap zoom is
   paused while the click zoom runs, and a second tap that interrupts the animation resumes the
   same zoom instead of starting another. The group starts splitting before the zoom ends (on a
   phone about the last 0.6 zoom levels), so the second tap can land on one of its bridges'
   own pins. That also resumes the zoom and doesn't open the bridge's card.
4. **The clear area** is the map minus its padding: desktop top 160, bottom 320, left and right
   80; phone top 120, bottom 100, left and right 40. On a short window the padding shrinks so
   there's always room for at least four discs.
5. **Interruptions.** Anything the user starts on the map during the zoom cancels any remaining
   step: a pan, scroll, pinch or rotate, a touch, the +/- or compass buttons, the keyboard's pan,
   zoom and rotate keys, or choosing a region. A plain mouse click on empty map doesn't (it
   doesn't stop the camera either). Each step also only counts as finished if the camera actually
   reached its target, because the map reports an interrupted animation as finished.

**The hover card (mouse only)** lists the group's bridges in ring order, each with its status icon,
name and status chip, plus a "Click to zoom in" hint.
- **A row:** clicking a row zooms (same rule and motion) until that bridge stands alone, then opens
  its normal card.
- **Cancelling:** any press, scroll or drag on the map before then cancels the row's card.

## Edge cases

- **Bridges that never separate.** Anything that would need more than zoom 19 stays a group, and
  clicking it opens the list. The code path exists, but no bridges currently need it.
- **Status changes mid-animation** are applied as they arrive. A stress test of thousands of
  random pans and zooms with live status changes found no blank frames, no doubled counts and no
  missing bridges.
- **Data updates** never recreate the bridge pins; they're updated in place, and the grouping
  re-runs.
- **Boats** are not grouped and render behind bridge and group pins. Zoomed far out they crowd
  around group pins; that's open below.
- **A card that's open when its pin combines into a group** closes.

## Porting notes for iOS (if we adopt it)

- **Coordinates.** Everything above is in screen points, so the numbers carry over: 38 pt disc,
  40%/25% overlap, 6 pt gap. In SwiftUI `Map`, use `MapProxy.convert(_:to:)` (or
  `MKMapView.convert(_:toPointTo:)`) for screen points. Re-run the rule from
  `.onMapCameraChange(frequency: .continuous)`. With about 15 bridges that's 105 pair checks per
  frame, which is negligible.
- **Hysteresis state.** Keep the previous pass's group membership, keyed by bridge id.
- **Group position.** Average the members' `MKMapPoint`s, then convert back to a coordinate.
- **Pair rotation.** The formula above works on screen points (y down) as written, which already
  account for a rotated map.
- **Rotation.** The map can be rotated (as in the app). The click zoom measures spreads from
  projected screen points scaled to the target zoom, so it frames correctly at any bearing.
- **Click zoom.** MapKit uses camera distance rather than zoom levels. The requirement is
  "closest pair's distance in metres ÷ metres-per-point ≥ disc + 6". To zoom in place, keep the
  group's coordinate at its current screen point while changing the distance: move the camera
  centre by `(anchor − screen centre) × (1 − oldScale / newScale)`. Otherwise animate a
  straight pan first, then the zoom.
- **Why not MapKit's built-in clustering?** It exists only on `MKMapView`
  (`MKAnnotationView.clusteringIdentifier`); SwiftUI `Map` has no clustering API. A custom
  cluster view could read `MKClusterAnnotation.memberAnnotations` and draw the cut ring. But
  MapKit decides when annotations cluster and where the cluster sits, with no threshold or
  hysteresis control. So it can't match the 40%/25% rule or the middle-of-the-bridges placement.
- **Labels.** The app labels every pin with its bridge name, and the site doesn't. A group would
  need either no label or a short one (a region name?). That's a design decision.
- **Dark and light.** The site's map is always dark. The light-mode values are in the mockup
  above and in `status-colours.json`.

## Questions for review

1. **Thresholds.** Do 40% to combine and 25% to separate feel right on a phone, with a finger
   rather than a mouse?
2. **Two yellows.** Closing soon and Opening are both yellow (orange in light mode) as arcs. In a
   mixed group, only the hover card tells them apart. Is that acceptable?
3. **Light-mode count.** Is #1C1C1E right for the count on a white disc?
4. **Montréal.** The zoomed-out group of five needs a second click for the Victoria pair. Fine,
   or should the first click go further?
5. **Boats.** Zoomed far out, boats crowd around group pins. Should boats near a group hide or
   group too?
6. **Labels.** If the app adopts grouping, what label (if any) does a group pin get?
7. **VoiceOver.** Is the accessibility label format right ("3 bridges: name, status; … Zoom in to
   separate them.")?
