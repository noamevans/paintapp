# Event pages: design rules

For the public pages at `/e/<name>` only (`css/event.css`, `js/event-render.js`, `js/flyer.js`). The team app has its own
system, at the top of `css/dashboard.css`. A page should look like a site someone designed for that one event, not like its
flyer cropped and stretched: the flyer supplies drawings, colors and lettering, and the layout is the page's own.

Looked at for direction: coachella.com (flat paper background, single objects, poster line-up), ozorafestival.eu (one color
on a flat ground, date set in the display face), boomfestival.org (full-width artwork, date and tickets on top).

## The flyer's artwork
- `js/flyer.js` **redraws** parts of the flyer as flat shapes in a few of its own colors, like a screen print. The result is
  vector, so it is sharp at any size. The flyer's own picture is only ever shown whole (the "poster" opening), never enlarged.
- Drawings: the opening strip, the central artwork (no text in it), the scenery at the bottom without its sky, and up to
  four small objects. What can't be cut out well isn't used, and the opening falls back to one that doesn't need it.
- Only colors and path data are stored (`design.print`); `cleanPrints()` checks them and `printSvg()` builds the SVG.

## What makes each page different
| Choice | Options |
|---|---|
| Opening (`hero`) | artwork across the page, title over framed artwork, split, lettering only, whole flyer |
| Layout of each section | 2 to 4 per section, in `LAYOUTS` |
| Background of each section (`TONES`) | page, a shade of it, accent, second accent, inverted |
| Line between backgrounds (`EDGES`) | straight, wave, slant, peaks, zigzag, steps, drip, arcs |
| Frame around artwork (`FRAMES`) | card, arch, circle, cut corners |
| Spacing | one value for the page (24 to 200px), and one for any section |

`arrange(design, seed)` combines these from arrangements checked by eye, so any seed gives a page that holds together. A new
layout is a class `l-<name>` in `css/event.css` and an entry in `LAYOUTS`; a new arrangement is a row in `ARRANGEMENTS`.

## Color
- All values come from `colorsFor(design, tone)`, which keeps them readable: text 4.5:1, big lettering 3:1.
- Backgrounds are flat. Never a blurred flyer, a glow behind content, or a fade. The glow on titles is only ever the producer's own choice.
- Neighbouring sections of the same tone read as one block: half the spacing between them and no line.

## Type
- Title (`--title-font`): the event and section titles; the event's title fills its line (`--wide`). Names (`--names-font`):
  artists, the date, short lists. Everything read is in the plain body font, up to 62 characters a line.

## Tickets and forms
- Same on every event: neutral system surfaces and the phone's own font. From the event they take the button color, the
  corners and one of three layouts (rows, cards, stubs).

## Movement
- Only the small objects drift, slowly, and not when the person asked for less motion.
