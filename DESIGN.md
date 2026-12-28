# Event pages: design rules

For the public pages at `/e/<name>` only (`css/event.css`, `js/event-render.js`, `js/flyer.js`). The team app has its own
system, at the top of `css/dashboard.css`. The producer designs the page in `event-editor.html`; these rules say what the
page can be made of.

## A site in the flyer's style
- By default the flyer isn't on the page: the page is built in its style. The producer can always choose to show the flyer itself: inside the opening
  of any kit (the `flyer` hero, which is also the `graphic` kit's), or beside the whole page (`show.flyer`). It's whole in both.
- A kit (`KITS`) is a whole look: an opening (`HEROES`), titles for all sections (`TITLES`), a pattern (`MOTIFS`), and a design for each
  section (`LAYOUTS`). Each of these can also be changed alone. Choosing a kit never changes texts, order or what's hidden.
- The first kit, `beside`, is a page that Noam designed: the flyer stays in view beside the page, on a gradient from its strongest color, with a black header, ticket box and footer.
  It's the one kit with a `look` (`lookOf()`), and the only one whose ground is a deeper shade of a flyer color. Dressing the page in another kit takes the look off (`shedLook()`), except what the producer changed.
- **A flyer's colors are never changed.** `design.colors` holds the few that were measured (`Flyer.looks`), and each kit only arranges them:
  `ground` says which is behind the page. Where one can't be read, another of them is used (`flyerColors()`), and white or black only
  when none of them can. Don't mix, darken or add colors there. The patterns are a faint layer of the text color.
- Without a flyer a kit brings its own colors and fonts. Keywords (`design.keywords`, up to 10) choose the kit and the tone of the texts.
- A new page starts finished (`starter()`): two paragraphs, rules, rooms and stands. Rooms and stands that nobody confirmed carry `sample`
  and are left out for buyers, because they'd be false facts about the event.
- Tiles, strips and panels are filled with `tones`, each with an `--ink` that can be read on it.
- The kits the producer liked best (`echo` and those after it) share a formula: the flyer's darkest color as the ground, huge solid titles, and
  sections made of filled blocks. New kits should start from it.
- `SCENES` are psychedelic patterns and gradients behind the opening and between groups of sections, drawn by `js/event-scene.js` with WebGL in
  flat stripes of the page's own colors, or in gradients between them. Texts never stand on a scene: sections are on solid `.sheet`s, small
  texts of the opening on the first of them, and the name carries an outline of the background. `EDGES` are the shapes of the sheets' ends.
- Contour, thermal, cells, laser, ripple, spray, horizon, leak, streaks and melt follow psychedelic posters: grain, heat maps, halftone and light. Grain and glow belong
  inside scenes only. Each is a program of its own in `MORE`, so a phone prepares just the one it shows.
- Foil, torn, disco, orb, tie-dye, slime and forest follow club posters. In the dense opening the scene stays open like the poster's picture, with solid ground behind all the text.
- Numbers on a page (`counted()`: the `numbers` layout and the `banner` opening) are counted from what buyers see on it, never written by hand, and one of something isn't shown.
- Openings with small writing straight on a scene (`corners`, `warp`, `trio`, `steps`, `banner`) have a rim of the page's color around those letters. Where names of the line-up repeat in an opening (`.bill`) they're hidden from screen readers.
- Signs is the one scene made of cells. In the `blocks` opening every text has a block of its own, so the scene is seen whole around them.
- A tap on an opening or a window sends a ring through the scene (`push()` and `ring()` in `js/event-scene.js`). Links and buttons there keep working as usual,
  and nothing on the page depends on it.
- Artists' photos in the duo line-up are shown in black and one of the page's colors by CSS alone. The file itself isn't changed.
- A scene is drawn small, about 30 times a second, and only while it's in view. It's still with "reduce motion", and without WebGL a CSS gradient replaces it.
- `design.blend` lets a tile run into the next color, only when its writing can be read on both.
- A line marked `.fit` fills its column: `--w` is estimated on the server and measured in the browser.
- A section can have a color behind it (`bg`), one for all its cards (`tile`), and each card its own. `sectionColors()` then picks which of the page's
  colors can be read there. These are the producer's choices, so they may be any color.
- What fills a section, a card or a button (`cleanFill`) is one color, or two with a comma: a gradient. The writing on it is picked for both (`inkFor`).
- `design.spots` gives one thing a side to stand on and room above and below it. `SPOTS` lists what can have one; the rules for each are at the end of
  `css/event-looks.css`.
- The structure of the whole page is `PLANS` in `js/event-render.js` and `css/event-plans.css`: one column, the opening pinned beside the rest, boxes, sheets that cover each other, from side to side, or the name along the edge.
  In boxes, sheets and side to side each section is in a `.cell`, which has its color and is what `cqw` measures there. On a phone all of them are one column. `planOf()` says what's really drawn: beside a flyer that's shown whole it's always one column.
- To add a design to a section: `LAYOUTS`, a class `l-<name>` in `css/event-looks.css`, a drawing in `SKETCHES`, and maybe a kit that uses it.

## Art directions
- `ART` are twenty-two directions, each after one website or poster that Noam chose as the benchmark. Compare a change with its reference side by side, on a computer and on a phone.
- What's taken from a reference is its structure, proportions, lettering and rhythm. Never its pictures, logo, name or words, nor the one object that is its signature: `duet` has rings of its own.
- **Every direction comes apart into pieces, and pieces of different ones are put together** in `css/event-art.css` (loaded last, only where it's needed):
  - `design.hero` is the opening, `.hero.h-<name>`, and the header that belongs to it, `body.k-<name>`. Change it with `openWith()`, which brings the scene it was made for.
  - `design.art` is the frame, `body.z-<name>`: panels, paper, lines around the page and the footer. An ordinary opening in a frame makes the body `is-flat`.
  - `section.skin` is whose design a section wears, `.part.s-<name>`, together with its layout and its title. Change it with `dressSection()`. `null` is a plain layout from `event-looks.css`.
  - So a rule for a section never starts with `k-` or `z-`, and never counts on what's around it. `duet`, `gazette` and `ribs` (`ENDLESS`) show their own background all the way down, and no opening replaces it.
- They're the kits that producers are offered, and what the template maker builds from. Kits with `old: true` stay only for pages that already wear them, so never delete one.
- `portrait`, `gazette`, `cover`, `halo`, `index`, `triple`, `timeline`, `doodle` and `dusk` can show a picture of the producer's (`images.opening`), or else the first photo of the line-up. Each must also look finished without any picture.
- `duet`: panels on asphalt, words at the ends of their line, thick lines. `binary`: two colors and nothing else. `portrait`: one picture, one wide name, a lot of air. `gazette`: cells between thin lines on
  paper that was sprayed with color. `cover`: a narrow name with a figure before it. `halo`: light letters, a glowing ball, numbered rows. `cycle`: a giant soft name over faces on hypnotic patterns.
  `agency`: white letters over a blurred lens, small facts in square brackets, pasted squares. `index`: a paper sheet in a dark frame, typed letters, upright titles. `parade`: a thin frame, a name in a gradient, titles that run in outlines, a mosaic.
  `numerals`: thin letters, a loop drawn by hand, numbers cut by the line under them. `triple`: the name three times, and the page in bands (their colors are given in `bodyHtml()`). `timeline`: a bright thin frame, a name over metal, a line of dots.
  `rhythm`: the line-up as the opening, two walls of color, tickets that are stubs with a barcode. `blots`: heavy letters on soft spots of color, which the scene keeps pale or deep enough to be read on. `doodle`: rows of our own scribbles (`doodles()`).
  `posters`: tall posters at different heights, outlined letters that run off the page. `threads`: cables in the dark, and the event's facts as one sentence with little pictures. `countdown`: the time that's left (`event-motion.js`, by Israel's clock) and two ribbons.
  `ribs`: one bright sheet with a window in it, the name on one line. `program`: a date in the corner, thin columns. `dusk`: warm light behind the name, cards like prints.
- Titles have their number in `data-no`, for the directions that show it. A line of the name is never sized alone there: all are of one size (`--longest`, or `--total` for one row).
- In the editor every opening and section has "החלפת העיצוב": each design drawn on the producer's own words by `pieceHtml()`, a few at a time and only while they're in view.

## Every screen
- A small phone (375 by 629 is what an iPhone 12 mini leaves), a phone on its side, a tablet and a computer. Nothing may be cut, covered, or left invisible on any of them.
- `--cap`, how large the name may be, comes from the screen's height, and on a short one it can reach nothing. `--least` is where it stops, and every size that uses `--cap` in an opening goes through both.
- Nothing slides over anything else on a small screen: a part that's under the next one looks as if it had vanished.
- Safari on a phone says that the window was resized each time its bar slides, and can take a canvas away. `js/event-scene.js` handles both, so don't size or start a canvas anywhere else.

## Movement
- `js/event-motion.js` and the end of `css/event-looks.css`, the same on every page. Names rise, sections come in once, strips run, rooms stack.
- Everything must be there without it: hidden starting states exist only under `.moves`, which the script turns on.
- With "reduce motion", in the editor and in previews nothing comes in; the editor only lets strips and patterns run.
- Never put a clip on the element that's being watched: a clipped element is never reported as reached.

## The flyer itself
- If the producer shows the flyer, it's there, **always whole**. Never crop, mask, cut out, redraw, blur or stretch it, and
  never use it as a background.
- The page's templates (`TEMPLATES`) are ways to show it: where it is (beside the text, on top, under the title), on which
  side, how large, how wide the page is, and whether it stays in view while the rest scrolls beside it.
- On a phone there is no room beside it, so it comes first, whole, and everything follows.

## One background
- The whole page has one background: a color, or a gradient between two (`BACKGROUNDS`). Sections never have their own.
- The only illustrations are drawings made of plain shapes in the page's colors (`js/event-drawing.js`), in the opening alone. No other illustrations, glows or soft shadows, and no picture as a background: a faint pattern, or a scene that the texts don't stand on. The one shadow is the sharp side of 3D letters, when the producer
  turns it on.
- `Flyer.looksOf()` measures the flyer's colors and the editor offers their arrangements first. What the producer picks is
  drawn exactly. On a page without a flyer's colors, text and accent move, in `colorsFor()`, until they can be read on it.

## Header and buttons
- A menu of the page's sections, the logo or name, and a tickets button. The producer can hide each, give the header its own
  background, color, height, line and logo size (`design.header`), put the logo in the middle, and keep the header in view while the
  page scrolls; a flyer that stays in view then sits below it.
- Every button in `BUTTONS` can have its own words, colors, corners, size, font, and a filled or outlined look (`design.buttons`).
  Without a choice it looks like the others.

## Sections
- Each has a few layouts (`LAYOUTS`), its own title, alignment and spacing. A new layout is a class `l-<name>` in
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
- A panel with many controls is sorted into categories (`CATS`, `inCat()`), one open at a time. Clicking something on the page opens the category
  that its control is in.
- A section, and then one thing in it, can also be chosen by name. The list is read from the page, so it needs no upkeep; names are in `elementName()`.
- The AI tab changes the page from a request in words. It proposes changes by the controls' own names (`js/event-changes.js`), which lists all that it
  may change: never prices, dates, the address or publishing. They're drawn at once, are one step in the history, and are saved only by the producer.
- Whether a title shows is the first control in every section.
- Every control carries the name of the one thing it changes (`data-set="section.about.title"`), read and written by
  `get()` and `set()`. `set()` also takes care of undo.
