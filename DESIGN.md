# Event pages: design rules

For the public pages at `/e/<name>` only (`css/event.css`, `js/event-render.js`, `js/flyer.js`). The team app has its own
system, at the top of `css/dashboard.css`. The producer designs the page in `event-editor.html`; these rules say what the
page can be made of.

## The flyer
- If there is a flyer, the page shows it, **always whole**. Never crop, mask, cut out, redraw, blur or stretch it, and
  never use it as a background.
- The page's templates (`TEMPLATES`) are ways to show it: where it is (beside the text, on top, under the title), on which
  side, how large, how wide the page is, and whether it stays in view while the rest scrolls beside it.
- On a phone there is no room beside it, so it comes first, whole, and everything follows.

## One background
- The whole page has one background: a color, or a gradient between two (`BACKGROUNDS`). Sections never have their own.
- No illustrations, dividers, textures, glows or shadows.
- `Flyer.looksOf()` measures backgrounds that fit the flyer; the editor offers them first. What the producer picks is
  drawn exactly. Text and accent colors move, in `colorsFor()`, until they can be read on it.

## Sections
- Each has two to four layouts (`LAYOUTS`), its own title, alignment and spacing. A new layout is a class `l-<name>` in
  `css/event.css`, an entry in `LAYOUTS` and a small drawing in `SKETCHES` (`js/event-editor.js`).
- Any lettering in `STYLES` can have its own font, color, weight and size. A color chosen that way is drawn as it is, and
  the editor warns when it's hard to read.
- Titles are sized by the column they're in (container units), so they fit beside a flyer as well as across the page.

## Tickets and forms
- The same on every event: neutral system surfaces and the phone's own font. From the event they take only the button color
  and the corners.

## The editor
- Works like a site builder: click anything on the page to change it there; text is written in place; a small bar next to it
  has the common actions, and the panel on the side has all of them. Everything can also be reached from the panel alone.
- Whether a title shows is the first control in every section.
- Every control carries the name of the one thing it changes (`data-set="section.about.title"`), read and written by
  `get()` and `set()`. `set()` also takes care of undo.
