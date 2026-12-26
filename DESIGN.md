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
- No illustrations, dividers, textures, glows or soft shadows. The one shadow is the sharp side of 3D letters, when the producer
  turns it on.
- `Flyer.looksOf()` measures backgrounds that fit the flyer; the editor offers them first. What the producer picks is
  drawn exactly. Text and accent colors move, in `colorsFor()`, until they can be read on it.

## Header and buttons
- A menu of the page's sections, the logo or name, and a tickets button. The producer can hide each, give the header its own
  background, color, height, line and logo size (`design.header`), put the logo in the middle, and keep the header in view while the
  page scrolls; a flyer that stays in view then sits below it.
- Every button in `BUTTONS` can have its own words, colors, corners, size, font, and a filled or outlined look (`design.buttons`).
  Without a choice it looks like the others.

## Sections
- Each has two to four layouts (`LAYOUTS`), its own title, alignment and spacing. A new layout is a class `l-<name>` in
  `css/event.css`, an entry in `LAYOUTS` and a small drawing in `SKETCHES` (`js/event-editor.js`).
- Producers can add up to eight sections of their own (`ADDED`): a title, text, a picture and a link button, all optional. The
  pictures are stored in `design.images`, sent to the server only when they change, and served by `/api/event-image`.
- Everything on the page can be hidden: whole sections in `sections`, single things in `ELEMENTS`. Price, minimum age and rules
  are always in the order form, so buyers see them before ordering whatever is hidden.
- Any lettering in `STYLES` can have its own font, color, weight and size. A color chosen that way is drawn as it is, and
  the editor warns when it's hard to read.
- Part of a text can look different from the rest (`design.marks`): the producer highlights words on the page and the same tools
  apply to them alone. A part remembers how it begins, so it stays on its words when the text changes (`restyle`, `follow`, `partsIn`).
- The date is written in one of `DATE_FORMATS`.
- Titles are sized by the column they're in (container units), so they fit beside a flyer as well as across the page.

## Texts of a few lines
- Every line and blank line is shown exactly as it was typed (`written()`). A text is plain: a list is lines that start with "• ", "✓ ", "– " or "1. ",
  so it also reads well in the app and in the order form. The steps for Enter, Backspace and the list buttons are in `js/event-text.js`.
- Alignment, line spacing, width and a color behind the text are in `design.blocks`. Text on a color of its own is kept readable, like the page's.
- `written()` adds nothing between the letters: the editor finds places in a text by counting them.
- Every title can run over a few lines, where the producer broke it. The event's name and the header's stay plain names elsewhere, so their breaks
  are in `design.lines` and hold only while it's still the same name (`lined()`).

## Tickets and forms
- The order form and the ticket are the same on every event: neutral system surfaces and the phone's own font. From the event they take
  the button color and the corners.
- The row of each ticket and the bar at the bottom of a phone can be designed (`design.strips`). `stripColors()` fills in whatever wasn't
  chosen so that it can be read, and keeps the button from sinking into the strip.
- The price beside a ticket is the total the buyer pays. In small print, what it's made of: ticket + online fee (`costLine`), whose words and look
  the producer can change but not its sums. The order form and the ticket say the same. The rate is in
  `api/_lib/billing.js`; the server works the fee out again when an order is placed.
- Under a ticket's name the producer can also show the event's date, when its sale ends, and how many are left (never, always, or from
  `FEW` down). It's off to begin with, and then the number isn't in the page at all.
- On an iPhone's home screen a page is drawn under the clock: `--safe` (0 in a browser) keeps headers and sheets below it.
- Every page has a share button in its header unless the producer hid it. It shares the page's address without the `#` part, which may hold
  the key to a ticket.

## The editor
- Works like a site builder: click anything on the page to change it there; text is written in place; a small bar next to it
  has the common actions, and the panel on the side has all of them. Everything can also be reached from the panel alone.
- Whether a title shows is the first control in every section.
- Every control carries the name of the one thing it changes (`data-set="section.about.title"`), read and written by
  `get()` and `set()`. `set()` also takes care of undo.
