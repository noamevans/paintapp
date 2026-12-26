# Event pages: design rules

For the public pages at `/e/<name>` only (`css/event.css`, `js/event-render.js`, `js/flyer.js`). The team app has its own
system, at the top of `css/dashboard.css`. A page should look like a site someone built for that one event: the flyer
supplies the art and the colors, these rules supply the discipline.

Looked at for direction: coachella.com (flat paper background, single cut-out objects, poster line-up), ozorafestival.eu
(one color on a flat ground, date set in the display face), boomfestival.org (full-width artwork, date and tickets on top).

## Color
| Token | Role |
|---|---|
| `--bg` | The page. **One flat color**, a deep (or, for flyers with dark text, pale) tone that is really in the flyer |
| `--text`, `--soft` | Reading text 4.6:1 or more; second-level text |
| `--accent` | Artists' names, the date, buttons. The flyer's strongest color |
| `--accent2` | Set times and focus rings only |
| `--shade` | Hard shadow behind lettering |
| `--ui-*` | Tickets and forms: neutral, the same on every event |

Never: a blurred copy of the flyer, glows or radial gradients behind content, a fade through gray, a third accent.
All values come from `colorsFor()`, which keeps them readable.

## The flyer's artwork
- **Opening**: the top of the flyer, full width and sharp. Its last row of colors runs on below it (`--seam`) and ends in
  `--bg`, so there is no line and no mismatch. Without measured colors it ends in a clean straight edge, never a haze.
- **Scenery**: what stands on the flyer's bottom edge, cut away from its sky and any text in it, set on `--bg`.
- **Pieces**: up to four small objects, cut out, on both sides of a section title. Pieces drift slowly; nothing else moves by itself.
- Cut-outs are masks over the stored flyer, so they are as sharp as the flyer. A cut that fails its checks isn't used.

## Type
- Display (`--title-font`): title and section titles. Names (`--names-font`): artists and the date. Body: everything read.
- Scale: 0.875 small print, 1 notes, 1.125 text, 1.375 lead, then fluid: section title 1.9 to 2.75, names 2 to 3.5, date
  2 to 3.5, title 3 to 6 rem. Lines of text up to 62 characters.

## Space and shape
- Steps of 8px. Between sections 64px on a phone, 112px on a computer. Page 1120px wide, tickets 640px.
- Corners from the producer's choice (4, 20 or 28px). One soft shadow, on the ticket card only.

## Components
- Top bar over the artwork: logo or name, and one tickets button. Labels such as "when" are for screen readers only.
- Tickets, order form and ticket: calm system-style surfaces; only the button color and corners belong to the event.
- One filled button style. Links are underlined in the accent color.
