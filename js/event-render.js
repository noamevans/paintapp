// Draws an event's public page (/e/<name>) as HTML. The server sends it to visitors and the
// editor (js/event-editor.js) draws the same thing while the producer changes it, so what they
// see there is what buyers get. Nothing here touches the network or the page it runs in.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./event-drawing.js'));
  else root.EventPage = factory(root.EventDrawing);
})(typeof self !== 'undefined' ? self : this, function (D) {
  // Every `title` font has Hebrew letters; `latin` draws English ones where a closer match to flyers
  // exists. weights: regular and bold (one where the font has only one, and bold is then drawn by the
  // browser). `wide` is how wide an average capital and an average Hebrew letter are, for titles that
  // must fit their line. scale and hebrewScale even out fonts that look small or large.
  const FONTS = {
    modern: { label: 'מודרני', wide: [0.69, 0.54], title: 'Rubik', weights: [400, 800], body: 'Rubik' },
    clean: { label: 'נקי', wide: [0.65, 0.53], title: 'Heebo', weights: [400, 800], body: 'Heebo' },
    simple: { label: 'פשוט', wide: [0.62, 0.48], title: 'Assistant', weights: [400, 800], body: 'Assistant' },
    heavy: { label: 'כבד', wide: [0.65, 0.49], title: 'Secular One', weights: [400], body: 'Assistant' },
    poster: { label: 'פוסטר צר', wide: [0.48, 0.33], latin: 'Anton', title: 'Karantina', weights: [400, 700], body: 'Assistant', scale: 1.15, hebrewScale: 1.5 },
    groovy: { label: 'פסיכדלי', wide: [0.64, 0.49], latin: 'Bagel Fat One', title: 'Fredoka', weights: [400, 700], body: 'Rubik', scale: 1.1 },
    classic: { label: 'קלאסי', wide: [0.69, 0.48], title: 'Suez One', weights: [400], body: 'Assistant' },
    elegant: { label: 'אלגנטי', wide: [0.68, 0.36], title: 'Bellefair', weights: [400], body: 'Assistant', scale: 1.12 },
    book: { label: 'ספרותי', wide: [0.67, 0.46], title: 'Frank Ruhl Libre', weights: [400, 700], body: 'Assistant' },
    rounded: { label: 'עגול', wide: [0.62, 0.49], title: 'Fredoka', weights: [400, 700], body: 'Fredoka' },
    hand: { label: 'כתב יד', wide: [0.34, 0.29], title: 'Amatic SC', weights: [400, 700], body: 'Assistant', scale: 1.4 },
    wide: { label: 'רחב', wide: [0.89, 0.55], latin: 'Unbounded', latinWeights: [400, 800], title: 'Rubik', weights: [400, 900], body: 'Rubik', scale: 0.86 },
    block: { label: 'בלוק', wide: [0.85, 0.85], title: 'Rubik Mono One', weights: [400], body: 'Rubik', scale: 0.78 },
    glitch: { label: 'גליץ׳', wide: [0.7, 0.55], title: 'Rubik Glitch', weights: [400], body: 'Rubik' },
    paint: { label: 'צבע נוזל', wide: [0.7, 0.55], title: 'Rubik Wet Paint', weights: [400], body: 'Rubik' },
    grunge: { label: 'מחוספס', wide: [0.7, 0.55], title: 'Rubik Dirt', weights: [400], body: 'Rubik' },
    bubble: { label: 'בועות', wide: [0.7, 0.55], title: 'Rubik Bubbles', weights: [400], body: 'Rubik' }
  };
  // The templates are ways to show the flyer. It's always shown whole: never cropped, cut or redrawn.
  // place: beside the text, above it, or under the event's name. size: its share of the page's width.
  // side: start is the right. sticky: it stays in view while everything else scrolls beside it.
  const PLACES = { side: 'לצד התוכן', top: 'למעלה', below: 'מתחת לשם האירוע' };
  const SIDES = { start: 'ימין', end: 'שמאל' };
  const TEMPLATES = {
    stickyRight: { label: 'פלייר נשאר מימין', width: 1200, align: 'start', flyer: { place: 'side', side: 'start', size: 42, sticky: true } },
    stickyLeft: { label: 'פלייר נשאר משמאל', width: 1200, align: 'start', flyer: { place: 'side', side: 'end', size: 42, sticky: true } },
    side: { label: 'פלייר ליד הכותרת', width: 1120, align: 'start', flyer: { place: 'side', side: 'end', size: 44, sticky: false } },
    top: { label: 'פלייר למעלה', width: 1000, align: 'center', flyer: { place: 'top', side: 'start', size: 52, sticky: false } },
    below: { label: 'כותרת ואז פלייר', width: 1000, align: 'center', flyer: { place: 'below', side: 'start', size: 60, sticky: false } },
    column: { label: 'טור אחד', width: 600, align: 'center', flyer: { place: 'top', side: 'start', size: 100, sticky: false } }
  };
  // Every section can be laid out in a few ways.
  const LAYOUTS = {
    lineup: { photos: 'תמונות בעמודות', cards: 'כרטיסי תמונה', giant: 'שמות ענקיים', strips: 'רצועות נעות', table: 'שורות רחבות', poster: 'שמות ברצף', tiers: 'ראשי בגדול', list: 'רשימה', duo: 'תמונות בשני צבעים', pills: 'שמות במסגרות', zigzag: 'מצד לצד', dense: 'שורות צפופות', cloud: 'ענן שמות', credits: 'שם וקרדיט', tracks: 'רשימת השמעה', scatter: 'פיזור' },
    about: { text: 'רגיל', big: 'טקסט גדול', light: 'נדלק בגלילה', panel: 'על צבע', columns: 'שני טורים', split: 'כותרת בצד', numbers: 'עם מספרים' },
    stands: { tiles: 'משבצות', shapes: 'קלפים עם צורות', stickers: 'מדבקות', rows: 'שורות רחבות', strips: 'רצועות נעות', reel: 'מחליקים לצד', circles: 'עיגולים', checker: 'שחמט' },
    rooms: { stack: 'נערמים בגלילה', panels: 'לוחות נפתחים', giant: 'שמות ענקיים', columns: 'עמודות', lights: 'במות עם אורות', doors: 'שערים', reel: 'מחליקים לצד', circles: 'עיגולים', path: 'לאורך שביל', screens: 'מסכים מתחלפים', checker: 'שחמט', stairs: 'מדרגות' },
    tickets: { list: 'רשימה', cards: 'זה לצד זה', stubs: 'כרטיסי נייר' },
    extra: { text: 'רגיל', big: 'טקסט גדול', panel: 'על צבע', split: 'כותרת בצד', words: 'מילים גדולות' },
    location: { text: 'רגיל', big: 'כתובת ענקית', panel: 'על צבע', split: 'כותרת בצד' },
    rules: { small: 'אותיות קטנות', rows: 'שורות', grid: 'משבצות', fold: 'נפתח בלחיצה' },
    added: { text: 'רגיל', big: 'טקסט גדול', panel: 'על צבע', beside: 'תמונה בצד', split: 'כותרת בצד', words: 'מילים גדולות' }
  };
  // The opening of a page that isn't built around the flyer's picture. simple: the name and details, one under the other.
  const HEROES = { duet: 'שני פנלים', binary: 'בלוקים על סימנים', portrait: 'תמונה מלאה', gazette: 'שער של עיתון', cover: 'שער עם דמות', halo: 'שורות והילה', cycle: 'שורת פנים', agency: 'שם וסוגריים', index: 'דף בתוך מסגרת', parade: 'שם צבעוני', numerals: 'שם בעיגול יד', triple: 'שלוש פעמים', timeline: 'שם על מתכת', rhythm: 'רשימת אמנים', blots: 'כתמי צבע', doodle: 'שרבוטים', posters: 'כרזות', threads: 'שם קטן בחושך', countdown: 'ספירה לאחור', ribs: 'כרטיס על צלעות', program: 'תוכנייה', dusk: 'אור בין ערביים', flyer: 'הפלייר בפתיחה', simple: 'פשוט', trail: 'שם עם שובל', portal: 'שם בתוך כתם', flood: 'שם על הרקע', giant: 'שם ענק', burst: 'שמש', tape: 'סרטים נעים', echo: 'שם שחוזר', poster: 'מסגרת', date: 'תאריך ענק', split: 'חצי חצי', dense: 'פוסטר צפוף', blocks: 'שם בבלוקים', upright: 'שם לגובה', ring: 'שם בעיגול', arch: 'שער', ticket: 'כרטיס ענק', board: 'לוח מודעות', wall: 'קיר של שמות', corners: 'פרטים בפינות', cut: 'שם חתוך', warp: 'אותיות נמתחות', trio: 'שלושה פרטים', plate: 'מסגרת עם תאים', apart: 'מילים לצדדים', steps: 'שורות מדורגות', banner: 'שם לרוחב ומספר', drawn: 'ציור מצורות' };
  // How the whole page is built. column: everything one under the other. halves: the opening stays on one side and the rest runs beside it.
  // boxes: sections side by side in boxes. sheets: each section covers the one before it. sides: from side to side. rail: the name along the edge.
  const PLANS = { column: 'טור אחד', halves: 'פתיחה צמודה', boxes: 'קופסאות', sheets: 'דפים שנערמים', sides: 'מצד לצד', rail: 'שם לאורך הדף' };
  // Openings that also work in half of the window.
  const NARROW = ['trail', 'portal', 'flood', 'giant', 'burst', 'blocks', 'ring', 'arch', 'upright', 'cut', 'warp', 'steps', 'drawn'];
  // What can really be drawn: beside a flyer that's shown whole there's no room for another structure.
  const planOf = (plan, hero, hasFlyer = false) => (hasFlyer || (hero === 'simple' && plan === 'halves') ? 'column' : plan === 'halves' && !NARROW.includes(hero) ? 'boxes' : plan);
  // The order of the sections on a new page.
  const ORDERS = { story: 'סיפור האירוע קודם', names: 'ליינאפ קודם', tickets: 'כרטיסים קודם', guide: 'כמו מדריך' };
  const ORDER = { story: ['about', 'lineup', 'rooms', 'tickets', 'stands', 'extra', 'location', 'rules'], names: ['lineup', 'tickets', 'about', 'rooms', 'stands', 'extra', 'location', 'rules'], tickets: ['tickets', 'lineup', 'about', 'rooms', 'stands', 'extra', 'location', 'rules'], guide: ['about', 'tickets', 'location', 'lineup', 'rooms', 'stands', 'extra', 'rules'] };
  // How the titles of all sections are drawn.
  const TITLES = { plain: 'רגילות', huge: 'ענקיות', outline: 'קו מתאר', glow: 'מעבר צבע', tape: 'רצועה נעה', tag: 'תווית', rule: 'עם קו', side: 'בצד', spark: 'עם ניצוץ', corners: 'במסגרת עם פינות', lined: 'מפוספסות', upright: 'לגובה', thrice: 'שלוש פעמים' };
  // One quiet pattern behind the whole page.
  const MOTIFS = { none: 'בלי', grid: 'רשת', paper: 'נייר משבצות', dots: 'נקודות', stripes: 'פסים', checker: 'שחמט', rays: 'קרניים', rings: 'טבעות' };
  // The few colors a flyer is made of, exactly as they are in it: its background, two strong ones, and its lightest and darkest.
  const FLYER_COLORS = ['main', 'accent', 'second', 'light', 'dark'];
  // Behind the opening and between groups of sections, drawn by js/event-scene.js in the page's colors. The sections themselves are on
  // solid sheets that slide over it, so the texts are never on the pattern. The last two are still.
  const SCENES = { none: 'בלי', liquid: 'נוזל', tunnel: 'מנהרה', lava: 'לבה', optical: 'אופ ארט', kaleido: 'קליידוסקופ', waves: 'גלים', aurora: 'זוהר', sunset: 'שקיעה', haze: 'ערפל', contour: 'קווי גובה', thermal: 'חום', cells: 'תאים', laser: 'לייזר', ripple: 'אדוות', spray: 'ספריי', horizon: 'אופק', leak: 'דליפת אור', streaks: 'בין העצים', melt: 'התכה', foil: 'נייר כסף', torn: 'הדפס קרוע', disco: 'כדור דיסקו', orb: 'כדור זכוכית', tiedye: 'טאי דאי', slime: 'ריר', forest: 'יער בלילה', signs: 'סימנים', silk: 'משי זוהר', rims: 'הילות', chrome: 'כרום נוזלי', asphalt: 'אספלט', wash: 'צבע על נייר', flare: 'אור צידי', halo: 'הילה', lens: 'עדשה', blots: 'כתמי צבע', threads: 'כבלים בחושך', ribs: 'צלעות', dusk: 'בין ערביים' };
  // Art directions: pages where one hand decided everything. `design.art` is the frame of the page (its sides and footer), the opening brings its
  // own header, and each section can wear any of them (`skin`), so parts of different directions can be put together.
  const ART = { duet: 'שני פנלים', binary: 'שני ערכים', portrait: 'פורטרט', gazette: 'עיתון', cover: 'שער', halo: 'הילה', cycle: 'פנים', agency: 'סוגריים', index: 'אינדקס', parade: 'מצעד', numerals: 'מספרים', triple: 'שלישייה', timeline: 'ציר זמן', rhythm: 'קצב', blots: 'כתמים', doodle: 'שרבוטים', posters: 'כרזות', threads: 'חוטים', countdown: 'ספירה לאחור', ribs: 'צלעות', program: 'תוכנייה', dusk: 'בין ערביים' };
  const PICTURES = { duet: 0, binary: 0, portrait: 1, gazette: 1, cover: 1, halo: 1, index: 1, triple: 1, timeline: 1, doodle: 1, dusk: 1 }; // openings that show the producer's own picture
  const EDGES = { flat: 'ישר', wave: 'גלים', drip: 'נוזל', round: 'מעוגל', melt: 'נמס', thorns: 'קוצים' }; // how a sheet ends
  // Whole looks: an opening, titles, a pattern and a design for each section that belong together. The colors and fonts are the
  // flyer's; `font`, `namesFont` and `palette` are for a page that has no flyer to take them from.
  const KITS = {
    // The flyer stands whole beside the page and stays in view, and says the name, so the page doesn't. From a page that Noam designed;
    // its finer touches are in `lookOf()`. The first one that producers are offered.
    beside: { label: 'לצד הפלייר', look: true, footer: 'columns', ground: 'dark', words: '', hero: 'flood', titles: 'huge', motif: 'none', edge: 'wave', shape: 'soft', align: 'start', font: 'groovy', namesFont: 'poster', layouts: { lineup: 'poster', about: 'text', stands: 'tiles', rooms: 'stack', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#054462', bg2: '#137b80', text: '#ffffff', accent: '#fb7576', second: '#09a5aa' } },
    // The one that's built around the flyer's own picture. Only for pages that have one.
    graphic: { label: 'הפלייר בפתיחה', footer: 'columns', ground: 'dark', words: '', hero: 'flyer', titles: 'huge', motif: 'none', scene: 'aurora', edge: 'wave', shape: 'soft', align: 'start', font: 'modern', namesFont: 'modern', layouts: { lineup: 'cards', about: 'light', stands: 'tiles', rooms: 'stack', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0c0a24', bg2: '#0c0a24', text: '#f3f0ff', accent: '#ff6b9a', second: '#6d7bff' } },
    // Six whole art directions, each after one website (ART and css/event-art.css). They decide everything on the page: the header, small
    // letters, lines, the shape of every section and the footer.
    duet: { label: 'שני פנלים', art: 'duet', footer: 'giant', ground: 'accent', words: 'עיצוב היפ הופ גלריה השקה יצירתי צעיר נועז רחוב מיתוג design hiphop launch creative young bold street studio', hero: 'duet', titles: 'plain', motif: 'none', scene: 'asphalt', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 80, font: 'clean', namesFont: 'clean', layouts: { tickets: 'list', lineup: 'table', about: 'big', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#ff5a0a', bg2: '#ff5a0a', text: '#0b0a09', accent: '#0b0a09', second: '#f4f1ec' } },
    binary: { label: 'שני ערכים', art: 'binary', footer: 'giant', ground: 'dark', words: 'טכנו אלקטרוני דיגיטלי אנדרגראונד ניסיוני קוד מחסן רייב techno electronic digital underground experimental code warehouse rave', hero: 'binary', titles: 'plain', motif: 'none', scene: 'signs', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 140, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'table', about: 'columns', stands: 'tiles', rooms: 'checker', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#000000', bg2: '#000000', text: '#ff1f12', accent: '#ff1f12', second: '#ff1f12' } },
    portrait: { label: 'פורטרט', art: 'portrait', footer: 'giant', ground: 'dark', words: 'הופעה זמר זמרת קונצרט אלבום מוזיקה אומן אמן פופ רוק concert singer album music artist pop rock live show', hero: 'portrait', titles: 'plain', motif: 'none', scene: 'flare', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 140, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'duo', about: 'light', stands: 'strips', rooms: 'stairs', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0c0c0d', bg2: '#0c0c0d', text: '#ffffff', accent: '#e3121f', second: '#2f62ff' } },
    gazette: { label: 'עיתון', art: 'gazette', footer: 'columns', ground: 'light', words: 'פסטיבל אומנות כנס יריד תרבות קולנוע הרצאות סטודנטים festival art conference fair culture film talks students', hero: 'gazette', titles: 'thrice', motif: 'none', scene: 'wash', edge: 'flat', plan: 'boxes', shape: 'sharp', align: 'start', gap: 80, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'table', about: 'text', stands: 'tiles', rooms: 'columns', location: 'big', rules: 'rows', extra: 'text' },
      palette: { bg: '#e6e5e3', bg2: '#e6e5e3', text: '#191919', accent: '#f2468e', second: '#ff8b45' } },
    cover: { label: 'שער', art: 'cover', footer: 'giant', ground: 'dark', words: 'אופנה מסיבה מועדון לילה גלאם היפ הופ ראפ השקה פופ fashion party club night glam hiphop rap launch pop', hero: 'cover', titles: 'plain', motif: 'none', plan: 'column', shape: 'sharp', align: 'start', gap: 110, font: 'poster', namesFont: 'poster', layouts: { tickets: 'list', lineup: 'cards', about: 'split', stands: 'strips', rooms: 'checker', location: 'big', rules: 'rows', extra: 'words' }, photo: 'square', columns: 4,
      palette: { bg: '#050505', bg2: '#050505', text: '#ffffff', accent: '#cdfb1e', second: '#ffffff' } },
    halo: { label: 'הילה', art: 'halo', footer: 'giant', ground: 'dark', words: 'יוקרה בר קוקטיילים האוס ערב אלגנטי ג׳אז יין ארוחה מלון גג אפטר luxury bar cocktails house evening elegant hotel rooftop after', hero: 'halo', titles: 'plain', motif: 'none', scene: 'halo', edge: 'flat', plan: 'column', shape: 'soft', align: 'start', gap: 140, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'table', about: 'numbers', stands: 'rows', rooms: 'reel', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#060505', bg2: '#060505', text: '#ffffff', accent: '#ff3f0e', second: '#ffa31f' } },
    // After a festival's line-up page: a warm dark ground, round heavy titles, and faces in two colors with their names on them.
    cycle: { label: 'פנים', art: 'cycle', footer: 'columns', ground: 'dark', words: 'פסטיבל ליינאפ אמנים דיג׳יי האוס דיסקו קיץ סאונד festival lineup artists dj house disco summer sound', hero: 'cycle', titles: 'plain', motif: 'none', plan: 'column', shape: 'sharp', align: 'start', gap: 140, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'duo', about: 'columns', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 4,
      palette: { bg: '#40262a', bg2: '#40262a', text: '#f4e9df', accent: '#c6b0ff', second: '#86bd72' } },
    // After a studio's site: one very large line, details in brackets, a soft lens of color, and cards that lie on each other.
    agency: { label: 'סוגריים', art: 'agency', footer: 'giant', ground: 'dark', words: 'טכנולוגיה כנס השקה עתיד אלקטרוני מועדון הייטק מודרני tech conference launch future electronic club modern', hero: 'agency', titles: 'plain', motif: 'none', scene: 'lens', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 150, font: 'clean', namesFont: 'clean', layouts: { tickets: 'list', lineup: 'zigzag', about: 'light', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#09090b', bg2: '#09090b', text: '#ffffff', accent: '#1f3bff', second: '#a9adb8' } },
    // After a brand's site in one ink on paper: a page inside a frame, tiny typed notes, titles on their side and squares with gaps.
    index: { label: 'אינדקס', art: 'index', footer: 'columns', ground: 'light', words: 'אנימה גיימינג קומיקס יריד אספנות אומנות רחוב יפני צעיר anime gaming comics fair collectors street art young', hero: 'index', titles: 'plain', motif: 'none', plan: 'column', shape: 'soft', align: 'start', gap: 130, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'scatter', about: 'text', stands: 'rows', rooms: 'panels', location: 'big', rules: 'rows', extra: 'text' },
      palette: { bg: '#ece9e4', bg2: '#ece9e4', text: '#bb2436', accent: '#bb2436', second: '#17120f' } },
    // After a music festival's site: a thin window, a name full of color, outlined titles that run by, numbers, and a chessboard.
    parade: { label: 'מצעד', art: 'parade', footer: 'center', ground: 'dark', words: 'פסטיבל לטיני רגאטון קיץ משפחות אוכל ילדים צבע רחוב festival latin reggaeton summer family food kids color street', hero: 'parade', titles: 'tape', motif: 'none', plan: 'column', shape: 'soft', align: 'center', gap: 130, font: 'wide', namesFont: 'wide', layouts: { tickets: 'cards', lineup: 'poster', about: 'numbers', stands: 'checker', rooms: 'checker', location: 'big', rules: 'grid', extra: 'words' },
      palette: { bg: '#232323', bg2: '#232323', text: '#ffffff', accent: '#f5ef1a', second: '#ff5f73' } },
    // Twelve more, from the second set of references that Noam chose.
    // Thin letters, a hand-drawn loop around the last line, a blur of light, and huge numbers that are cut by the line under them.
    numerals: { label: 'מספרים', art: 'numerals', footer: 'columns', ground: 'dark', words: 'אומנות סטודיו עיצוב גלריה תערוכה קולנוע מינימלי נקי art studio design gallery exhibition film minimal clean', hero: 'numerals', titles: 'plain', motif: 'none', plan: 'column', shape: 'round', align: 'start', gap: 140, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'table', about: 'split', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0d0d0d', bg2: '#0d0d0d', text: '#ffffff', accent: '#e0463c', second: '#a9e34b' } },
    // A conference's page in bands: white, black and one strong color. The name three times over itself, and marker lines under the small words.
    triple: { label: 'שלישייה', art: 'triple', footer: 'columns', ground: 'light', words: 'כנס יצירתי סדנאות הרצאות השראה צעיר סטארטאפ מיתוג conference creative workshops talks inspiration young startup branding', hero: 'triple', titles: 'plain', motif: 'none', plan: 'column', shape: 'sharp', align: 'start', gap: 110, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'duo', about: 'big', stands: 'tiles', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 2,
      palette: { bg: '#ffffff', bg2: '#ffffff', text: '#0a0a0a', accent: '#f2e100', second: '#8c8c8c' } },
    // Metal under a wide name, a thin bright frame around the page, and a line of dots that the line-up hangs from.
    timeline: { label: 'ציר זמן', art: 'timeline', footer: 'giant', ground: 'dark', words: 'אופנת רחוב סוכנות יום השנה השקה היפ הופ ניאון עתידני streetwear agency anniversary launch hiphop neon futuristic', hero: 'timeline', titles: 'plain', motif: 'none', scene: 'chrome', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 140, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'scatter', about: 'split', stands: 'tiles', rooms: 'panels', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#101010', bg2: '#101010', text: '#ffffff', accent: '#c8ff4d', second: '#8d8d8d' } },
    // A festival's page between two walls of color: the line-up is the opening, and the tickets are real stubs with a barcode.
    rhythm: { label: 'קצב', art: 'rhythm', footer: 'giant', ground: 'dark', words: 'פסטיבל אלקטרוני רייב טכנו האוס דיג׳יי ניאון שלושה ימים festival electronic rave techno house dj neon three days', hero: 'rhythm', titles: 'plain', motif: 'none', scene: 'halo', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 130, font: 'wide', namesFont: 'wide', layouts: { tickets: 'cards', lineup: 'table', about: 'light', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#050308', bg2: '#050308', text: '#f3eef5', accent: '#ff00ff', second: '#6a2be0' } },
    // Soft spots of every color of the flyer with heavy letters straight on them, like a festival's poster on a billboard.
    blots: { label: 'כתמים', art: 'blots', footer: 'columns', ground: 'light', words: 'פסטיבל אינדי עיר אומנות צבעוני אביב מוזיקה חיה קיץ festival indie city art colorful spring live music summer', hero: 'blots', titles: 'plain', motif: 'none', scene: 'blots', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 120, font: 'clean', namesFont: 'clean', layouts: { tickets: 'list', lineup: 'credits', about: 'big', stands: 'tiles', rooms: 'panels', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#f7e6da', bg2: '#f7e6da', text: '#0c0c0c', accent: '#19a86f', second: '#ff8f52' } },
    // A jazz festival's page: a band of color at the top, and lines that were drawn by hand all over.
    doodle: { label: 'שרבוטים', art: 'doodle', footer: 'row', ground: 'dark', words: 'ג׳אז בלוז קהילה משפחות יום סדנאות ילדים שמח הרכב jazz blues community family day workshops kids happy band', hero: 'doodle', titles: 'plain', motif: 'none', plan: 'column', shape: 'round', align: 'start', gap: 110, font: 'rounded', namesFont: 'rounded', layouts: { tickets: 'list', lineup: 'table', about: 'split', stands: 'tiles', rooms: 'columns', location: 'big', rules: 'rows', extra: 'text' },
      palette: { bg: '#222222', bg2: '#222222', text: '#ffffff', accent: '#f26a36', second: '#bfe6ee' } },
    // Tall posters with the artists' names on them, standing at different heights, and huge outlined letters that run off the page.
    posters: { label: 'כרזות', art: 'posters', footer: 'columns', ground: 'dark', words: 'פסטיבל רוק אומנות רחוב עיר הופעות אנרגטי ניאון festival rock art street city shows energetic neon', hero: 'posters', titles: 'plain', motif: 'none', plan: 'column', shape: 'sharp', align: 'start', gap: 130, font: 'wide', namesFont: 'wide', layouts: { tickets: 'list', lineup: 'duo', about: 'text', stands: 'strips', rooms: 'checker', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 4,
      palette: { bg: '#1f2027', bg2: '#1f2027', text: '#ffffff', accent: '#12f312', second: '#e0346e' } },
    // Night: a small heavy name in the middle of the dark, a sentence of facts with little pictures between them, and names that fill their rows.
    threads: { label: 'חוטים', art: 'threads', footer: 'giant', ground: 'dark', words: 'טכנו אמביינט תעשייתי לילה כהה אפל אודיו ויזואלי ניסיוני techno ambient industrial night dark audiovisual experimental', hero: 'threads', titles: 'plain', motif: 'none', scene: 'threads', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 140, font: 'wide', namesFont: 'clean', layouts: { tickets: 'list', lineup: 'credits', about: 'big', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#000000', bg2: '#000000', text: '#e4ddd3', accent: '#d8191c', second: '#8a837b' } },
    // The days that are left, and two ribbons that cross under them.
    countdown: { label: 'ספירה לאחור', art: 'countdown', footer: 'center', ground: 'dark', words: 'יום העצמאות סילבסטר מסיבה גדולה פורים סטודנטים קיץ חגיגה new year party big students summer celebration', hero: 'countdown', titles: 'plain', motif: 'none', plan: 'column', shape: 'soft', align: 'start', gap: 130, font: 'heavy', namesFont: 'heavy', layouts: { tickets: 'cards', lineup: 'table', about: 'numbers', stands: 'strips', rooms: 'panels', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#131317', bg2: '#131317', text: '#ffffff', accent: '#f3f95a', second: '#c79bff' } },
    // One sheet of a bright color on a wall of curved ribs, with a window in it that shows the wall.
    ribs: { label: 'צלעות', art: 'ribs', footer: 'columns', ground: 'accent', words: 'מותג סטודיו בוטיק מלון אדריכלות יין השקה אירוח brand studio boutique hotel architecture wine launch hospitality', hero: 'ribs', titles: 'plain', motif: 'none', scene: 'ribs', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', gap: 90, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'duo', about: 'split', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 4,
      palette: { bg: '#e6ff6b', bg2: '#e6ff6b', text: '#0f0f0d', accent: '#0f0f0d', second: '#7a2f5c' } },
    // A printed program: the date in the corner, a sentence in capitals, a row of faces, and a schedule in columns.
    program: { label: 'תוכנייה', art: 'program', footer: 'columns', ground: 'dark', words: 'היכל תרבות מופע עונה קלאסי תיאטרון מחול הופעות hall culture show season theatre dance performances', hero: 'program', titles: 'plain', motif: 'none', plan: 'column', shape: 'sharp', align: 'center', gap: 120, font: 'simple', namesFont: 'simple', layouts: { tickets: 'list', lineup: 'duo', about: 'big', stands: 'rows', rooms: 'columns', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 5,
      palette: { bg: '#151515', bg2: '#151515', text: '#f1f1f1', accent: '#f0432a', second: '#8f8f8f' } },
    // Warm light behind someone who stands in it, a panel with round corners, and cards like prints.
    dusk: { label: 'בין ערביים', art: 'dusk', footer: 'row', ground: 'dark', words: 'שקיעה זמר זמרת אקוסטי אינטימי גג נשמה סול sunset singer acoustic intimate rooftop soul rnb', hero: 'dusk', titles: 'plain', motif: 'none', scene: 'dusk', edge: 'flat', plan: 'column', shape: 'round', align: 'start', gap: 130, font: 'modern', namesFont: 'modern', layouts: { tickets: 'list', lineup: 'duo', about: 'split', stands: 'tiles', rooms: 'reel', location: 'big', rules: 'rows', extra: 'big' }, photo: 'square', columns: 3,
      palette: { bg: '#0d0d0d', bg2: '#0d0d0d', text: '#ffffff', accent: '#ff5a12', second: '#8f1d3a' } },
    echo: { old: true, label: 'הד', footer: 'giant', ground: 'dark', words: 'מועדון האוס דיסקו ריקודים אלקטרוני ניאון מסיבה אנרגטי עתידני צעיר club house disco dance electronic neon party young futuristic', hero: 'echo', titles: 'huge', motif: 'none', shape: 'soft', align: 'start', font: 'modern', namesFont: 'modern', layouts: { lineup: 'cards', about: 'light', stands: 'strips', rooms: 'lights', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#2c1257', bg2: '#2c1257', text: '#f4ecff', accent: '#ff7650', second: '#b89cff' } },
    liquid: { old: true, label: 'נוזל', footer: 'columns', ground: 'dark', words: 'טראנס פסיכדלי הזוי טבע יער מדבר גואה מסע קסום trance psychedelic psy goa forest nature desert magic', hero: 'trail', titles: 'huge', motif: 'none', scene: 'liquid', edge: 'wave', shape: 'soft', align: 'start', font: 'groovy', namesFont: 'modern', layouts: { lineup: 'cards', about: 'light', stands: 'tiles', rooms: 'doors', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#12061f', bg2: '#12061f', text: '#fff6e9', accent: '#ff5d3a', second: '#ffc53d' } },
    tunnel: { old: true, label: 'מנהרה', footer: 'row', ground: 'dark', words: 'טכנו לילה כהה היפנוטי עמוק techno night dark hypnotic deep', hero: 'portal', titles: 'huge', motif: 'none', scene: 'tunnel', edge: 'round', plan: 'rail', shape: 'round', align: 'start', font: 'wide', namesFont: 'wide', layouts: { lineup: 'cards', about: 'big', stands: 'strips', rooms: 'circles', location: 'panel', rules: 'grid', extra: 'big' },
      palette: { bg: '#06132e', bg2: '#06132e', text: '#f3f7ff', accent: '#4f8dff', second: '#ff86c8' } },
    lava: { old: true, label: 'לבה', footer: 'giant', ground: 'dark', words: 'דיסקו גרוב פאנק רטרו שנות שבעים סקסי חם disco groove funk retro seventies hot', hero: 'flood', titles: 'huge', motif: 'none', scene: 'lava', edge: 'drip', plan: 'sides', shape: 'round', align: 'start', font: 'groovy', namesFont: 'groovy', layouts: { lineup: 'cards', about: 'panel', stands: 'tiles', rooms: 'circles', location: 'big', rules: 'rows', extra: 'panel' },
      palette: { bg: '#2a0730', bg2: '#2a0730', text: '#fff1e0', accent: '#ff7a2f', second: '#f7418f' } },
    optical: { old: true, label: 'אופ ארט', footer: 'giant', ground: 'dark', words: 'אומנות עיצוב מודרני גרפי שחור לבן art design modern graphic', hero: 'flood', titles: 'outline', motif: 'none', scene: 'optical', edge: 'flat', plan: 'sheets', shape: 'sharp', align: 'start', font: 'poster', namesFont: 'poster', layouts: { lineup: 'giant', about: 'big', stands: 'tiles', rooms: 'screens', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#0a0a0a', bg2: '#0a0a0a', text: '#ffffff', accent: '#ffffff', second: '#ff4d2e' } },
    kaleido: { old: true, label: 'קליידוסקופ', footer: 'center', ground: 'dark', words: 'פסטיבל צבעוני קרנבל פורים חגיגה festival colorful carnival celebration', hero: 'portal', titles: 'tape', motif: 'none', scene: 'kaleido', edge: 'wave', plan: 'boxes', shape: 'round', align: 'start', font: 'modern', namesFont: 'modern', layouts: { lineup: 'cards', about: 'big', stands: 'stickers', rooms: 'circles', location: 'panel', rules: 'grid', extra: 'big' },
      palette: { bg: '#0b2433', bg2: '#0b2433', text: '#fff8ea', accent: '#ff5f7e', second: '#ffd23f' } },
    waves: { old: true, label: 'גלים', footer: 'columns', ground: 'dark', words: 'חוף ים קיץ גלישה שקיעה beach sea summer surf', hero: 'arch', titles: 'huge', motif: 'none', scene: 'waves', edge: 'wave', shape: 'soft', align: 'start', font: 'rounded', namesFont: 'rounded', layouts: { lineup: 'cards', about: 'big', stands: 'tiles', rooms: 'path', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0a2540', bg2: '#0a2540', text: '#fff7ea', accent: '#ff8a3d', second: '#3fc9c0' } },
    aurora: { old: true, label: 'זוהר', footer: 'row', ground: 'dark', words: 'מועדון האוס אלקטרוני עתידני צעיר ניאון club house electronic neon young futuristic', hero: 'echo', titles: 'glow', motif: 'none', scene: 'aurora', edge: 'melt', plan: 'boxes', shape: 'soft', align: 'start', font: 'modern', namesFont: 'modern', layouts: { lineup: 'cards', about: 'light', stands: 'strips', rooms: 'reel', location: 'big', rules: 'rows', extra: 'big' }, blend: true,
      palette: { bg: '#0c0a24', bg2: '#0c0a24', text: '#f3f0ff', accent: '#ff6b9a', second: '#6d7bff' } },
    sunset: { old: true, label: 'שקיעה', footer: 'center', ground: 'dark', words: 'זריחה גג פתוח רומנטי sunrise sunset rooftop open romantic', hero: 'flood', titles: 'glow', motif: 'none', scene: 'sunset', edge: 'flat', shape: 'soft', align: 'start', font: 'clean', namesFont: 'clean', layouts: { tickets: 'stubs', lineup: 'cards', about: 'big', stands: 'rows', rooms: 'path', location: 'big', rules: 'rows', extra: 'big' }, blend: true,
      palette: { bg: '#1c0f33', bg2: '#1c0f33', text: '#fff3e6', accent: '#ff7d4d', second: '#ffc46b' } },
    haze: { old: true, label: 'ערפל', footer: 'center', ground: 'dark', words: 'אינטימי רך חלומי אמביינט צ׳יל intimate soft dreamy ambient chill', hero: 'flood', titles: 'huge', motif: 'none', scene: 'haze', edge: 'melt', plan: 'halves', shape: 'round', align: 'start', font: 'wide', namesFont: 'wide', layouts: { lineup: 'table', about: 'light', stands: 'tiles', rooms: 'stack', location: 'panel', rules: 'grid', extra: 'big' }, blend: true,
      palette: { bg: '#13182b', bg2: '#13182b', text: '#f7f1ea', accent: '#ff9a76', second: '#8fb8ff' } },
    contour: { old: true, label: 'קווי גובה', footer: 'row', ground: 'dark', words: 'טראנס פסיכדלי ניאון עתידני דיגיטלי היפנוטי יער אלקטרוני trance psychedelic neon futuristic digital hypnotic electronic', hero: 'flood', titles: 'huge', motif: 'none', scene: 'contour', edge: 'round', shape: 'soft', align: 'start', font: 'wide', namesFont: 'wide', layouts: { lineup: 'cards', about: 'light', stands: 'strips', rooms: 'lights', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#04100a', bg2: '#04100a', text: '#f0fff4', accent: '#5dff5a', second: '#c9ff9e' } },
    thermal: { old: true, label: 'חום', footer: 'giant', ground: 'dark', words: 'הזוי צבעוני אומנות אינדי חם קיץ פסיכדלי ניסיוני psychedelic colorful art indie hot summer experimental', hero: 'ring', titles: 'huge', motif: 'none', scene: 'thermal', edge: 'melt', plan: 'sides', shape: 'round', align: 'start', font: 'heavy', namesFont: 'heavy', layouts: { lineup: 'giant', about: 'big', stands: 'tiles', rooms: 'panels', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0d1b2a', bg2: '#0d1b2a', text: '#fff7e6', accent: '#ff4b3e', second: '#ffb52e' } },
    laser: { old: true, label: 'לייזר', footer: 'row', ground: 'dark', words: 'טכנו רייב לייזר לילה מועדון תעשייתי כהה אנרגטי techno rave laser night club industrial dark energetic', hero: 'flood', titles: 'outline', motif: 'none', scene: 'laser', edge: 'flat', plan: 'rail', shape: 'sharp', align: 'start', font: 'poster', namesFont: 'poster', layouts: { lineup: 'giant', about: 'big', stands: 'strips', rooms: 'lights', location: 'panel', rules: 'grid', extra: 'big' },
      palette: { bg: '#050507', bg2: '#050507', text: '#ffffff', accent: '#ff5a2a', second: '#c86bd6' } },
    horizon: { old: true, label: 'אופק', footer: 'giant', ground: 'dark', words: 'שקיעה ים חוף חלום אוטופיה רטרו קיץ מדבר זריחה sunset sea beach dream utopia retro summer desert sunrise', hero: 'arch', titles: 'huge', motif: 'none', scene: 'horizon', edge: 'flat', plan: 'halves', shape: 'soft', align: 'start', font: 'heavy', namesFont: 'modern', layouts: { lineup: 'cards', about: 'big', stands: 'tiles', rooms: 'screens', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#1a0a3c', bg2: '#1a0a3c', text: '#fff4e8', accent: '#ff5136', second: '#37e6b0' } },
    cells: { old: true, label: 'תאים', footer: 'columns', ground: 'dark', words: 'טראנס גואה מיקרוסקופ טבע אורגני הזוי עמוק פסיכדלי trance goa organic nature deep psychedelic', hero: 'trail', titles: 'huge', motif: 'none', scene: 'cells', edge: 'drip', plan: 'sheets', shape: 'round', align: 'start', font: 'groovy', namesFont: 'modern', layouts: { lineup: 'cards', about: 'panel', stands: 'stickers', rooms: 'doors', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0b1230', bg2: '#0b1230', text: '#f4f1ff', accent: '#8d6bff', second: '#a8d672' } },
    foil: { old: true, label: 'נייר כסף', footer: 'giant', ground: 'light', words: 'גג רופטופ מלון קוקטיילים האוס מועדון שיק צבעוני אביב rooftop hotel cocktails house club chic spring', hero: 'flood', titles: 'spark', motif: 'none', scene: 'foil', edge: 'round', plan: 'halves', shape: 'round', align: 'start', font: 'heavy', namesFont: 'heavy', layouts: { lineup: 'pills', about: 'big', stands: 'tiles', rooms: 'reel', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#f1e4ff', bg2: '#f1e4ff', text: '#17060f', accent: '#ff4a1c', second: '#d06bff' } },
    torn: { old: true, label: 'הדפס קרוע', footer: 'giant', ground: 'main', words: 'מסיבה ריקודים האוס דיסקו אינדי רחוב צבעוני קיץ חברתי party dance house indie street colorful summer', hero: 'upright', titles: 'huge', motif: 'none', scene: 'torn', edge: 'flat', plan: 'boxes', shape: 'sharp', align: 'start', font: 'heavy', namesFont: 'heavy', layouts: { lineup: 'zigzag', about: 'big', stands: 'rows', rooms: 'stack', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#ffd21a', bg2: '#ffd21a', text: '#0d0a05', accent: '#e8380d', second: '#1f9d55' } },
    disco: { old: true, label: 'כדור דיסקו', footer: 'giant', ground: 'dark', words: 'דיסקו האוס נוסטלגיה שנות שבעים שמונים ריקודים קלאסיקות יום הולדת disco house nostalgia seventies eighties classics birthday', hero: 'ring', titles: 'glow', motif: 'none', scene: 'disco', edge: 'flat', shape: 'round', align: 'start', font: 'heavy', namesFont: 'modern', layouts: { tickets: 'stubs', lineup: 'dense', about: 'big', stands: 'tiles', rooms: 'lights', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0d1030', bg2: '#0d1030', text: '#f3eaff', accent: '#ffd84d', second: '#9a7bff' } },
    orb: { old: true, label: 'כדור זכוכית', footer: 'row', ground: 'dark', words: 'טכנו אומנות דיגיטלי ויזואלי חלל מדע בדיוני סייבר אלקטרוני techno art digital visual space cyber electronic', hero: 'flood', titles: 'tag', motif: 'none', scene: 'orb', edge: 'round', plan: 'boxes', shape: 'soft', align: 'start', font: 'wide', namesFont: 'wide', layouts: { lineup: 'duo', about: 'light', stands: 'strips', rooms: 'stack', location: 'panel', rules: 'grid', extra: 'big' },
      palette: { bg: '#04160b', bg2: '#04160b', text: '#f2ecff', accent: '#ff4b14', second: '#a47bff' } },
    slime: { old: true, label: 'ריר', footer: 'giant', ground: 'dark', words: 'רייב פסיכדלי טראנס אסיד ליל כל הקדושים מוזר פרוע אנדרגראונד rave psychedelic trance acid halloween weird wild underground', hero: 'trail', titles: 'outline', motif: 'none', scene: 'slime', edge: 'thorns', shape: 'sharp', align: 'start', font: 'groovy', namesFont: 'heavy', layouts: { lineup: 'duo', about: 'panel', stands: 'stickers', rooms: 'doors', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#050507', bg2: '#050507', text: '#f6f0ff', accent: '#3fe02b', second: '#c069ff' } },
    signs: { old: true, label: 'סימנים', footer: 'giant', ground: 'dark', words: 'דיגיטלי קוד טכנולוגיה אומנות גנרטיבי גרפי ניסיוני טכנו מינימלי digital code generative tech art graphic experimental minimal', hero: 'blocks', titles: 'huge', motif: 'none', scene: 'signs', edge: 'flat', plan: 'rail', shape: 'sharp', align: 'start', font: 'wide', namesFont: 'wide', layouts: { lineup: 'zigzag', about: 'big', stands: 'shapes', rooms: 'screens', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#0a0a12', bg2: '#0a0a12', text: '#f4f4f6', accent: '#2f5bff', second: '#ff5a36' } },
    sketchbook: { old: true, label: 'מחברת', footer: 'columns', ground: 'light', words: 'סטודיו יוצרים סדנאות שוק יריד עיצוב קהילה יום בהיר נקי studio makers workshops market fair design community daytime bright', hero: 'ticket', titles: 'corners', motif: 'paper', plan: 'boxes', shape: 'round', align: 'start', font: 'modern', namesFont: 'modern', layouts: { tickets: 'stubs', lineup: 'cloud', about: 'light', stands: 'shapes', rooms: 'path', location: 'panel', rules: 'rows', extra: 'big' },
      palette: { bg: '#eef0f2', bg2: '#eef0f2', text: '#111318', accent: '#ef6a3a', second: '#8ccf1d' } },
    silk: { old: true, label: 'משי זוהר', footer: 'row', ground: 'dark', words: 'מועדון אפטר האוס לילה אלגנטי בר קוקטיילים אלקטרוני סקסי club after house night bar cocktails electronic sleek', hero: 'corners', titles: 'rule', motif: 'none', scene: 'silk', edge: 'melt', plan: 'column', shape: 'soft', align: 'start', font: 'wide', namesFont: 'clean', layouts: { lineup: 'credits', about: 'columns', stands: 'rows', rooms: 'screens', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#040409', bg2: '#040409', text: '#f6f8ff', accent: '#2f6bff', second: '#58f03a' } },
    rims: { old: true, label: 'הילות', footer: 'giant', ground: 'dark', words: 'טכנו אנדרגראונד מינימל ניסיוני אלקטרוני לילה מועדון אומנות techno underground minimal experimental electronic night club art', hero: 'plate', titles: 'huge', motif: 'none', scene: 'rims', edge: 'flat', plan: 'boxes', shape: 'sharp', align: 'start', font: 'wide', namesFont: 'simple', layouts: { lineup: 'tracks', about: 'text', stands: 'rows', rooms: 'path', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#1b1b1d', bg2: '#1b1b1d', text: '#f4f4f2', accent: '#ff4a1f', second: '#b43df0' } },
    chrome: { old: true, label: 'כרום נוזלי', footer: 'giant', ground: 'dark', words: 'טכנו רייב עתידני דיגיטלי צעיר סטודנטים מסיבה ענקית techno rave futuristic digital young students party big', hero: 'cut', titles: 'lined', motif: 'none', scene: 'chrome', edge: 'flat', plan: 'sheets', shape: 'round', align: 'start', font: 'poster', namesFont: 'poster', layouts: { tickets: 'stubs', lineup: 'dense', about: 'big', stands: 'circles', rooms: 'reel', location: 'panel', rules: 'rows', extra: 'big' },
      palette: { bg: '#07070c', bg2: '#07070c', text: '#ffffff', accent: '#5b3bff', second: '#22d9c5' } },
    star: { old: true, label: 'כוכב', footer: 'giant', ground: 'dark', words: 'רחוב עיצוב היפ הופ גלריה השקה יצירתי צעיר נועז street design hiphop launch creative young bold', hero: 'apart', titles: 'upright', motif: 'none', scene: 'torn', edge: 'flat', plan: 'column', shape: 'sharp', align: 'start', font: 'clean', namesFont: 'clean', layouts: { lineup: 'table', about: 'big', stands: 'tiles', rooms: 'checker', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#121212', bg2: '#121212', text: '#f2f2f0', accent: '#ff5a14', second: '#c9ccd2' } },
    lens: { old: true, label: 'עדשה', footer: 'row', ground: 'dark', words: 'קונספט אומנות מוזיקה כנס השראה מודרני נקי פתיחה concept art music conference inspiration modern clean opening', hero: 'steps', titles: 'side', motif: 'none', scene: 'silk', edge: 'round', plan: 'halves', shape: 'soft', align: 'start', font: 'modern', namesFont: 'modern', layouts: { lineup: 'scatter', about: 'numbers', stands: 'rows', rooms: 'stairs', location: 'big', rules: 'rows', extra: 'big' },
      palette: { bg: '#0a0c0b', bg2: '#0a0c0b', text: '#fbfaf6', accent: '#ff4f1a', second: '#7fb6e6' } },
    fiesta: { old: true, label: 'פייסטה', footer: 'columns', ground: 'dark', words: 'פסטיבל קיץ משפחות לטיני רגאטון אוכל ילדים יום צבעוני festival summer family latin reggaeton food kids day colorful', hero: 'banner', titles: 'thrice', motif: 'none', plan: 'column', shape: 'sharp', align: 'center', font: 'wide', namesFont: 'wide', layouts: { tickets: 'cards', lineup: 'scatter', about: 'numbers', stands: 'checker', rooms: 'checker', location: 'big', rules: 'grid', extra: 'words' },
      palette: { bg: '#262626', bg2: '#262626', text: '#ffffff', accent: '#f3ee1c', second: '#ff6b78' } },
    warehouse: { old: true, label: 'מחסן', footer: 'giant', ground: 'main', words: 'טכנו מחסן אנדרגראונד תעשייתי רייב גדול לילה כהה גולמי techno warehouse underground rave industrial raw', hero: 'giant', titles: 'outline', motif: 'grid', shape: 'sharp', align: 'start', font: 'poster', namesFont: 'poster', layouts: { lineup: 'giant', about: 'big', stands: 'tiles', rooms: 'lights', location: 'big', rules: 'grid', extra: 'big' },
      palette: { bg: '#1f2bd8', bg2: '#1f2bd8', text: '#ffffff', accent: '#ff7a3c', second: '#c8d2ff' } },
    tape: { old: true, label: 'סרט סימון', footer: 'giant', ground: 'accent', words: 'רחוב היפ הופ ראפ פאנק רועש פרוע מרדני גרפיטי קרנבל street hiphop rap punk loud wild graffiti', hero: 'tape', titles: 'tape', motif: 'stripes', plan: 'sheets', shape: 'sharp', align: 'start', font: 'heavy', namesFont: 'heavy', layouts: { lineup: 'strips', about: 'panel', stands: 'rows', rooms: 'reel', location: 'big', rules: 'grid', extra: 'panel' },
      palette: { bg: '#ffce1f', bg2: '#ffce1f', text: '#16130a', accent: '#d3202f', second: '#16130a' } },
    gallery: { old: true, label: 'גלריה', footer: 'columns', ground: 'light', words: 'אומנות אמנות תערוכה מינימליסטי נקי עיצוב מוזיאון תרבות מודרני קולנוע art gallery exhibition minimal design culture modern clean', hero: 'board', titles: 'side', motif: 'none', shape: 'sharp', align: 'start', font: 'clean', namesFont: 'clean', layouts: { lineup: 'table', about: 'columns', stands: 'rows', rooms: 'path', location: 'text', rules: 'rows', extra: 'text' },
      palette: { bg: '#e6e9f0', bg2: '#e6e9f0', text: '#12151f', accent: '#d42a1e', second: '#2f49c9' } },
    calendar: { old: true, label: 'לוח שנה', footer: 'columns', ground: 'second', words: 'פסטיבל קיץ חוף שמח צבעוני משפחתי ילדים יום אביב פורים כיף festival summer beach happy colorful family kids fun', hero: 'date', titles: 'huge', motif: 'dots', plan: 'sides', shape: 'soft', align: 'start', font: 'wide', namesFont: 'wide', layouts: { tickets: 'stubs', lineup: 'cards', about: 'panel', stands: 'tiles', rooms: 'panels', location: 'panel', rules: 'grid', extra: 'panel' },
      palette: { bg: '#f7b6d2', bg2: '#f7b6d2', text: '#3a0f2c', accent: '#b8133f', second: '#fff0b8' } },
    evening: { old: true, label: 'ערב', footer: 'center', ground: 'dark', words: 'יוקרתי אלגנטי ג׳אז יין ארוחה קולינרי אינטימי קלאסי רומנטי גאלה שף luxury elegant jazz wine dinner food intimate classic romantic gala', hero: 'split', titles: 'rule', motif: 'none', shape: 'soft', align: 'center', font: 'elegant', namesFont: 'elegant', layouts: { lineup: 'tiers', about: 'big', stands: 'stickers', rooms: 'doors', location: 'big', rules: 'rows', extra: 'text' },
      palette: { bg: '#3a0c18', bg2: '#3a0c18', text: '#f9e6da', accent: '#f2a48c', second: '#d9b45f' } },
    plain: { old: true, label: 'נקי', footer: 'row', ground: 'light', words: 'פשוט קהילתי הרצאה כנס סדנה עסקי מפגש simple community talk conference workshop business meetup', hero: 'simple', titles: 'plain', motif: 'none', shape: 'soft', align: 'center', font: 'modern', namesFont: 'modern', layouts: { lineup: 'photos', about: 'text', stands: 'rows', rooms: 'columns', location: 'text', rules: 'small', extra: 'text' },
      palette: { bg: '#f3f4f8', bg2: '#f3f4f8', text: '#15151a', accent: '#4a37d6', second: '#15151a' } }
  };
  // The same colors in another arrangement: `ground` is the one behind the page, and the others take their places on it as they are.
  function arrange(colors, ground) {
    const bg = colors[ground], far = (a, b) => rgb(a).reduce((sum, v, i) => sum + Math.abs(v - rgb(b)[i]), 0) > 70;
    const strong = ['accent', 'main', 'second'].map(key => colors[key]).filter((color, i, all) => far(color, bg) && all.indexOf(color) === i).sort((a, b) => (contrast(b, bg) >= 3) - (contrast(a, bg) >= 3));
    const text = inkOf(colors, bg);
    return { bg, bg2: strong[0] || bg, text, accent: strong[0] || text, second: strong[1] || text };
  }
  // Writing on a color: the flyer's own lightest or darkest, or plain white or black when neither can be read there.
  function inkOf(colors, fill) {
    const best = colors ? [colors.light, colors.dark].sort((a, b) => contrast(b, fill) - contrast(a, fill))[0] : null;
    return best && contrast(best, fill) >= 4.5 ? best : inkOn(fill);
  }
  // The kit that the producer's keywords point to, if any do.
  function kitFromWords(words) {
    const said = (words || []).map(word => word.toLowerCase());
    const [best] = Object.entries(KITS).filter(([, kit]) => !kit.old).map(([key, kit]) => [key, said.filter(word => kit.words.split(' ').some(w => word === w || word.split(/\s+/).includes(w))).length]).sort((a, b) => b[1] - a[1]);
    return best[1] ? best[0] : null;
  }
  const cleanWords = input => (Array.isArray(input) ? input : []).filter(word => typeof word === 'string').map(word => flat(word).slice(0, 30)).filter((word, i, all) => word && all.indexOf(word) === i).slice(0, 10);
  // A design dressed in one of the kits. Order, texts, titles and whatever was hidden stay as they were.
  // `key` is one of KITS, or a template from the library (js/event-templates.js), which has the same shape and an id.
  const kitOf = key => (typeof key === 'string' ? KITS[key] : key);
  // A template can put colors behind whole sections. They're named by their part on the page, so they're always the page's own.
  function fillFor(fills, key, palette) {
    const roles = fills && Object.hasOwn(fills, key) ? fills[key].split(',') : [], own = roles.map(role => palette[role]).filter(isHex);
    if (!own.length || own.length < roles.length || own.every(color => color === palette.bg)) return null;
    return own.length > 1 && (own[0] === own[1] || worst(inkFor(null, own.join()), own) < 4.6) ? (own.find(color => color !== palette.bg)) : own.join();
  }
  // A gradient behind the whole page goes to another of its colors, if the text can be read on that one as well.
  function backdropFor(kit, colors, palette) {
    if (!kit.backdrop || kit.backdrop === 'solid' || (kit.scene && kit.scene !== 'none')) return { background: 'solid' };
    const to = [colors?.second, colors?.main, colors?.accent, colors?.dark, colors?.light, palette.second, palette.accent].find(color => isHex(color) && color !== palette.bg && worst(palette.text, [palette.bg, color, mix(palette.bg, color, 0.5)]) >= 4.6);
    return to ? { background: kit.backdrop, palette: { ...palette, bg2: to } } : { background: 'solid' };
  }
  // What only a kit with a `look` has: a gradient from the flyer's strongest color, a black header, ticket box and footer, shadows under
  // the writing and distances of its own. It's all in the producer's design afterwards, so every part of it can be changed in the editor.
  function lookOf(colors, withFlyer) {
    const lively = color => Math.max(...rgb(color)) - Math.min(...rgb(color)) > 50, strong = colors ? ['main', 'accent', 'second'].map(key => colors[key]) : [];
    // Yellow and other bright colors turn muddy when they're darkened, so another one goes first.
    const base = strong.find(color => lively(color) && luminance(color) < 0.5) || strong.find(lively) || strong[0] || KITS.beside.palette.second, light = colors && contrast(colors.light, '#000000') > 12 ? colors.light : '#ffffff';
    const deep = readableUnder(mix(base, '#02102f', 0.62), light, 7), go = [base, ...strong, light].find(color => contrast(color, '#000000') >= 4.5), shadow = { depth: 5, shade: '#000000' };
    return {
      palette: colors ? { bg: deep, bg2: readableUnder(base, light, 4.6), text: light } : {},
      header: { bg: '#000000', color: '#ffffff' },
      strips: { buyBar: { bg: '#000000' }, ticket: { bg: '#000000', shape: 'soft' } },
      buttons: { order: { bg: go, shape: 'round' }, buyBar: { bg: go }, topBuy: { bg: '#ffffff', fill: 'outline', shape: 'round' } },
      styles: {
        'about.text': { size: 1.2, ...shadow }, 'lineup.text': { color: '#ffffff', depth: 4, shade: '#000000' }, 'tickets.title': { size: 0.9 }, 'location.title': { size: 0.9 },
        ...(withFlyer ? { when: { font: 'clean', line: 1, size: 0.6, color: '#c0c0c0', ...shadow }, tagline: { line: 0.8, size: 1.2, ...shadow } } : {})
      },
      spots: { 'tickets.title': { up: 128 }, 'tickets.cards': { up: 16 }, ...(withFlyer ? { facts: { up: -6, down: -60 }, tagline: { up: 28, down: 22 } } : {}) }
    };
  }
  const LOOKS = { styles: input => cleanStyles(input), spots: input => cleanSpots(input), buttons: input => cleanButtons(input), strips: input => cleanStrips(input) };
  // Takes such a look off a page again, before it's dressed in another kit. What the producer changed since then stays.
  function shedLook(design) {
    if (!Object.hasOwn(KITS, design.kit || '') || !KITS[design.kit].look) return design;
    const look = lookOf(design.colors, true), bare = { ...design, header: { ...design.header }, stickyTop: false, dateFormat: design.dateFormat === 'short' ? 'long' : design.dateFormat };
    for (const [group, clean] of Object.entries(LOOKS)) {
      const own = clean(design[group]), worn = clean(look[group]);
      bare[group] = Object.fromEntries(Object.entries(own).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(worn[key])));
    }
    if (bare.header.bg === look.header.bg && bare.header.color === look.header.color) Object.assign(bare.header, { bg: null, color: null });
    // The flyer gives its place back to the opening, where the name is.
    bare.hidden = [...new Set([...(design.hidden || []).filter(key => key !== 'title' && key !== 'heroBuy'), 'flyer'])];
    bare.sections = design.sections.map(s => ({ ...s, ...(['about', 'lineup'].includes(s.key) ? { title: true } : {}), ...(s.sample ? { on: true } : {}) }));
    return bare;
  }
  function putLook(design, colors, withFlyer) {
    const look = lookOf(colors, withFlyer), put = { ...design, background: 'down', stickyTop: true, dateFormat: 'short', palette: { ...design.palette, ...look.palette }, header: { ...design.header, ...look.header } };
    for (const group of Object.keys(LOOKS)) put[group] = { ...design[group], ...look[group] };
    if (withFlyer) Object.assign(put, { flyer: { ...design.flyer, place: 'side', side: 'start', size: 42, sticky: true }, hidden: [...new Set([...(design.hidden || []).filter(key => key !== 'flyer'), 'title', 'heroBuy'])] });
    // The text and the names speak for themselves here, and examples wait until they're wanted.
    put.sections = design.sections.map(s => ({ ...s, ...(s.key === 'about' ? { title: false, space: 112 } : s.key === 'lineup' ? { title: false } : {}), ...(s.sample ? { on: false } : {}) }));
    return put;
  }
  // An art direction always comes with its own lettering, and in place of a flyer beside the page: it's what makes it what it is.
  function wearKit(input, key, { fonts = true, palette = true, colors = input.colors } = {}) {
    const kit = kitOf(key), art = kit.art || Object.hasOwn(ART, kit.hero || ''), { font, namesFont, layouts } = kit, design = shedLook(input);
    const worn = { ...design, kit: typeof key === 'string' ? key : key.id || null, art: kit.art || null, footer: { ...design.footer, layout: kit.footer || 'columns' }, ...(kit.hero === 'flyer' || art ? { hidden: [...new Set([...(design.hidden || []), 'flyer'])] } : {}), hero: kit.hero, titles: kit.titles, allTitles: false, motif: kit.motif, scene: kit.scene || 'none', edge: kit.edge || 'flat', plan: kit.plan || 'column', blend: !!kit.blend, shape: kit.shape, align: kit.align, width: 1200, gap: kit.gap || 120, drawing: kit.drawing || design.drawing || null, ...(fonts || art ? { font, namesFont } : {}), ...(colors ? { background: 'solid', colors, palette: arrange(colors, kit.ground) } : palette ? { background: 'solid', palette: { ...design.palette, ...kit.palette } } : {}) };
    // Colors that the last template put behind sections go with it. Those that the producer chose stay.
    Object.assign(worn, fonts || palette || colors ? backdropFor(kit, colors, worn.palette) : {});
    const dressed = { ...worn, sections: design.sections.map(({ kitBg, kitTile, ...s }) => {
      const mine = s.bg && s.bg !== kitBg, fill = mine ? null : fillFor(kit.fills, s.key, worn.palette), ownTile = s.tile && s.tile !== kitTile, tile = ownTile ? null : fillFor(kit.tiles, s.key, { ...worn.palette, bg: fill && !fill.includes(',') ? fill : worn.palette.bg });
      return { ...s, layout: layouts[s.key] || (s.layout === 'stubs' ? 'list' : s.layout), skin: kit.skins?.[s.key] !== undefined ? kit.skins[s.key] : (Object.hasOwn(SECTIONS, s.key) && kit.art) || null, align: null, space: null, ...(mine ? {} : { bg: fill, turn: 'diagonal' }), ...(fill ? { kitBg: fill } : {}), ...(ownTile ? {} : { tile }), ...(tile ? { kitTile: tile } : {}), ...(s.key === 'lineup' && kit.photo ? { photo: kit.photo, columns: kit.columns || 3 } : {}) };
    }) };
    return kit.look ? putLook(dressed, colors, !!colors || !palette) : dressed;
  }
  const ENDLESS = ['duet', 'gazette', 'ribs']; // frames that show their own background all the way down
  // Another opening on the same page. One that belongs to a direction brings the background that it was made for, unless the page's
  // frame shows its own background all the way down.
  function openWith(design, hero) {
    const kit = Object.hasOwn(ART, hero) ? KITS[hero] : null, keeps = ENDLESS.includes(design.art) || hero === 'duet';
    return { ...design, hero, ...(kit && !keeps ? { scene: kit.scene || 'none', edge: kit.edge || 'flat' } : {}) };
  }
  // One section in the design of a direction, or in one of the plain layouts when `skin` is null.
  function dressSection(section, skin, layout) {
    const own = Object.hasOwn(ART, skin || '') ? skin : null, all = layoutsOf(section.key), usual = own && KITS[own].layouts[section.key];
    return { ...section, skin: own, layout: pick(all, layout, pick(all, usual, section.layout === 'stubs' ? 'list' : section.layout)) };
  }
  // The design of a new page: a kit, every section in its place, and rooms and stands from the flyer or as examples.
  function starter(base, { kit = 'portrait', rooms = [], stands = [], showFlyer = false, align = null } = {}) {
    const found = { rooms, stands }, design = cleanDesign(base);
    const sections = (ORDER[kitOf(kit)?.order] || ORDER.story).map(key => ({
      ...design.sections.find(s => s.key === key), on: true, ...(ITEMS.includes(key) ? { items: found[key].length ? found[key] : SAMPLES[key], sample: !found[key].length } : {})
    }));
    const worn = wearKit({ ...design, sections }, kit, { fonts: false, palette: false });
    return cleanDesign({ ...worn, align: align || worn.align, hidden: kitOf(kit)?.look ? worn.hidden : showFlyer ? [] : ['flyer'] });
  }
  const BACKGROUNDS = { solid: 'צבע אחד', down: 'למטה', diagonal: 'באלכסון', center: 'מהמרכז' };
  const ALIGNS = { start: 'ימין', center: 'מרכז', end: 'שמאל' };
  const SHAPES = { sharp: 'ישרות', soft: 'מעוגלות', round: 'עגולות' };
  const PHOTOS = { round: 'עיגול', square: 'ריבוע' };
  const BRANDS = { producer: 'שם ההפקה', event: 'שם האירוע' }; // what the top bar says when there's no logo
  // Single things a producer can take off the page; whole sections are turned off in `sections`. Price,
  // minimum age and rules are always in the order form, so buyers see them there whatever is hidden here.
  const ELEMENTS = {
    flyer: 'הפלייר', brand: 'לוגו או שם למעלה', share: 'כפתור שיתוף למעלה', menu: 'תפריט חלקים למעלה', topBuy: 'כפתור כרטיסים למעלה', heroBuy: 'כפתור כרטיסים ליד הכותרת', buyBar: 'פס כרטיסים למטה בטלפון', title: 'שם האירוע', tagline: 'שורת משנה',
    when: 'תאריך ושעה', hours: 'שעה', place: 'מקום', photos: 'תמונות של אמנים', names: 'שמות של אמנים', notes: 'שורה מתחת לשם האמן', times: 'שעות הופעה', links: 'קישורים של אמנים', prices: 'מחירי כרטיסים', cost: 'פירוט המחיר בקטן', minAge: 'גיל מינימלי', maps: 'קישורי ניווט',
    phone: 'טלפון לשאלות', footer: 'שם ההפקה או הלוגו בתחתית', footMenu: 'חלקי הדף בתחתית', footInfo: 'תאריך ומקום בתחתית', footRights: 'שורת זכויות בתחתית'
  };
  const SECTIONS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', rooms: 'חדרים ורחבות', stands: 'דוכנים', extra: 'טקסט נוסף', location: 'איך מגיעים', rules: 'תקנון' };
  // Sections made of a few items, each with a name, a small line and a sentence.
  const ITEMS = ['rooms', 'stands'], MAX_ITEMS = 16;
  // What a new page starts with, so that it looks finished from the first minute. The rooms and stands are examples of what can be there
  // and not facts about the event: they carry `sample`, and buyers don't see them until the producer changes or approves them.
  const SAMPLES = {
    rooms: [{ name: 'הרחבה המרכזית', note: 'טכנו והאוס', text: 'המערכת הגדולה, התאורה והשמות הגדולים של הערב.' }, { name: 'החדר השני', note: 'דיסקו וגרוב', text: 'קטן, צפוף וחם. למי שרוצה לשיר את המילים.' }, { name: 'החצר', note: 'צ׳יל', text: 'ספות, אוויר ומוזיקה שאפשר לדבר לידה.' }],
    stands: [{ name: 'אוכל', note: 'חם, עד הסוף', text: '' }, { name: 'בר', note: 'קוקטיילים ובירה', text: '' }, { name: 'קפה', note: 'גם בארבע בבוקר', text: '' }, { name: 'אומנות', note: 'יוצרים מקומיים', text: '' }, { name: 'יד שנייה', note: 'בגדים ותקליטים', text: '' }]
  };
  const blurb = (title, words = []) => `יש אירועים שנגמרים כשנדלקים האורות, ויש כאלה שממשיכים איתכם הביתה. את ${title || 'האירוע הזה'} בנינו בשביל הסוג השני: מוזיקה טובה, אנשים טובים ומקום שאפשר לשכוח בו לרגע מהשעון.${words.length ? `\n\nהאירוע במילים: ${words.join(', ')}.` : ''}\n\nתגיעו מוקדם, תישארו עד הסוף, ותביאו את האנשים שאתם הכי אוהבים לרקוד לידם. על כל השאר אנחנו כבר עובדים.`;
  const RULES = ['הכניסה בהצגת תעודה מזהה, ובהתאם לגיל המינימלי של האירוע.', 'כל כרטיס תקף לאדם אחד ולכניסה אחת.', 'אין להכניס נשק, סמים או כלי זכוכית.', 'אנחנו שומרים אחד על השנייה. מי שמטריד או פוגע יורחק מהאירוע.', 'ההפקה רשאית לא להכניס או להרחיק מי שמסכן את עצמו או אחרים.', 'ביטולים והחזרים לפי חוק הגנת הצרכן.'].map((line, i) => `${i + 1}. ${line}`).join('\n');
  const HEADINGS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', rooms: 'החדרים', stands: 'דוכנים', extra: 'דוכנים', location: 'איך מגיעים', rules: 'תקנון האירוע' };
  // Sections that producers add themselves: a title, text, a picture and a link, all optional.
  const ADDED = ['text1', 'text2', 'text3', 'text4', 'text5', 'text6', 'text7', 'text8'];
  const layoutsOf = key => LAYOUTS[ADDED.includes(key) ? 'added' : key];
  // bg and bg2 are the page's one background: a color, or a gradient between the two.
  const PALETTE = { bg: '#1b1230', bg2: '#3a1a4d', text: '#ffffff', accent: '#ff5c8a', second: '' }; // second: another strong color; without one it's the text's
  // Buttons that can each have their own words and look: the header's, the opening's, the bar on phones, the
  // one beside every ticket, and an added section's link (whose words are kept with the section).
  // Whether buyers see how many tickets are left. FEW: from how many on it's "few".
  const LEFT = { off: 'לא', low: 'כשנשארו מעט', always: 'תמיד' }, FEW = 20;
  // The two parts of a ticket's price, in small print. The sums beside the words are always the real ones.
  const COST = { ticket: 'מחיר כרטיס', fee: 'דמי רכישה אונליין' };
  const BUTTONS = { topBuy: 'לכרטיסים', heroBuy: 'לכרטיסים', buyBar: 'לכרטיסים', order: 'הזמנה', ...Object.fromEntries(ADDED.map(key => [key, ''])) };
  // The two strips that hold prices and buttons: the bar at the bottom of a phone, and the row of each ticket.
  const STRIPS = { buyBar: 'הפס למטה בטלפון', ticket: 'השורה של כל כרטיס' };
  // How the end of the page is laid out.
  const FOOTERS = { columns: 'עמודות', row: 'שורה אחת', center: 'באמצע', giant: 'שם ענק' }, MAX_LINKS = 6;
  // The platform's own pages, such as { label: 'תנאי שימוש', url: '/terms.html' }. Shown at the end of every event's page, also where the producer
  // turned the footer off.
  const LEGAL = [];
  const FILLS = { fill: 'מלא', outline: 'מסגרת' };
  const HEADER_PLACES = { start: 'בצד', center: 'באמצע' };
  const DATE_FORMATS = ['long', 'noYear', 'day', 'short', 'english', 'englishShort'];
  // Lettering that can have its own font, color, weight, size and depth, and the kind it starts from.
  const STYLES = {
    brand: 'body', title: 'title', tagline: 'body', when: 'names', place: 'body',
    ...Object.fromEntries([...Object.keys(SECTIONS), ...ADDED].map(key => [`${key}.title`, 'title'])),
    ...Object.fromEntries(ADDED.map(key => [`${key}.text`, 'body'])),
    'lineup.text': 'names', 'rooms.text': 'names', 'stands.text': 'names', 'about.text': 'body', 'extra.text': 'body', 'location.text': 'body', 'rules.text': 'body', 'ticket.text': 'body', 'footer.name': 'title', 'footer.text': 'body'
  };
  // Texts of a few lines that can be laid out on their own: which way they lean, how far apart the lines are, how much of the
  // width they take, and a color behind them. Their lines are kept exactly as they were typed.
  const BLOCKS = ['about.text', 'extra.text', 'rules.text', ...ADDED.map(key => `${key}.text`)];
  // Single things that can have a place of their own: which side they stand on, and more room above or below them.
  // Those whose width can be changed. A title's letters are as wide as their size, so for titles it's the size that changes.
  const WIDENED = ['tagline', 'facts', 'lineup.cards', 'rooms.cards', 'stands.cards', 'tickets.cards', 'location.text'];
  const SPOTS = ['title', 'tagline', 'facts', 'heroBuy', ...[...Object.keys(SECTIONS), ...ADDED].map(key => `${key}.title`), 'lineup.cards', 'rooms.cards', 'stands.cards', 'tickets.cards', 'location.text', ...ADDED.map(key => `${key}.link`)];
  const PULLS = { right: 'ימין', center: 'מרכז', left: 'שמאל' };
  const TURNS = { down: 'למטה', diagonal: 'באלכסון', side: 'לצד' }; // which way two colors run
  const LEANS = { right: 'ימין', center: 'מרכז', left: 'שמאל', justify: 'שני הצדדים' };
  const LISTED = /^(?:[•✓–*-]|\d{1,3}[.)]) /; // how an item of a list begins
  // Titles and names start bold and text doesn't.
  const startsBold = target => STYLES[target] !== 'body' || target === 'tagline' || target === 'brand';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const pick = (options, value, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  // What a section, a card or a button is filled with: one color, or two with a comma between them that run into each other.
  const cleanFill = value => (typeof value === 'string' && /^#[0-9a-f]{6}(,#[0-9a-f]{6})?$/i.test(value) ? value.toLowerCase() : null);
  const stops = fill => fill.split(',');
  const between = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

  // One look for lettering. depth: how far the letters stand out, 0 to 10; shade: the color of their side.
  function cleanStyle(s) {
    const style = {};
    if (!s || typeof s !== 'object') return style;
    if (pick(FONTS, s.font)) style.font = s.font;
    if (isHex(s.color)) style.color = s.color.toLowerCase();
    if (typeof s.bold === 'boolean') style.bold = s.bold;
    if (Number.isFinite(s.size) && s.size !== 1) style.size = Math.round(between(s.size, 0.5, 2, 1) * 100) / 100;
    if (Number.isFinite(s.depth)) style.depth = Math.round(between(s.depth, 0, 10));
    if (isHex(s.shade)) style.shade = s.shade.toLowerCase();
    if (Number.isFinite(s.stroke)) style.stroke = Math.round(between(s.stroke, 0, 10));
    if (s.italic === true) style.italic = true;
    if (s.underline === true) style.underline = true;
    if (Number.isFinite(s.spacing) && s.spacing) style.spacing = Math.round(between(s.spacing, -5, 40)); // between the letters, in hundredths of their size
    if (Number.isFinite(s.line)) style.line = Math.round(between(s.line, 0.7, 2.6) * 100) / 100;
    if (isHex(s.strokeColor)) style.strokeColor = s.strokeColor.toLowerCase();
    return style;
  }
  function cleanStyles(input) {
    const out = {};
    for (const target of Object.keys(STYLES)) {
      const style = cleanStyle(input && Object.hasOwn(input, target) ? input[target] : null);
      if (!style.depth) delete style.depth;
      if (!style.stroke) delete style.stroke;
      if (Object.keys(style).length) out[target] = style;
    }
    return out;
  }
  // Parts of a text that look different from the rest of it. A text is named by where it's written: title,
  // heading:about, part:text1, name:<artist>. head is how the part begins, so that a part finds its words
  // again after the text was changed somewhere else, and is dropped when they're gone.
  const MARKED = /^(title|brand|tagline|when|place|description|extraTitle|extraText|rules|location|(heading|part):\w{1,12}|name:[^]{1,100})$/;
  const sameLook = (a, b) => JSON.stringify(cleanStyle(a)) === JSON.stringify(cleanStyle(b));
  function cleanMarks(input) {
    const out = {};
    if (!input || typeof input !== 'object') return out;
    for (const key of Object.keys(input).slice(0, 120)) {
      if (!MARKED.test(key) || !Array.isArray(input[key])) continue;
      const parts = [];
      for (const m of input[key].slice(0, 60)) {
        if (!m || !Number.isInteger(m.from) || !Number.isInteger(m.to) || m.from < (parts.at(-1)?.to ?? 0) || m.to <= m.from || m.to > 12000 || typeof m.head !== 'string' || !m.head) continue;
        const style = cleanStyle(m);
        if (Object.keys(style).length) parts.push({ from: m.from, to: m.to, head: m.head.slice(0, 40), ...style });
      }
      if (parts.length) out[key] = parts;
    }
    return out;
  }
  // The event's name and the one in the header are plain names wherever else they're used, so where their lines break is part of
  // the design: the name with its breaks, for as long as it's still the same name.
  const flat = text => String(text || '').replace(/\s+/g, ' ').trim();
  function cleanLines(input) {
    const out = {};
    for (const key of ['title', 'brand']) {
      const lines = typeof input?.[key] === 'string' ? input[key].split('\n').map(flat).filter(Boolean) : [];
      if (lines.length > 1 && lines.length <= 6) out[key] = lines.join('\n').slice(0, 160);
    }
    return out;
  }
  const lined = (design, key, name) => (design.lines[key] && flat(design.lines[key]) === flat(name) ? design.lines[key] : name);
  // The parts that are really in this text, in order.
  function partsIn(marks, text) {
    let end = 0;
    return (marks || []).flatMap(m => {
      const from = text.startsWith(m.head, m.from) ? m.from : text.indexOf(m.head, end), to = Math.min(text.length, from + m.to - m.from);
      if (from < end || to <= from) return [];
      end = to;
      return [{ ...m, from, to }];
    });
  }
  // Changes the look of one stretch of a text; a null patch gives it back the look of the rest.
  function restyle(marks, text, from, to, patch) {
    const parts = partsIn(marks, text), out = [];
    const cuts = [...new Set([0, text.length, from, to, ...parts.flatMap(m => [m.from, m.to])])].filter(at => at >= 0 && at <= text.length).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [start, end] = [cuts[i], cuts[i + 1]], inside = start >= from && end <= to;
      const old = cleanStyle(parts.find(m => m.from <= start && m.to >= end)), style = !inside ? old : patch ? cleanStyle({ ...old, ...patch }) : {};
      if (!Object.keys(style).length) continue;
      const last = out.at(-1);
      if (last && last.to === start && sameLook(last, style)) last.to = end; else out.push({ from: start, to: end, ...style });
    }
    return out.map(m => ({ ...m, head: text.slice(m.from, Math.min(m.to, m.from + 40)) }));
  }
  // Moves the parts along when the text itself is changed: letters typed inside or right after a part join it.
  function follow(marks, before, after) {
    let start = 0, tail = 0;
    while (start < before.length && before[start] === after[start]) start++;
    while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
    let end = before.length - tail;
    const by = after.length - before.length;
    // Taking "two " out of "one two three" could as well have been "wo t": the one that starts a word is meant.
    if (start === after.length - tail) {
      for (let k = 0; start - k >= 0; k++) {
        if (start - k === 0 || /\s/.test(before[start - k - 1])) { start -= k; end -= k; break; }
        if (before[start - k - 1] !== before[end - k - 1]) break;
      }
    }
    const from = at => (at >= end && at > start ? at + by : Math.min(at, Math.max(start, end + by)));
    const to = at => (at >= end ? at + by : Math.min(at, start));
    return partsIn(marks, before).map(m => ({ ...m, from: from(m.from), to: to(m.to) })).filter(m => m.to > m.from).map(m => ({ ...m, head: after.slice(m.from, Math.min(m.to, m.from + 40)) }));
  }
  function cleanButtons(input) {
    const out = {};
    for (const key of Object.keys(BUTTONS)) {
      const b = input && Object.hasOwn(input, key) ? input[key] : null;
      if (!b || typeof b !== 'object') continue;
      const { font, color, bold, size } = cleanStyle(b), button = {};
      if (font) button.font = font;
      if (color) button.color = color;
      if (bold !== undefined) button.bold = bold;
      if (size) button.size = Math.min(1.6, Math.max(0.7, size));
      if (Number.isFinite(b.wide)) button.wide = Math.round(between(b.wide, 100, 560));
      if (cleanFill(b.bg)) button.bg = cleanFill(b.bg);
      if (b.fill === 'outline') button.fill = 'outline';
      if (pick(SHAPES, b.shape)) button.shape = b.shape;
      if (typeof b.text === 'string' && b.text.trim()) button.text = b.text.trim().slice(0, 40);
      if (Object.keys(button).length) out[key] = button;
    }
    return out;
  }

  function cleanBlocks(input) {
    const out = {};
    for (const target of BLOCKS) {
      const b = input && Object.hasOwn(input, target) ? input[target] : null;
      if (!b || typeof b !== 'object') continue;
      const block = {};
      if (pick(LEANS, b.align)) block.align = b.align;
      if (Number.isFinite(b.line)) block.line = Math.round(between(b.line, 1, 2.6) * 100) / 100;
      if (Number.isFinite(b.wide)) block.wide = Math.round(between(b.wide, 30, 100));
      if (isHex(b.bg)) block.bg = b.bg.toLowerCase();
      if (Object.keys(block).length) out[target] = block;
    }
    return out;
  }
  function cleanSpots(input) {
    const out = {};
    for (const key of SPOTS) {
      const s = input && Object.hasOwn(input, key) ? input[key] : null, spot = {};
      if (!s || typeof s !== 'object') continue;
      if (pick(PULLS, s.align)) spot.align = s.align;
      if (WIDENED.includes(key) && Number.isFinite(s.wide)) spot.wide = Math.round(between(s.wide, 20, 100));
      for (const side of ['up', 'down']) if (Number.isFinite(s[side]) && s[side]) spot[side] = Math.round(between(s[side], -60, 240));
      if (Object.keys(spot).length) out[key] = spot;
    }
    return out;
  }
  // bg, color, line and price are colors; clear is no background at all; plain is no line around.
  function cleanStrips(input) {
    const out = {};
    for (const key of Object.keys(STRIPS)) {
      const s = input && Object.hasOwn(input, key) ? input[key] : null;
      if (!s || typeof s !== 'object') continue;
      const { font, bold, size, color } = cleanStyle(s), strip = {};
      for (const name of ['bg', 'line', 'price']) if (isHex(s[name])) strip[name] = s[name].toLowerCase();
      if (color) strip.color = color;
      if (font) strip.font = font;
      if (bold !== undefined) strip.bold = bold;
      if (size) strip.size = Math.min(1.5, Math.max(0.8, size));
      if (pick(SHAPES, s.shape)) strip.shape = s.shape;
      if (s.plain === true) strip.plain = true;
      if (key === 'ticket' && s.clear === true) strip.clear = true;
      if (key === 'buyBar' && s.float === true) strip.float = true;
      if (key === 'buyBar' && typeof s.text === 'string' && s.text.trim()) strip.text = s.text.trim().slice(0, 60);
      if (Object.keys(strip).length) out[key] = strip;
    }
    return out;
  }

  // Whatever is stored or sent, only known choices and real colors come out: these values end up in CSS.
  function cleanDesign(input) {
    const d = input && typeof input === 'object' ? input : {};
    const palette = {};
    for (const key of Object.keys(PALETTE)) palette[key] = isHex(d.palette?.[key]) ? d.palette[key].toLowerCase() : PALETTE[key];
    // Designs from before the flyer was always shown whole keep their colors, fonts and sections.
    if (!d.flyer && isHex(d.palette?.bg)) { palette.bg = readableUnder(palette.bg, palette.text); palette.bg2 = palette.bg; }
    const textOf = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    const sections = [];
    const section = (key, s) => ({
      key, on: s.on !== false, title: s.title !== false, heading: typeof s.heading === 'string' ? s.heading.trim().slice(0, 80) : '',
      layout: pick(layoutsOf(key), key === 'lineup' && !d.flyer && s.layout === 'cards' ? null : s.layout, Object.keys(layoutsOf(key))[0]), align: pick(ALIGNS, s.align, null),
      // The direction whose design the section wears. Pages from before it could be chosen for each wear their page's.
      skin: pick(ART, s.skin === undefined && !ADDED.includes(key) ? (d.art === undefined ? d.hero : d.art) : s.skin, null),
      space: Number.isFinite(s.space) && d.flyer ? Math.round(between(s.space, 0, 240)) : null, ...(Number.isFinite(s.wide) ? { wide: Math.round(between(s.wide, 30, 100)) } : {}),
      ...(key === 'lineup' ? { columns: Math.round(between(s.columns, 2, 6, 3)), photo: pick(PHOTOS, s.photo, 'round') } : {}),
      // bg: a color behind the whole section; tile: one color for all its cards. Without them both follow from the page's colors.
      bg: cleanFill(s.bg), tile: cleanFill(s.tile), turn: pick(TURNS, s.turn, 'diagonal'), ...(cleanFill(s.kitBg) ? { kitBg: cleanFill(s.kitBg) } : {}), ...(cleanFill(s.kitTile) ? { kitTile: cleanFill(s.kitTile) } : {}),
      ...(key === 'lineup' ? { cards: Object.fromEntries(Object.entries(s.cards && typeof s.cards === 'object' ? s.cards : {}).slice(0, 60).filter(([name, color]) => name.length <= 100 && cleanFill(color)).map(([name, color]) => [name, cleanFill(color)])) } : {}),
      ...(ITEMS.includes(key) ? { items: (Array.isArray(s.items) ? s.items : []).slice(0, MAX_ITEMS).map(i => ({ name: textOf(i?.name, 80), note: textOf(i?.note, 100), text: textOf(i?.text, 600), ...(cleanFill(i?.color) ? { color: cleanFill(i.color) } : {}) })), sample: s.sample === true } : {}),
      ...(ADDED.includes(key) ? { text: textOf(s.text, 4000), link: textOf(s.link, 500), linkText: textOf(s.linkText, 60) } : {})
    });
    for (const s of Array.isArray(d.sections) ? d.sections : []) {
      if (s && typeof s.key === 'string' && (Object.hasOwn(SECTIONS, s.key) || ADDED.includes(s.key)) && !sections.some(x => x.key === s.key)) sections.push(section(s.key, s));
    }
    // Pages from before there were rooms and stands don't get them by themselves.
    for (const key of Object.keys(SECTIONS)) if (!sections.some(x => x.key === key)) sections.push(section(key, ITEMS.includes(key) ? { on: false } : {}));
    const f = d.flyer && typeof d.flyer === 'object' ? d.flyer : {}, first = TEMPLATES.stickyRight;
    return {
      flyer: {
        place: pick(PLACES, f.place, first.flyer.place), side: pick(SIDES, f.side, first.flyer.side), size: Math.round(between(f.size, 20, 100, first.flyer.size)),
        sticky: typeof f.sticky === 'boolean' ? f.sticky : first.flyer.sticky, ratio: between(f.ratio ?? d.art?.ratio, 0.3, 4, 0)
      },
      kit: pick(KITS, d.kit, null) || (typeof d.kit === 'string' && /^t-[0-9a-f-]{36}$/.test(d.kit) ? d.kit : null), hero: pick(HEROES, d.hero, 'simple'), art: pick(ART, d.art === undefined ? d.hero : d.art, null), drawing: D.clean(d.drawing) || (d.hero === 'drawn' ? D.FIRST : null), titles: pick(TITLES, d.titles, 'plain'), allTitles: d.allTitles === true, // the producer's choice counts for sections in a direction's design as well
      motif: pick(MOTIFS, d.motif, 'none'), scene: pick(SCENES, d.scene, 'none'), edge: pick(EDGES, d.edge, 'flat'), plan: pick(PLANS, d.plan, 'column'), blend: d.blend === true,
      colors: FLYER_COLORS.every(key => isHex(d.colors?.[key])) ? Object.fromEntries(FLYER_COLORS.map(key => [key, d.colors[key].toLowerCase()])) : null, keywords: cleanWords(d.keywords),
      stickyTop: d.stickyTop === true, // the header stays in view while the page scrolls
      // bg and color: null is the page's own. height and logo: null is the usual size.
      header: {
        bg: isHex(d.header?.bg) ? d.header.bg.toLowerCase() : null, color: isHex(d.header?.color) ? d.header.color.toLowerCase() : null, line: d.header?.line === true,
        height: Number.isFinite(d.header?.height) ? Math.round(between(d.header.height, 48, 160)) : null, logo: Number.isFinite(d.header?.logo) ? Math.round(between(d.header.logo, 24, 130)) : null,
        place: pick(HEADER_PLACES, d.header?.place, 'start')
      },
      // Like the header, unless it has colors of its own.
      footer: {
        on: d.footer?.on !== false, layout: pick(FOOTERS, d.footer?.layout, 'columns'), bg: cleanFill(d.footer?.bg), turn: pick(TURNS, d.footer?.turn, 'diagonal'), color: isHex(d.footer?.color) ? d.footer.color.toLowerCase() : null, line: d.footer?.line === true,
        space: Number.isFinite(d.footer?.space) ? Math.round(between(d.footer.space, 12, 160)) : null, text: textOf(d.footer?.text, 600),
        links: (Array.isArray(d.footer?.links) ? d.footer.links : []).slice(0, MAX_LINKS).map(l => ({ name: textOf(l?.name, 40), url: textOf(l?.url, 500) }))
      },
      dateFormat: DATE_FORMATS.includes(d.dateFormat) ? d.dateFormat : 'long',
      width: Math.round(between(d.width, 520, 1320, first.width)),
      gap: Math.round(between(d.flyer ? d.gap : NaN, 16, 200, 80)),
      background: pick(BACKGROUNDS, d.background, 'solid'),
      align: pick(ALIGNS, d.align, 'start'),
      font: pick(FONTS, d.font, 'modern'),
      namesFont: pick(FONTS, d.namesFont, pick(FONTS, d.font, 'modern')),
      shape: pick(SHAPES, d.shape, 'soft'),
      brandName: pick(BRANDS, d.brandName, 'producer'),
      hidden: Object.keys(ELEMENTS).filter(key => Array.isArray(d.hidden) && d.hidden.includes(key)),
      palette, styles: cleanStyles(d.styles), marks: cleanMarks(d.marks), lines: cleanLines(d.lines), buttons: cleanButtons(d.buttons), strips: cleanStrips(d.strips), cost: Object.fromEntries(Object.keys(COST).map(key => [key, textOf(d.cost?.[key], 40)])), tickets: { date: d.tickets?.date === true, until: d.tickets?.until === true, left: pick(LEFT, d.tickets?.left, 'off') }, blocks: cleanBlocks(d.blocks), spots: cleanSpots(d.spots), sections
    };
  }

  // ---------- Colors ----------
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hex = parts => '#' + parts.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, share) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * share)); };
  function luminance(color) {
    const [r, g, b] = rgb(color).map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  // A flyer's background is often too middling to read on. It keeps its color but goes darker, or
  // lighter under dark text, until the text stands out.
  function readableUnder(bg, text, ratio = 6.6) {
    const away = luminance(text) > 0.4 ? '#000000' : '#ffffff';
    let next = bg;
    for (let share = 0; share < 0.8 && contrast(text, next) < ratio; share += 0.04) next = mix(bg, away, share);
    return next;
  }
  // Everything people press or fill in (tickets, the order form, their ticket) looks the same on
  // every event: calm neutral surfaces like a phone's own. Only the button color is the event's.
  const UI = {
    dark: { surface: '#1c1c1e', field: '#2c2c2e', ink: '#ffffff', quiet: '#aeaeb4', line: '#3d3d41' },
    light: { surface: '#ffffff', field: '#f2f2f7', ink: '#1d1d1f', quiet: '#5f5f66', line: '#dcdce1' }
  };
  const worst = (color, on) => Math.min(...on.map(bg => contrast(color, bg)));
  const inkOn = (...on) => (worst('#ffffff', on) >= worst('#000000', on) ? '#ffffff' : '#000000');
  // The same color, pushed towards white or black until it can be read on every background given.
  function readable(color, on, ratio) {
    const target = inkOn(...on);
    for (let share = 0; share <= 1; share += 0.05) {
      const next = mix(color, target, share);
      if (worst(next, on) >= ratio) return next;
    }
    return target;
  }
  // The background is exactly what was chosen. Text and accent move, if they must, to stay readable on it.
  function colorsFor(design) {
    const p = design.palette;
    const on = design.background === 'solid' ? [p.bg] : [p.bg, p.bg2, mix(p.bg, p.bg2, 0.5)];
    const dark = inkOn(...on) === '#ffffff';
    if (design.colors) return flyerColors(design, on, dark);
    const text = readable(p.text, on, 4.6);
    const go = worst(p.accent, on) >= 1.8 ? p.accent : text; // the button in the opening mustn't sink into the page
    const ui = dark ? UI.dark : UI.light;
    // Tiles, panels and tapes are filled with the page's strong colors, each with writing that can be read on it.
    const second = p.second || p.text, wash = mix(p.bg, text, 0.12);
    const tones = [p.accent, second, wash, text].map(fill => (worst(fill, on) < 1.25 ? wash : fill));
    const action = readable(p.accent, [ui.surface, ui.field], 3);
    return {
      on, dark, bg: p.bg, bg2: design.background === 'solid' ? p.bg : p.bg2, text,
      soft: readable(mix(text, p.bg, 0.22), on, 4.6),
      accent: readable(p.accent, on, 3.4), // big lettering only
      go, onGo: inkOn(go), tones,
      ui: { ...ui, accent: action, onAccent: inkOn(action), error: readable('#ff453a', [ui.surface, ui.field], 4.6) }
    };
  }
  // A page in a flyer's colors never changes them. Where one can't be read or seen, another of them is used instead.
  function flyerColors(design, on, dark) {
    const p = design.palette, own = design.colors, ui = dark ? UI.dark : UI.light, rest = FLYER_COLORS.map(key => own[key]);
    const first = (list, behind, ratio, last) => list.find(color => worst(color, behind) >= ratio) || last;
    const text = first([p.text, own.light, own.dark], on, 4.5, inkOn(...on));
    const go = first([p.accent, p.second || text], on, 1.8, text), action = first([p.accent, p.second || p.accent, ...rest], [ui.surface, ui.field], 3, ui.ink);
    const on2 = (fill, list) => first(list, [fill], 4.5, inkOn(fill));
    const tones = [p.accent, p.second || text, ...rest, text].filter((color, i, all) => all.indexOf(color) === i && on.every(bg => rgb(color).reduce((sum, v, n) => sum + Math.abs(v - rgb(bg)[n]), 0) > 70)).slice(0, 4);
    return {
      on, dark, bg: p.bg, bg2: design.background === 'solid' ? p.bg : p.bg2, text, soft: text, accent: first([p.accent, p.second || text], on, 3, text),
      go, onGo: on2(go, go === text ? [p.accent, p.bg] : [own.dark, own.light]), tones: tones.length ? tones : [text],
      ui: { ...ui, accent: action, onAccent: on2(action, [own.dark, own.light]), error: readable('#ff453a', [ui.surface, ui.field], 4.6) }
    };
  }
  // The colors a scene is drawn in: the page's own background first, and the strong ones after it.
  function sceneColors(design, c, scene) {
    const all = [c.bg, ...c.tones].filter((color, i, list) => list.indexOf(color) === i), strong = all.slice(1).filter(color => color !== c.text);
    const [one = c.text, two = c.text] = strong;
    if (design.hero === 'binary') return [c.bg, c.text, c.text, c.text]; // two values, and nothing else
    // These use each color for a certain thing, and the lightest of them for what glows.
    if (['contour', 'thermal', 'cells', 'laser', 'ripple', 'spray', 'horizon', 'leak', 'streaks', 'melt', 'foil', 'torn', 'disco', 'orb', 'tiedye', 'slime', 'forest', 'signs', 'silk', 'rims', 'chrome', 'asphalt', 'wash', 'flare', 'halo', 'lens', 'blots', 'threads', 'ribs', 'dusk'].includes(scene)) return [c.bg, one, two === one ? c.text : two, c.text];
    return scene === 'optical' ? [c.bg, one] : scene === 'aurora' || scene === 'haze' ? [c.bg, two, one, c.bg] : scene === 'sunset' ? [c.bg, one, two, strong[2] || one] : all.length > 2 ? all : [c.bg, one, c.text];
  }
  const BACKGROUND_CSS = {
    solid: c => c.bg, down: c => `linear-gradient(180deg,${c.bg},${c.bg2})`, diagonal: c => `linear-gradient(150deg,${c.bg},${c.bg2})`,
    center: c => `radial-gradient(120vmax 90vmax at 50% 0,${c.bg2},${c.bg})`
  };
  const backgroundCss = design => BACKGROUND_CSS[design.background](colorsFor(design));

  // ---------- Words ----------
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  function longDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    const date = new Date(`${iso}T12:00:00Z`);
    const day = DAYS[date.getUTCDay()];
    return `${day === 'שבת' ? 'שבת' : `יום ${day}`}, ${date.getUTCDate()} ב${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  }
  const LATIN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const LATIN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const ltr = text => `\u2066${text}\u2069`; // keeps digits and English in their order inside a Hebrew page
  // An event's date or dates, in one of DATE_FORMATS. "4 עד 5 בספטמבר 2026" when it goes on past one day.
  function eventDates(e, format = 'long') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) return '';
    const two = n => String(n).padStart(2, '0');
    const read = iso => { const d = new Date(`${iso}T12:00:00Z`); return { d: d.getUTCDate(), m: d.getUTCMonth(), y: d.getUTCFullYear(), day: d.getUTCDay() }; };
    const a = read(e.date), b = e.endDate > e.date ? read(e.endDate) : null;
    const sameYear = b && a.y === b.y, sameMonth = sameYear && a.m === b.m;
    const dotted = (x, y, pad = n => n) => [pad(x.d), pad(x.m + 1), ...(y ? [y] : [])].join('.');
    if (format === 'short' || format === 'day') {
      const year = x => (format === 'short' ? x.y : '');
      const dates = ltr(!b ? dotted(a, year(a)) : `${sameMonth ? a.d : dotted(a, sameYear ? '' : year(a))}-${dotted(b, year(b))}`);
      return format === 'short' ? dates : `${DAYS[a.day]}${b ? ` עד ${DAYS[b.day]}` : ''} ${dates}`;
    }
    if (format === 'english') return ltr(!b ? `${LATIN_DAYS[a.day]}, ${LATIN_MONTHS[a.m]} ${a.d}, ${a.y}` : `${LATIN_MONTHS[a.m]} ${a.d}${sameYear ? '' : `, ${a.y}`}-${sameMonth ? '' : `${LATIN_MONTHS[b.m]} `}${b.d}, ${b.y}`);
    if (format === 'englishShort') {
      const day = x => LATIN_DAYS[x.day].slice(0, 3).toUpperCase(), year = x => two(x.y % 100);
      return ltr(!b ? `${day(a)} ${dotted(a, year(a), two)}` : `${day(a)}-${day(b)} ${sameMonth ? two(a.d) : dotted(a, sameYear ? '' : year(a), two)}-${dotted(b, year(b), two)}`);
    }
    const year = format === 'noYear' ? '' : ` ${(b || a).y}`;
    if (!b) return longDate(e.date).replace(/ \d{4}$/, year);
    return `${a.d}${sameMonth ? '' : ` ב${MONTHS[a.m]}`}${sameYear || !year ? '' : ` ${a.y}`} עד ${b.d} ב${MONTHS[b.m]}${year}`;
  }
  const price = cents => (cents ? `${(cents / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 })} ₪` : 'חינם');
  const hours = e => (e.time ? (e.endTime ? `${e.time} עד ${e.endTime}` : e.time) : '');
  const webLink = url => (/^https?:\/\//i.test(url || '') ? url : null);
  // What was typed as an address: 'instagram.com/x' is enough, and anything but a website is dropped.
  const typedLink = value => webLink(value) || (/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(value) ? `https://${value}` : null);
  const linkName = url => {
    const host = url.replace(/^https?:\/\/(www\.|m\.)?/i, '').split(/[/?#]/)[0].toLowerCase();
    const known = { 'instagram.com': 'אינסטגרם', 'open.spotify.com': 'ספוטיפיי', 'soundcloud.com': 'סאונדקלאוד', 'youtube.com': 'יוטיוב', 'youtu.be': 'יוטיוב', 'tiktok.com': 'טיקטוק', 'facebook.com': 'פייסבוק' };
    return known[host] || host;
  };

  // ---------- Lettering ----------
  const isHebrew = text => /[\u0590-\u05FF]/.test(text);
  const family = font => [font.latin, font.title].filter(Boolean).map(name => `'${name}'`).join(',');
  // How a piece of lettering looks, as a style attribute's value: its own choices over the design's.
  // Letters that stand out: their side is a stack of sharp copies, each a step further, with no blur.
  const deepen = (depth, side) => (depth ? `text-shadow:${Array.from({ length: depth }, (_, i) => `${((i + 1) * 0.012).toFixed(3)}em ${((i + 1) * 0.012).toFixed(3)}em 0 ${side}`).join(',')}` : 'text-shadow:none');
  // A line around the letters, drawn behind them so that they keep their shape.
  const around = (width, color) => (width ? `-webkit-text-stroke:${(width * 0.02).toFixed(2)}em ${color};paint-order:stroke fill` : '-webkit-text-stroke:0');
  const plainLook = s => [s.italic && 'font-style:italic;font-synthesis:style weight', s.underline && 'text-decoration:underline;text-decoration-thickness:0.07em;text-underline-offset:0.14em', s.spacing && `letter-spacing:${(s.spacing / 100).toFixed(2)}em`].filter(Boolean);
  const sideOf = color => (luminance(color) > 0.05 ? mix(color, '#000000', 0.55) : mix(color, '#ffffff', 0.45));
  // The color a piece of lettering has before any choice of its own.
  function startColor(design, target, kind = STYLES[target]) {
    const c = sectionColors(design, design.sections.find(s => s.key === target.split('.')[0])), behind = design.blocks[target]?.bg;
    if (target.startsWith('footer.')) return footerOf(design, c).color;
    if (target === 'ticket.text') return stripColors(design, 'ticket', c).quiet;
    if (behind) return contrast(c.text, behind) >= 4.6 ? c.text : inkOn(behind);
    return target === 'brand' ? headerOf(design, c).color : target === 'rules.text' ? c.soft : kind === 'names' ? c.accent : c.text;
  }
  // The colors inside a section: the page's own, or when it has a background of its own, the ones of them that can be read on it.
  function sectionColors(design, s, c = colorsFor(design)) {
    if (!s?.bg) return { ...c, tones: s?.tile ? [s.tile] : c.tones };
    const own = design.colors, text = inkFor(own, s.bg), p = design.palette, under = stops(s.bg);
    const far = color => under.every(bg => rgb(color).reduce((sum, v, i) => sum + Math.abs(v - rgb(bg)[i]), 0) > 70);
    const strong = [p.accent, p.second, ...c.tones, c.bg].filter((color, i, all) => color && all.indexOf(color) === i);
    const tones = strong.filter(far).slice(0, 4);
    return { ...c, on: under, bg: under[0], text, soft: text, accent: strong.find(color => worst(color, under) >= 3) || text, tones: s.tile ? [s.tile] : tones.length ? tones : [text] };
  }
  const cardColor = (design, s, i, own, c) => { const { tones } = sectionColors(design, s, c); return own || tones[i % tones.length]; };
  // Writing on a fill: on both of its colors at once.
  function inkFor(colors, fill) {
    const under = stops(fill);
    if (under.length < 2) return inkOf(colors, fill);
    const best = list => list.sort((a, b) => worst(b, under) - worst(a, under))[0], own = colors ? best([colors.light, colors.dark]) : null;
    return own && worst(own, under) >= 4.5 ? own : best(['#ffffff', '#000000']);
  }
  const TURN = { down: 180, diagonal: 150, side: 90 };
  const paintOf = (fill, turn = 'diagonal') => { const [a, b] = stops(fill); return b ? `linear-gradient(${TURN[turn]}deg,${a},${b})` : a; };
  function headerOf(design, c = colorsFor(design)) {
    const { bg, color } = design.header;
    return { on: bg ? [bg] : c.on, color: color || (bg && contrast(c.text, bg) < 5 ? inkOf(design.colors, bg) : c.text) };
  }
  // The end of the page is the header's color, and its writing follows from it.
  function footerOf(design, c = colorsFor(design)) {
    const { bg, turn, color } = design.footer, head = headerOf(design, c);
    // Where the header has no color of its own it's the page's background, which on a page with a gradient is seen through it.
    const fill = bg || design.header.bg || (design.background === 'center' ? c.bg2 : c.bg), on = stops(fill);
    return { on, fill, paint: paintOf(fill, turn), color: color || (!bg && worst(head.color, on) >= 4.5 ? head.color : inkFor(design.colors, fill)) };
  }
  const scaleOf = (font, text) => (font ? (isHebrew(text) && font.hebrewScale) || font.scale || 1 : 1);
  // One part of a text, on top of the look of the rest of it.
  function partLook(design, target, part, text, kind = STYLES[target]) {
    const whole = design.styles[target] || {}, css = [];
    const usual = whole.font || (kind === 'title' ? design.font : kind === 'names' ? design.namesFont : '');
    const font = FONTS[part.font || usual];
    if (part.font) css.push(`font-family:${family(font)},system-ui,sans-serif`);
    if (part.font || part.bold !== undefined) {
      const bold = part.bold ?? whole.bold ?? (startsBold(target) || kind === 'names');
      css.push(`font-weight:${font ? font.weights[bold ? font.weights.length - 1 : 0] : bold ? 700 : 400}`);
      if (part.bold && font?.weights.length === 1) css.push('font-weight:800', 'font-synthesis:weight');
    }
    const size = (part.size || 1) * (part.font ? scaleOf(font, text) / scaleOf(FONTS[usual], text) : 1);
    if (Math.abs(size - 1) > 0.005) css.push(`font-size:${size.toFixed(3)}em`);
    if (part.color) css.push(`color:${part.color}`);
    css.push(...plainLook(part));
    const depth = part.depth ?? whole.depth;
    if (part.stroke !== undefined || (whole.stroke && part.strokeColor)) css.push(around(part.stroke ?? whole.stroke, part.strokeColor || whole.strokeColor || inkOn(part.color || whole.color || startColor(design, target, kind))));
    if (part.depth !== undefined || (depth && (part.color || part.shade))) css.push(deepen(depth, part.shade || whole.shade || sideOf(part.color || whole.color || startColor(design, target, kind))));
    return css.join(';');
  }
  // A text with its parts. `whole` is the text the parts were chosen in, when this is only a piece of it, starting at `at`.
  function lettering(design, target, key, text, { whole = text, at = 0, kind = STYLES[target], wrap = esc } = {}) {
    let out = '', done = 0;
    for (const m of partsIn(design.marks[key], whole)) {
      const from = Math.max(done, m.from - at), to = Math.min(text.length, m.to - at);
      if (to <= from) continue;
      out += `${wrap(text.slice(done, from))}<span style="${esc(partLook(design, target, m, text, kind))}">${wrap(text.slice(from, to))}</span>`;
      done = to;
    }
    return out + wrap(text.slice(done));
  }
  // The direction that a text belongs to: its section's, or the opening's.
  const skinOf = (design, target) => (target.includes('.') ? design.sections?.find(s => target.startsWith(`${s.key}.`))?.skin : design.hero);
  function look(design, target, text = '', kind = STYLES[target]) {
    const own = design.styles[target] || {};
    const bold = own.bold ?? (['halo', 'numerals', 'ribs'].includes(skinOf(design, target)) ? false : target === 'about.text' && ['duet', 'portrait', 'agency', 'blots', 'threads', 'triple'].includes(skinOf(design, target)) ? true : startsBold(target) || kind === 'names');
    const key = own.font || (kind === 'title' ? design.font : kind === 'names' ? design.namesFont : '');
    const css = [];
    let k = own.size || 1;
    if (key) {
      const f = FONTS[key];
      css.push(`font-family:${family(f)},system-ui,sans-serif`, `font-weight:${f.weights[bold ? f.weights.length - 1 : 0]}`);
      // A font with one weight starts as it is; bold chosen by hand is drawn by the browser.
      if (own.bold && f.weights.length === 1) css.push('font-weight:800', 'font-synthesis:weight');
      k *= (isHebrew(text) && f.hebrewScale) || f.scale || 1;
    } else css.push(`font-weight:${bold ? 700 : 400}`);
    if (own.color || (design.blocks[target]?.bg && kind !== 'names')) css.push(`color:${own.color || startColor(design, target, kind)}`);
    if (own.stroke) css.push(around(own.stroke, own.strokeColor || inkOn(own.color || startColor(design, target, kind))));
    if (own.depth) css.push(deepen(own.depth, own.shade || sideOf(own.color || startColor(design, target, kind))));
    css.push(...plainLook(own));
    if (own.line) css.push(`line-height:${own.line}`);
    if (own.size) css.push(`--own:${own.size}`);
    if (k !== 1) css.push(`--k:${Math.round(k * 1000) / 1000}`);
    return css.join(';');
  }
  // A text's lines, as they were typed. An item of a list is held together, so that its second line starts under its first.
  // All the letters stay in their order with nothing added between them: the editor finds a place in the text by counting.
  function written(design, target, key, text) {
    let at = 0;
    return text.split('\n').map(line => {
      const start = at, mark = LISTED.exec(line)?.[0], piece = (from, to) => lettering(design, target, key, line.slice(from, to), { whole: text, at: start + from });
      at += line.length + 1;
      return mark ? `<span class="item"><span class="item-mark">${piece(0, mark.length)}</span>${piece(mark.length)}</span>` : piece(0);
    }).join('\n');
  }
  const blockLook = (design, target) => {
    const b = design.blocks[target] || {};
    return [b.align && `text-align:${b.align}`, b.align && `--item:${b.align === 'center' ? 0 : 1}`, b.align === 'justify' && '--item-lean:start', b.line && `--line:${b.line}`, b.bg && `background:${b.bg}`].filter(Boolean).map(css => `;${css}`).join('');
  };
  // Rows of small things drawn with one thick line, each turned a little. Always the same ones for the same size.
  const SCRIBBLES = ['M5 20c4-15 9-15 13 0s9 15 13 0', 'M20 6v28M8 13l24 14M32 13 8 27', 'M20 19a3 3 0 1 1 4 4c-6 5-13 0-12-8 2-9 15-11 20-3 6 10-3 22-14 20', 'M5 31 13 9l7 15 7-15 8 22', 'M15 30a4 4 0 1 1-2-5V9l17-4v18a4 4 0 1 1-2-5', 'M5 20h27M24 10l10 10-10 10', 'M20 7c-17-2-17 26 0 26S37 5 20 7M14 16v3M26 16v3M13 24c4 6 10 6 14 0', 'M6 11c9-10 18 8 28-2M6 21c9-10 18 8 28-2M6 31c9-10 18 8 28-2', 'M23 4 10 22h10l-4 14 14-20H19z', 'M5 34C5 9 35 9 35 34M13 34c0-14 14-14 14 0', 'M20 35V17c-2-10-13-10-13-3 0 6 9 7 13 3 4 4 13 3 13-3 0-7-11-7-13 3', 'M10 10l20 20M30 10 10 30', 'M7 8h10v9h10v9h8', 'M20 5l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1z', 'M8 30C2 8 20 2 22 16S34 26 34 9', 'M12 8v24M20 4v32M28 11v18'];
  function doodles(cols, rows) {
    let seed = 7 + cols * rows; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = [];
    for (let y = 0; y < rows; y++) for (let x = 0, last = -1; x < cols; x++) {
      let i = Math.floor(next() * SCRIBBLES.length); if (i === last) i = (i + 1) % SCRIBBLES.length; last = i;
      out.push(`<path transform="translate(${(x * 44 + next() * 6).toFixed(1)} ${(y * 44 + next() * 8 + (x % 2) * 9).toFixed(1)}) rotate(${Math.round(next() * 90 - 45)} 20 20) scale(${(0.82 + next() * 0.3).toFixed(2)})" d="${SCRIBBLES[i]}"/>`);
    }
    return `<svg class="doodles" viewBox="0 0 ${cols * 44} ${rows * 44 + 10}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${out.join('')}</svg>`;
  }
  // The place a text has across the page. On a phone it's never squeezed into a narrow strip.
  function blockPlace(design, target) {
    const b = design.blocks[target] || {}, css = [];
    if (b.wide) css.push(wideLook(b.wide));
    if (b.align && b.align !== 'justify') css.push(`margin-inline:${{ right: '0 auto', center: 'auto', left: 'auto 0' }[b.align]}`);
    return css.length ? ` style="${css.join(';')}"` : '';
  }
  // The colors a strip ends up with. Whatever wasn't chosen follows from what was, so it can always be read.
  function stripColors(design, key, c = colorsFor(design)) {
    const s = design.strips[key] || {}, own = s.bg || s.clear;
    const on = s.clear ? c.on : [s.bg || c.ui.surface];
    const ink = s.color || (s.clear ? c.text : s.bg ? inkOn(s.bg) : c.ui.ink);
    return {
      on, bg: s.clear ? 'transparent' : on[0], ink, quiet: own || s.color ? readable(mix(ink, on[0], 0.28), on, 4.5) : c.ui.quiet,
      line: s.plain ? 'transparent' : s.line || (own ? mix(on[0], ink, 0.25) : c.ui.line),
      // A button that would sink into the strip takes the color of its text.
      accent: worst(c.ui.accent, on) >= 1.6 ? c.ui.accent : ink, onAccent: worst(c.ui.accent, on) >= 1.6 ? c.ui.onAccent : inkOn(ink)
    };
  }
  function stripLook(design, key) {
    const s = design.strips[key];
    if (!s) return '';
    const v = stripColors(design, key), font = FONTS[s.font];
    const css = [`--ui-surface:${v.bg}`, `--ui-ink:${v.ink}`, `--ui-quiet:${v.quiet}`, `--ui-line:${v.line}`, `--ui-accent:${v.accent}`, `--ui-on-accent:${v.onAccent}`];
    if (s.price) css.push(`--price:${s.price}`);
    if (s.shape) css.push(`--radius:${{ sharp: '0px', soft: '16px', round: '28px' }[s.shape]}`);
    if (font) css.push(`font-family:${family(font)},system-ui,sans-serif`);
    if (s.bold !== undefined) css.push(`--weight:${s.bold ? 800 : 400}`, ...(s.bold && font?.weights.length === 1 ? ['font-synthesis:weight'] : []));
    if (s.size) css.push(`--s:${s.size}`);
    return css.join(';');
  }
  // A button's own look over the usual one, as a style attribute. --b scales it whole.
  function buttonLook(design, key) {
    const b = design.buttons[key];
    if (!b) return '';
    const css = [], font = FONTS[b.font], outline = b.fill === 'outline', bg = b.bg && stops(b.bg)[0];
    if (outline) {
      css.push('background:transparent', `border:2px solid ${bg || b.color || 'currentColor'}`, `color:${b.color || bg || 'inherit'}`);
    } else {
      if (b.bg) css.push(`background:${paintOf(b.bg)}`, 'border-color:transparent');
      if (b.color || b.bg) css.push(`color:${b.color || inkFor(null, b.bg)}`);
    }
    if (b.shape) css.push(`border-radius:${{ sharp: '3px', soft: '12px', round: '999px' }[b.shape]}`);
    if (font) css.push(`font-family:${family(font)},system-ui,sans-serif`);
    if (font || b.bold !== undefined) css.push(`font-weight:${font ? font.weights[(b.bold ?? true) ? font.weights.length - 1 : 0] : b.bold ? 800 : 400}`);
    if (b.bold && font?.weights.length === 1) css.push('font-weight:800', 'font-synthesis:weight');
    if (b.size) css.push(`--b:${b.size}`);
    if (b.wide) css.push(`width:${b.wide}px !important`, 'min-width:0 !important', 'max-width:100%', 'padding-inline:12px !important');
    return css.join(';');
  }
  // How wide something is, in percents of its place. On a phone nothing is squeezed into a narrow strip.
  const wideLook = wide => `width:100%;max-width:max(${wide}%,min(100%,340px)) !important;box-sizing:border-box`;
  // What the ticket (js/event-ticket.js) takes from the page: its background, its strongest color as the ticket, and the lettering of its name.
  function ticketLook(design, title) {
    const c = colorsFor(design), font = FONTS[design.font], words = flat(title).split(/\s+/).filter(Boolean);
    const room = 290, longest = Math.max(1, ...words.map(word => widthOf(font, word))), all = Math.max(1, widthOf(font, words.join(' ')));
    return { bg: c.bg, text: c.text, card: c.go, ink: c.onGo, font: family(font).replace(/'/g, ''), weight: font.weights.at(-1), href: fontHref(design),
      size: Math.round(Math.max(20, Math.min(64, room / longest, (room * 2.6) / all))) };
  }
  function fontHref(design) {
    const wanted = new Map(); // font name -> weights
    const want = (name, weights) => wanted.set(name, [...new Set([...(wanted.get(name) || []), ...weights])]);
    for (const key of new Set([design.font, design.namesFont, ...[...Object.values(design.styles), ...Object.values(design.marks).flat(), ...Object.values(design.buttons), ...Object.values(design.strips)].map(s => s.font).filter(Boolean)])) {
      const font = FONTS[key];
      if (font.latin) want(font.latin, font.latinWeights || [400]);
      want(font.title, font.weights);
    }
    want(FONTS[design.font].body, [400, 700]);
    if ([design.hero, design.art, ...design.sections.map(s => s.skin)].some(a => ['binary', 'index', 'ribs', 'triple'].includes(a))) want('Cousine', [400, 700]);
    const query = [...wanted].map(([name, weights]) => `family=${name.replace(/ /g, '+')}${weights.length === 1 && weights[0] === 400 ? '' : `:wght@${weights.sort((x, y) => x - y).join(';')}`}`);
    return `https://fonts.googleapis.com/css2?${query.join('&')}&display=swap`;
  }

  // ---------- Sections ----------
  // state: 'open' | 'soon' | 'ended' | 'soldout', worked out by the server for each round.
  const ROUND_STATE = { soon: r => (r.salesStart ? `נפתח ב${longDate(r.salesStart)}` : 'ייפתח בקרוב'), ended: () => 'המכירה הסתיימה', soldout: () => 'אזל' };
  // The price beside a ticket is all that the buyer pays. In small print, what it's made of: the ticket and the fee for ordering online.
  const total = round => round.priceCents + (round.feeCents || 0);
  const costWords = design => Object.fromEntries(Object.entries(COST).map(([key, usual]) => [key, design.cost[key] || usual]));
  const costLine = (round, words) => (round.priceCents && round.feeCents ? `${price(round.priceCents)} ${words.ticket} + ${price(round.feeCents)} ${words.fee}` : '');
  const leftLine = (round, mode) => (!Number.isInteger(round.left) || round.left < 1 || mode === 'off' || (mode === 'low' && round.left > FEW) ? '' : round.left === 1 ? 'נשאר כרטיס אחרון' : `נשארו ${round.left} כרטיסים`);
  function ticketRow(round, { prices, words, date, until, left, small, order }) {
    const open = round.state === 'open';
    const notes = [date, open && until && round.salesEnd ? `במכירה עד ${longDate(round.salesEnd)}` : '', open ? leftLine(round, left) : ''].filter(Boolean);
    const cost = prices && words ? costLine(round, words) : '';
    return `<li class="ticket${open ? '' : ' is-closed'}"${order.mark}>
      <div class="ticket-info"><h3>${esc(round.name)}</h3>${cost ? `<p class="ticket-cost"${small(cost)}>${esc(cost)}</p>` : ''}${notes.map(note => `<p class="ticket-note"${small(note)}>${esc(note)}</p>`).join('')}</div>
      <div class="ticket-buy">${prices ? `<span class="ticket-price">${price(total(round))}</span>` : ''}
      ${open
        ? `<button type="button" class="buy" data-round="${esc(round.id)}" aria-label="${esc(order.text)}: ${esc(round.name)}"${order.attrs}>${esc(order.text)}</button>`
        : `<span class="ticket-state">${esc(ROUND_STATE[round.state](round))}</span>`}</div>
    </li>`;
  }
  // Pieces of a text between separators, each with the place it starts at.
  function pieces(text, separator) {
    const out = [];
    let start = 0;
    const add = end => { const raw = text.slice(start, end), piece = raw.trim(); if (piece) out.push({ text: piece, at: start + raw.indexOf(piece) }); };
    for (const m of text.matchAll(separator)) { add(m.index); start = m.index + m[0].length; }
    add(text.length);
    return out;
  }
  // The name of an event over a few lines, each as wide as the page: the producer's own lines, or words put together evenly.
  function nameLines(name) {
    const lines = pieces(name, /\n/g);
    if (lines.length > 1) return lines;
    const words = pieces(name, /\s+/g), all = name.trim().length;
    const most = Math.max(...words.map(w => w.text.length), Math.ceil(all / (all > 34 ? 4 : all > 18 ? 3 : all > 8 ? 2 : 1)) + 1);
    const out = [];
    for (const w of words) {
      const last = out.at(-1), end = w.at + w.text.length;
      if (last && end - last.at <= most) last.text = name.slice(last.at, end); else out.push({ ...w });
    }
    return out;
  }
  // How wide a text is in units of its letters' size, before the browser measures it (js/event-motion.js).
  const widthOf = (font, text) => Math.max(1.2, text.length * font.wide[isHebrew(text) ? 1 : 0]).toFixed(2);
  // The same thing over and over on a strip that runs without end: two halves alike, each longer than a screen.
  function running(first, copy, letters, { back = false } = {}) {
    const times = Math.max(2, Math.ceil(70 / Math.max(4, letters)));
    const half = lead => Array.from({ length: times }, (_, i) => (lead && !i ? first : copy)).join('');
    return `<div class="run${back ? ' is-back' : ''}" style="--letters:${times * letters}"><div class="run-half">${half(true)}</div><div class="run-half" aria-hidden="true">${half(false)}</div></div>`;
  }
  const wordsOf = text => pieces(text, /[,\n]+/g).map(w => ({ ...w, text: w.text.replace(/\.$/, '') })).filter(w => w.text);
  // What to write where nothing is written yet. Only the editor shows these.
  const EMPTY = {
    lineup: 'עוד אין אמנים. לחצו כאן כדי להוסיף.', rooms: 'עוד אין חדרים. לחצו כאן כדי להוסיף.', stands: 'עוד אין דוכנים. לחצו כאן כדי להוסיף.', about: 'כתבו כאן פסקה או שתיים על האירוע.', extra: 'כתבו כאן על דוכנים, אוכל, חניה או כל דבר אחר.',
    location: 'עוד אין כתובת. מוסיפים אותה בעמוד האירוע באפליקציה.', rules: 'כתבו כאן את התקנון.', added: 'כתבו כאן, או הוסיפו תמונה או קישור בלוח שבצד.'
  };

  // data: { slug, published, producerName, logoUrl, flyerUrl, design, event: { title, tagline, description,
  // date, time, endTime, location, minAge, contactPhone, extraTitle, extraText, rules, over }, rounds, artists,
  // images: { opening: address, text1: address } for the opening and added sections }
  // edit: marks for the editor, so that a click finds what it landed on. Buyers never get them.
  // Beside a flyer that's shown whole there's no room for an art direction, so the page is an ordinary one.
  function drawnDesign(data) {
    const design = cleanDesign(data.design);
    return data.flyerUrl && !design.hidden.includes('flyer') ? { ...design, art: null, hero: Object.hasOwn(ART, design.hero) ? 'flood' : design.hero } : design;
  }
  function bodyHtml(data, { edit = false } = {}) {
    const design = drawnDesign(data), e = data.event;
    const shows = key => !design.hidden.includes(key);
    const mark = (name, value) => (edit ? ` data-${name}="${value}"` : '');
    // Lettering in its chosen look; field says which text it is, for writing straight on the page.
    // The place of one thing, for css/event-looks.css ([style*="--pull"]).
    const spotLook = key => {
      const s = design.spots[key];
      if (!s) return '';
      const at = { right: ['flex-start', '0 auto'], center: ['center', 'auto'], left: ['flex-end', 'auto 0'] }[s.align];
      return [at && `--pull:${s.align};--push:${at[0]};--beside:${at[1]}`, s.wide && wideLook(s.wide), s.up && `margin-top:${s.up}px`, s.down && `margin-bottom:${s.down}px`].filter(Boolean).map(css => `;${css}`).join('');
    };
    const spotAttr = key => (design.spots[key] ? ` style="${spotLook(key).slice(1)}"` : '');
    const letters = (target, text, field = '', more = '') => ` style="${esc(look(design, target, text) + more + (SPOTS.includes(target) ? spotLook(target) : ''))}"${mark('style', target)}${field ? mark('text', field) : ''}`;
    // `key` names the text for the parts of it that look different; at is where this piece of it starts.
    const parted = (key, at = 0) => (edit ? ` data-mark="${esc(key)}" data-at="${at}"` : '');
    const prose = (target, text, field, tag = 'div') => `<${tag} class="written${design.blocks[target]?.bg ? ' is-boxed' : ''}" dir="auto"${letters(target, text, field, blockLook(design, target))}${parted(field)}>${written(design, target, field, text)}</${tag}>`;
    const bigWords = (target, key, text) => `<ul class="words">${wordsOf(text).map(w => `<li style="${esc(look(design, target, w.text, 'names'))}"${mark('style', target)}${parted(key, w.at)}><bdi>${lettering(design, target, key, w.text, { whole: text, at: w.at, kind: 'names' })}</bdi></li>`).join('')}</ul>`;
    const c = colorsFor(design);
    // With `blend`, a tile goes from its color to the next one, when the same writing can be read on both.
    const tone = (i, s, own) => { const { tones } = sectionColors(design, s, c), fill = own || tones[i % tones.length], css = fillLook(fill, s?.turn); if (!design.blend || own || stops(fill).length > 1) return css; const next = tones[(i + 1) % tones.length], ink = inkOf(design.colors, fill); return `${css};--fill-to:${contrast(ink, next) >= 4.5 ? next : fill}`; };
    // --fill is a plain color, for whatever is drawn in it, and --paint what the surface itself is covered with.
    const fillLook = (fill, turn) => `--fill:${stops(fill)[0]};--ink:${inkFor(design.colors, fill)}${stops(fill).length > 1 ? `;--paint:${paintOf(fill, turn)}` : ''}`;
    // What a section with colors of its own passes on to everything in it.
    const sectionLook = s => {
      const own = sectionColors(design, s, c), css = [];
      if (s.bg) css.push(`--bg:${own.bg}`, `--text:${own.text}`, `--soft:${own.soft}`, `--accent:${own.accent}`, `--on-text:${inkOf(design.colors, own.text)}`, `--g1:${own.accent}`, `--on-g1:${inkOf(design.colors, own.accent)}`, `--g2:${own.text}`, `color:${own.text}`, `--under:${paintOf(s.bg, s.turn)}`);
      if (s.bg || s.tile) css.push(fillLook(own.tones[0], s.turn));
      return css;
    };
    // The same lettering on a copy that only fills a strip: the editor must find the one that can be written in.
    const copied = (target, text) => ` style="${esc(look(design, target, text))}"`;
    const wides = (target, text, kind = STYLES[target]) => `;--w:${Math.max(...text.split('\n').map(line => widthOf(FONTS[design.styles[target]?.font || (kind === 'title' ? design.font : design.namesFont)], line)))}`;
    // A piece of an item, which can be written straight on the page.
    const field = (key, i, name, value, tag = 'p') => (value || edit ? `<${tag} class="item-${name}"${mark('text', `item:${key}.${i}.${name}`)}${edit ? ` data-hint="${name === 'note' ? 'שורה קטנה' : 'משפט'}"` : ''}>${esc(value)}</${tag}>` : '');
    const itemName = (key, i, name, more = '') => `<h3 class="name${more ? ' fit' : ''}"${letters(`${key}.text`, name, `item:${key}.${i}.name`, more)}${edit ? ' data-hint="שם"' : ''}>${esc(name)}</h3>`;
    const areWords = text => { const words = wordsOf(text); return words.length > 1 && words.every(w => w.text.length <= 28); };
    const buttonText = key => design.buttons[key]?.text || BUTTONS[key];
    const buttonAttrs = key => { const css = buttonLook(design, key); return `${css ? ` style="${esc(css)}"` : ''}${mark('button', key)}`; };

    const open = data.rounds.filter(r => r.state === 'open');
    const cheapest = open.length ? Math.min(...open.map(total)) : null;
    const canBuy = !e.over && open.length > 0 && design.sections.some(s => s.key === 'tickets' && s.on);

    // ----- The line-up in its large designs
    function bigLineup(s) {
      const own = (a, more = '') => `<h3 class="name${shows('names') ? '' : ' unseen'}${more ? ' fit' : ''}"${letters('lineup.text', a.name, '', more)}${parted(`name:${a.name}`)}><bdi>${lettering(design, 'lineup.text', `name:${a.name}`, a.name, { wrap: t => esc(t).replace(/\//g, '/<wbr>') })}</bdi></h3>`;
      const note = a => (a.note && shows('notes') ? `<p class="artist-note"><bdi>${esc(a.note)}</bdi></p>` : '');
      const time = a => (a.startTime && shows('times') ? `<span class="artist-time">${esc(a.startTime)}</span>` : '');
      const links = a => { const urls = (shows('links') && a.links || []).map(webLink).filter(Boolean); return urls.length ? `<p class="artist-links">${urls.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(linkName(url))}</a>`).join('')}</p>` : ''; };
      const photo = a => (shows('photos') && a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : '');
      if (s.layout === 'strips') {
        const size = data.artists.length > 5 ? Math.ceil(data.artists.length / Math.min(5, Math.ceil(data.artists.length / 3))) : 1, rows = [];
        for (let i = 0; i < data.artists.length; i += size) rows.push(data.artists.slice(i, i + size));
        return `<ul class="lineup strips">${rows.map((row, r) => {
          const small = a => `${time(a)}${note(a)}`;
          const first = row.map((a, i) => `<div class="strip-item"${mark('artist', r * size + i)}>${photo(a)}${own(a)}${small(a)}</div>`).join('');
          const copy = row.map(a => `<div class="strip-item" aria-hidden="true">${photo(a)}<span class="name"${copied('lineup.text', a.name)}><bdi>${lettering(design, 'lineup.text', `name:${a.name}`, a.name)}</bdi></span>${small(a)}</div>`).join('');
          return `<li class="strip" style="${tone(r, s)}">${running(first, copy, row.reduce((n, a) => n + a.name.length + 6, 0), { back: r % 2 === 1 })}</li>`;
        }).join('')}</ul>`;
      }
      return `<ul class="lineup" style="--columns:${s.columns}${spotLook('lineup.cards')}">${data.artists.map((a, i) => (s.layout === 'cards'
        ? `<li class="tile"${mark('artist', i)} style="${tone(i, s, Object.hasOwn(s.cards, a.name) ? s.cards[a.name] : null)}">${photo(a) || (shows('photos') ? `<span class="no-face" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>` : '')}<div class="card-text">${own(a)}${note(a)}${time(a)}${links(a)}</div></li>`
        // A picture in two colors: its shadows in black, and its light in one of the page's colors.
        : s.layout === 'duo' ? `<li${mark('artist', i)} style="${tone(i, s, Object.hasOwn(s.cards, a.name) ? s.cards[a.name] : null)}">${own(a)}${shows('photos') ? `<div class="duo-photo">${photo(a) || `<span class="no-face" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>`}</div>` : ''}${note(a)}${time(a)}${links(a)}</li>`
        : s.layout === 'scatter' ? `<li${mark('artist', i)} style="${tone(i, s, Object.hasOwn(s.cards, a.name) ? s.cards[a.name] : null)}"><div class="square">${photo(a) || `<span class="no-face" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>`}</div>${own(a)}${note(a)}${time(a)}${links(a)}</li>`
        : s.layout === 'tracks' ? `<li${mark('artist', i)} style="${tone(i, s, Object.hasOwn(s.cards, a.name) ? s.cards[a.name] : null)}"><span class="play" aria-hidden="true"></span><div class="track">${own(a)}${note(a)}${links(a)}</div>${soundOf(a.name)}${time(a)}</li>`
        : ['pills', 'dense', 'cloud', 'credits'].includes(s.layout) ? `<li${mark('artist', i)}${s.layout === 'cloud' ? ` style="${tone(i, s, Object.hasOwn(s.cards, a.name) ? s.cards[a.name] : null)}"` : ''}>${own(a)}${note(a)}${time(a)}${links(a)}</li>`
        : s.layout === 'table' ? `<li${mark('artist', i)}>${time(a)}${own(a)}${note(a)}${links(a)}${photo(a)}</li>`
        : `<li${mark('artist', i)}>${own(a, wides('lineup.text', a.name))}<div class="giant-small">${time(a)}${note(a)}${links(a)}</div></li>`)).join('')}</ul>`;
    }
    // A drawing of a sound that's made from the letters of the name, so that each has its own and it's always the same one.
    function soundOf(name) {
      let seed = [...name].reduce((sum, ch) => (sum * 31 + ch.codePointAt(0)) % 2147483647, 7);
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      return `<svg class="sound" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true"><path d="${Array.from({ length: 48 }, (_, i) => { const h = 2 + 17 * next() * (0.35 + 0.65 * Math.abs(Math.sin(i * 0.21 + seed % 7))); return `M${i * 5 + 2.5} ${(20 - h).toFixed(1)}v${(2 * h).toFixed(1)}`; }).join('')}"/></svg>`;
    }
    // A screen of two signs: soft patches of cells, each with its own sign, always the same for the same name.
    function fieldOf(name, at) {
      const cols = [22, 36, 13][at % 3], rows = Math.round(cols * 0.58); let seed = [...name].reduce((sum, ch) => (sum * 31 + ch.codePointAt(0)) % 2147483647, 11 + at);
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647, grid = Array.from({ length: 160 }, next), smooth = x => x * x * (3 - 2 * x);
      const value = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), g = (a, b) => grid[(a + b * 13) % 160]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
      const cells = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) cells.push([x, y, value(x * 5 / cols, y * 5 / cols) + 0.16 * next()]);
      const middle = cells.map(c => c[2]).sort((a, b) => a - b)[Math.floor(cells.length / 2)];
      const full = cells.filter(c => c[2] > middle), none = cells.filter(c => c[2] <= middle);
      return `<svg class="field" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" aria-hidden="true"><path d="${full.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')}"/><path class="plus" d="${full.map(([x, y]) => `M${x}.3 ${y}.5h.4M${x}.5 ${y}.3v.4`).join('')}"/><path class="minus" d="${none.map(([x, y]) => `M${x}.35 ${y}.5h.3`).join('')}"/></svg>`;
    }
    // ----- Rooms and stands
    function items(s) {
      const list = s.items.map((item, i) => ({ ...item, i })).filter(item => item.name || edit), { key, layout } = s;
      if (!list.length) return '';
      const sample = s.sample && edit ? '<p class="sample-note ui">דוגמה. הקונים יראו את החלק הזה רק אחרי שתשנו או תאשרו אותו בלוח.</p>' : '';
      const small = ({ i, note, text }) => `${field(key, i, 'note', note)}${field(key, i, 'text', text)}`;
      if (layout === 'strips') {
        const rows = list.length > 3 ? [list.slice(0, Math.ceil(list.length / 2)), list.slice(Math.ceil(list.length / 2))] : [list];
        return `${sample}<ul class="strips">${rows.map((row, r) => `<li class="strip" style="${tone(r, s)}">${running(
          row.map(item => `<div class="strip-item"${mark('item', `${key}.${item.i}`)}>${itemName(key, item.i, item.name)}${field(key, item.i, 'note', item.note)}</div>`).join(''),
          row.map(item => `<div class="strip-item" aria-hidden="true"><span class="name"${copied(`${key}.text`, item.name)}>${esc(item.name)}</span>${item.note ? `<p class="item-note">${esc(item.note)}</p>` : ''}</div>`).join(''),
          row.reduce((n, item) => n + item.name.length + 8, 0), { back: r % 2 === 1 })}</li>`).join('')}</ul>`;
      }
      const filled = ['tiles', 'shapes', 'stickers', 'stack', 'panels', 'doors', 'reel', 'circles', 'lights', 'screens', 'checker', 'stairs'].includes(layout);
      return `${sample}<ul${layout === 'reel' ? ` tabindex="0" aria-label="${SECTIONS[key]}, אפשר לגלול לצד"` : ''} class="${key}-list n-${Math.min(list.length, 9)}" style="--n:${list.length}${spotLook(`${key}.cards`)}">${list.map((item, at) => `<li class="${filled ? 'tile' : 'line-item'}"${mark('item', `${key}.${item.i}`)} style="--i:${at};${tone(at, s, item.color)}">${s.skin === 'binary' && layout === 'checker' ? fieldOf(item.name, at) : ''}${itemName(key, item.i, item.name, layout === 'giant' ? wides(`${key}.text`, item.name || 'שם') : '')}<div class="item-more">${small(item)}</div></li>`).join('')}</ul>`;
    }

    // What there's a lot of, from what's really on the page: [number, what it counts].
    function counted() {
      const of = key => { const s = design.sections.find(s => s.key === key && s.on); return !s || (s.sample && data.published && !edit) ? 0 : key === 'lineup' ? data.artists.length : s.items.filter(item => item.name).length; };
      const minutes = t => { const [h, m] = /^(\d\d?):(\d\d)/.exec(t || '')?.slice(1).map(Number) || []; return h === undefined ? null : h * 60 + m; }, from = minutes(e.time), to = minutes(e.endTime);
      const days = /^\d{4}-/.test(e.date || '') && /^\d{4}-/.test(e.endDate || '') ? Math.round((Date.parse(e.endDate) - Date.parse(e.date)) / 864e5) : 0, long = from === null || to === null || !shows('hours') ? 0 : Math.round((to - from + (days === 1 || to <= from ? 1440 : 0)) / 60);
      return [[of('lineup'), 'אמנים'], [of('rooms'), 'רחבות'], [of('stands'), 'דוכנים'], days > 1 ? [days + 1, 'ימים'] : [long, 'שעות']].filter(([n]) => n > 1);
    }
    const tally = list => list.map(([n, what]) => `<span class="count"><b style="font-family:${esc(family(FONTS[design.namesFont]))},system-ui">${n}</b> ${what}</span>`).join('');

    // A sentence of the event's facts, with a little picture after each. Everything in it is written on the page as well.
    function mixed() {
      const said = [e.tagline && shows('tagline') ? e.tagline : '', ...counted().slice(0, 3).map(([n, what]) => `${n} ${what}`), shows('place') ? e.location : '', shows('when') ? eventDates(e, design.dateFormat) : ''].filter(Boolean);
      return said.length > 1 ? `<p class="mixed" aria-hidden="true">${said.map((text, i) => `<span class="${['', 'is-strong', 'is-thin'][i % 3]}"><bdi>${esc(text)}</bdi></span>${i < said.length - 1 ? `<i style="${tone(i)}"></i>` : ''}`).join(' ')}</p>` : '';
    }
    // Each returns what's under the section's title, or nothing when there's nothing to show.
    const CONTENT = {
      tickets: () => (e.over ? '<p class="quiet">האירוע כבר התקיים.</p>'
        : data.rounds.length ? `<ul class="tickets"${stripLook(design, 'ticket') || design.spots['tickets.cards'] ? ` style="${esc([stripLook(design, 'ticket'), spotLook('tickets.cards').slice(1)].filter(Boolean).join(';'))}"` : ''}>${data.rounds.map(r => ticketRow(r, { prices: shows('prices'), words: shows('cost') && costWords(design), date: design.tickets.date ? eventDates(e, design.dateFormat) : '', until: design.tickets.until, left: design.tickets.left, small: text => letters('ticket.text', text), order: { text: buttonText('order'), attrs: buttonAttrs('order'), mark: mark('strip', 'ticket') } })).join('')}</ul>` : '<p class="quiet">הכרטיסים יעלו למכירה בקרוב.</p>'),
      lineup: s => (!data.artists.length ? '' : ['giant', 'strips', 'cards', 'table', 'duo', 'pills', 'zigzag', 'dense', 'cloud', 'credits', 'tracks', 'scatter'].includes(s.layout) ? bigLineup(s) : `<ul class="lineup photo-${s.photo}" style="--columns:${s.columns}${spotLook('lineup.cards')}">${data.artists.map((a, i) => {
        const links = (shows('links') && a.links || []).map(webLink).filter(Boolean);
        const photo = !shows('photos') ? '' : a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : s.layout === 'photos' ? `<span class="no-photo" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>` : '';
        return `<li${mark('artist', i)}>${s.layout === 'photos' || s.layout === 'list' ? photo : ''}<h3 class="name${shows('names') ? '' : ' unseen'}"${letters('lineup.text', a.name)}${parted(`name:${a.name}`)}><bdi>${lettering(design, 'lineup.text', `name:${a.name}`, a.name, { wrap: t => esc(t).replace(/\//g, '/<wbr>') })}</bdi></h3>${a.note && shows('notes') ? `<p class="artist-note"><bdi>${esc(a.note)}</bdi></p>` : ''}
        ${a.startTime && shows('times') ? `<span class="artist-time">${esc(a.startTime)}</span>` : ''}
        ${links.length ? `<p class="artist-links">${links.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(linkName(url))}</a>`).join('')}</p>` : ''}</li>`;
      }).join('')}</ul>`),
      rooms: s => items(s), stands: s => items(s),
      about: s => (e.description || (e.minAge && shows('minAge')) ? `${s.skin === 'threads' && s.layout === 'big' ? mixed() : ''}<div class="prose"${blockPlace(design, 'about.text')}>${e.description || edit ? prose('about.text', e.description, 'description') : ''}
        ${e.minAge && shows('minAge') ? `<p class="quiet">הכניסה מגיל ${esc(e.minAge)} ומעלה, בהצגת תעודה מזהה.</p>` : ''}</div>${s.layout === 'numbers' && counted().length ? `<p class="counts">${tally(counted())}</p>` : ''}` : ''),
      extra: s => {
        if (!e.extraText) return '';
        // Big words suit a list ("food, bar, coffee"); longer sentences stay ordinary text.
        return s.layout === 'words' && areWords(e.extraText) ? bigWords('extra.text', 'extraText', e.extraText) : `<div class="prose"${blockPlace(design, 'extra.text')}>${prose('extra.text', e.extraText, 'extraText')}</div>`;
      },
      location: s => (e.location ? `<div class="prose"><p class="address"${letters('location.text', e.location, '', ['big', 'panel'].includes(s.layout) && design.styles['location.text']?.bold === undefined ? ';font-weight:800' : '')}${parted('location')}>${lettering(design, 'location.text', 'location', e.location)}</p>
        ${shows('maps') ? `<p class="place-links"><a href="https://waze.com/ul?q=${encodeURIComponent(e.location)}&amp;navigate=yes" target="_blank" rel="noopener">ניווט ב־Waze</a>
        <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(e.location)}" target="_blank" rel="noopener">פתיחה ב־Google Maps</a></p>` : ''}</div>` : ''),
      rules: s => {
        if (!e.rules) return '';
        // Every line of the rules is a rule: shown one by one, without the numbers and marks they were typed with.
        if (s.layout === 'rows' || s.layout === 'grid') return `<ul class="rule-list">${pieces(e.rules, /\n+/g).map(({ text, at }) => { const lead = LISTED.exec(text)?.[0].length || 0, line = text.slice(lead); return `<li${letters('rules.text', line)}${parted('rules', at + lead)}>${lettering(design, 'rules.text', 'rules', line, { whole: e.rules, at: at + lead })}</li>`; }).join('')}</ul>`;
        const text = prose('rules.text', e.rules, 'rules', 'p'), place = blockPlace(design, 'rules.text');
        return s.layout === 'fold' ? `<details class="rules-body"${place}${edit ? ' open' : ''}><summary>לקריאת התקנון</summary>${text}</details>` : `<div class="rules-body"${place}>${text}</div>`;
      }
    };
    const added = s => {
      const image = data.images?.[s.key], link = typedLink(s.link);
      const picture = image ? `<img class="added-image" src="${esc(image)}" alt="">` : '';
      const text = s.layout === 'words' && areWords(s.text) ? bigWords(`${s.key}.text`, `part:${s.key}`, s.text)
        : s.text || (edit && !image && !link) ? `<div class="prose"${blockPlace(design, `${s.key}.text`)}>${s.text ? prose(`${s.key}.text`, s.text, `part:${s.key}`) : ''}</div>` : '';
      const button = link ? `<p class="added-link"${spotAttr(`${s.key}.link`)}><a class="buy" href="${esc(link)}" target="_blank" rel="noopener nofollow"${buttonAttrs(s.key)}>${esc(s.linkText || linkName(link))}</a></p>` : '';
      return s.text || picture || button ? `<div class="added">${picture}<div class="added-text">${text}${button}</div></div>` : '';
    };
    const WRITTEN = { about: 'description', extra: 'extraText', rules: 'rules', ...Object.fromEntries(ADDED.map(key => [key, `part:${key}`])) };
    const flyered = data.flyerUrl && shows('flyer'), opening = flyered ? 'simple' : design.hero === 'flyer' && !data.flyerUrl ? 'flood' : design.hero, plan = planOf(design.plan, opening, flyered), celled = ['boxes', 'sheets', 'sides'].includes(plan);
    const menu = []; // the sections that are really on the page, for the header's menu
    const drawn = s => {
      const own = ADDED.includes(s.key);
      if (s.sample && data.published && !edit) return ''; // still an example
      let html = own ? added(s) : CONTENT[s.key](s);
      const empty = !html;
      if (empty && !edit && !(own && s.heading)) return '';
      if (empty && edit) html = WRITTEN[s.key] ? `<div class="prose"><div class="written" dir="auto" data-hint="${EMPTY[own ? 'added' : s.key]}"${letters(`${s.key}.text`, '', WRITTEN[s.key])}></div></div>` : `<p class="quiet">${EMPTY[s.key]}</p>`;
      const heading = (s.key === 'extra' && e.extraTitle) || s.heading || HEADINGS[s.key] || '';
      const headingKey = s.key === 'extra' && (e.extraTitle || !s.heading) ? 'extraTitle' : `heading:${s.key}`;
      if (heading) menu.push(`<li><a href="#${s.key}">${esc(heading)}</a></li>`);
      // A hidden title is still read out by screen readers, which need it to tell the parts apart.
      const big = s.title && heading && !(s.key === 'rules' && ['small', 'fold'].includes(s.layout)) ? (s.skin && !design.allTitles ? KITS[s.skin].titles : design.titles) : 'plain';
      const more = ['huge', 'outline', 'glow', 'lined'].includes(big) ? wides(`${s.key}.title`, heading, 'title') : '';
      const headed = `${heading || (edit && s.title) ? `<h2${s.title ? (more ? ' class="fit"' : '') : ' class="unseen"'}${edit ? ' data-hint="כותרת"' : ''}${letters(`${s.key}.title`, heading, s.key === 'extra' ? 'extraTitle' : `heading:${s.key}`, more)}${heading ? parted(headingKey) : ''}>${lettering(design, `${s.key}.title`, headingKey, heading)}</h2>` : ''}`;
      const titled = big === 'tape' ? `<div class="title-tape">${running(headed, `<span class="again" aria-hidden="true"${copied(`${s.key}.title`, heading)}>${esc(heading)}</span>`, heading.length + 3, { back: menu.length % 2 === 0 })}</div>`
        : big === 'thrice' ? `<div class="thrice">${[0, 1].map(i => `${i ? headed : ''}<span class="again" aria-hidden="true"${copied(`${s.key}.title`, heading)}>${esc(heading)}</span>`).join('')}</div>` : headed;
      const css = [...(s.space === null ? [] : [`--space:${s.space}px`]), ...(s.wide ? [wideLook(s.wide), `margin-inline:${(s.align || design.align) === 'center' ? 'auto' : '0 auto'}`] : []), ...(celled ? [] : sectionLook(s))].join(';');
      return { s, html: `<section class="part part-${own ? 'added' : s.key} l-${s.layout}${s.skin ? ` is-set s-${s.skin}` : ''}${s.align ? ` a-${s.align}` : ''}${s.key === 'rules' ? ' rules' : ''}${big === 'plain' ? '' : ` t-${big}`}${s.bg && !celled ? ' has-bg' : ''}${s.tile ? ' has-tile' : ''}${empty ? ' is-empty' : ''}"${plan === 'sheets' && !edit ? '' : ` id="${s.key}"`}${css ? ` style="${css}"` : ''}${mark('section', s.key)}${design.art || s.skin ? ` data-no="${String(menu.length || 1).padStart(2, '0')}"` : ''}>${titled}${big === 'side' || big === 'upright' ? `<div class="side-body">${html}</div>` : html}</section>` };
    };
    let built = design.sections.filter(s => s.on).map(drawn).filter(Boolean);
    // Bands from edge to edge: the page's own color, its text's, and its strong one, in turns.
    if (design.art === 'triple' && !celled) { menu.length = 0; built = built.map(({ s }, i) => drawn({ ...s, bg: s.bg || [null, c.text, c.tones[0]][i % 3] })); }
    // Some of the boxes and sheets get one of the page's colors. Once it's known which sections there are, so that what's in them is drawn to suit it.
    if (plan === 'boxes' || plan === 'sheets') {
      const { tones } = c, own = (s, i) => (design.art ? false : plan === 'sheets' ? i % 2 === 1 : i % 3 === 1 && s.key !== 'tickets') ? tones[Math.floor(i / (plan === 'sheets' ? 2 : 3)) % tones.length] : null;
      menu.length = 0;
      built = built.map(({ s }, i) => drawn({ ...s, bg: s.bg || own(s, i) }));
    }
    // In the other structures each section is in a cell, which has its color and is what its letters are measured by.
    const WIDE = { lineup: ['photos', 'cards', 'giant', 'strips', 'table', 'duo', 'zigzag'], rooms: Object.keys(LAYOUTS.rooms), stands: ['tiles', 'shapes', 'strips', 'reel'] };
    function cellsOf(list) {
      const wide = ({ s }) => WIDE[s.key]?.includes(s.layout), spans = [];
      // Two narrow sections share a row, the larger part of it once on one side and once on the other. What's left alone takes all of it.
      for (let i = 0, flip = false; i < list.length;) if (!wide(list[i]) && list[i + 1] && !wide(list[i + 1])) { spans.push(flip ? 5 : 7, flip ? 7 : 5); flip = !flip; i += 2; } else { spans.push(12); i++; }
      return list.map(({ s, html }, i) => {
        // A sheet that already covers another one can't be scrolled to, so what links lead to is a mark before it, which stays in its place.
        return `${plan === 'sheets' && !edit ? `<span class="anchor" id="${s.key}"></span>` : ''}<div class="cell n-${spans[i]}${s.bg ? ' has-fill' : ''}" style="${s.bg || s.tile ? sectionLook(s).join(';') : fillLook(c.tones[i % c.tones.length])}">${html}</div>`;
      });
    }
    const sections = celled ? cellsOf(built) : built.map(b => b.html);

    // ----- The opening
    const when = shows('when') ? [eventDates(e, design.dateFormat), shows('hours') ? hours(e) : ''].filter(Boolean) : [];
    const place = shows('place') ? e.location : '';
    const brandText = lined(design, 'brand', design.brandName === 'event' ? e.title : data.producerName);
    const brand = data.logoUrl ? `<img class="brand-logo" src="${esc(data.logoUrl)}" alt="${esc(data.producerName)}">` : `<span class="brand-name"${letters('brand', brandText, 'brand')}${parted('brand')}><bdi>${lettering(design, 'brand', 'brand', brandText)}</bdi></span>`;
    // The longest line the title can't break decides how large it may be.
    const f = FONTS[design.styles.title?.font || design.font];
    const name = lined(design, 'title', e.title), words = e.title.trim().split(/\s+/);
    // Lines that the producer broke stay whole, unless one is so long that the title would become small.
    const long = Math.max(3, ...words.map(w => w.length), name.includes('\n') ? Math.min(16, Math.max(...name.split('\n').map(line => line.length))) : words.length > 1 ? Math.ceil(e.title.trim().length / 2.6) : 0);
    const wide = (long * f.wide[isHebrew(e.title) ? 1 : 0] * ((isHebrew(e.title) && f.hebrewScale) || f.scale || 1)).toFixed(2);
    const { place: at, side, size, sticky, ratio } = design.flyer;
    const hasFlyer = flyered;
    // The flyer inside a large opening, or beside the whole page (hasFlyer), and never both.
    const hero = opening, lines = hero === 'simple' ? null : ['dense', 'banner', 'triple', 'ribs'].includes(hero) && !name.includes('\n') && name.trim().length <= (hero === 'dense' ? 14 : 17) ? [{ text: name.trim(), at: name.length - name.trimStart().length }] : nameLines(name);
    const set = !!lines && Object.hasOwn(ART, hero), head = set ? hero : design.art; // the header goes with the opening
    // The line and the side of the letters are measured in letters, and in a large opening those are in the lines and not in the title itself.
    const edges = lines ? look(design, 'title', e.title).split(';').filter(css => /^(text-shadow|paint-order|-webkit-text-stroke)/.test(css)).map(css => `;${css}`).join('') : '';
    const title = lines ? `<h1${shows('title') ? '' : ' class="unseen"'}${letters('title', e.title, 'title', `;--w:${Math.max(...lines.map(line => widthOf(f, line.text)))}`)}${parted('title')}>${lines.map((line, i) => `<span class="fit${set && !/\s/.test(line.text) ? ' is-one' : ''}" style="--w:${widthOf(f, line.text)};--i:${i}${esc(edges)}"><span class="rise">${lettering(design, 'title', 'title', line.text, { whole: name, at: line.at })}</span></span>`).join(name.includes('\n') ? '\n' : ' ')}</h1>` : `<h1${shows('title') ? '' : ' class="unseen"'}${letters('title', e.title, 'title').replace('style="', `style="--wide:${wide};`)}${parted('title')}>${lettering(design, 'title', 'title', name)}</h1>`;
    const intro = `<div class="intro${lines ? ` hero h-${hero}${set ? ` is-set${lines.length === 1 ? ' is-short' : ''}` : ''}${hero === 'drawn' ? ` d-at-${design.drawing.place}` : ''}${hero === 'flyer' && design.flyer.side === 'end' ? ' is-end' : ''}" style="--rows:${lines.length}${set ? `;--longest:${(Math.max(...lines.map(line => widthOf(f, line.text)))).toFixed(2)};--total:${widthOf(f, name)}` : ''}${hero === 'blocks' || hero === 'board' ? `;${tone(1)}` : hero === 'ticket' ? `;${tone(0)}` : ''}` : ''}"${mark('section', 'intro')}>${lines ? heroExtras(hero) : ''}${title}
      ${(e.tagline || edit) && shows('tagline') ? `<p class="tagline"${edit ? ' data-hint="שורת משנה"' : ''}${letters('tagline', e.tagline, 'tagline')}${e.tagline ? parted('tagline') : ''}>${e.tagline ? `<bdi>${lettering(design, 'tagline', 'tagline', e.tagline)}</bdi>` : ''}</p>` : ''}
      ${when.length || place ? `<dl class="facts"${spotAttr('facts')}>${when.length ? `<div><dt>מתי</dt><dd class="when"${letters('when', when[0])}${parted('when')}>${when.map((line, i) => `<span class="line">${lettering(design, 'when', 'when', line, { whole: when.join(''), at: i ? when[0].length : 0 })}</span>`).join('')}</dd></div>` : ''}${place ? `<div><dt>איפה</dt><dd class="where"${letters('place', place)}${parted('place')}>${lettering(design, 'place', 'place', place)}</dd></div>` : ''}</dl>` : ''}
      ${canBuy && shows('heroBuy') ? `<p class="hero-buy"${spotAttr('heroBuy')}><a class="buy" href="#tickets"${buttonAttrs('heroBuy')}>${esc(buttonText('heroBuy'))}</a></p>` : ''}</div>`;
    // The days of the month that the event is on, for openings that show them as large numbers.
    function daysOf() {
      if (!shows('when') || !/^\d{4}-\d\d-\d\d/.test(e.date || '')) return [];
      const from = Date.parse(e.date.slice(0, 10)), to = Math.max(from, Date.parse((e.endDate || e.date).slice(0, 10)) || from), days = Math.min(6, Math.round((to - from) / 864e5) + 1);
      // Past midnight isn't another day of a festival.
      return Array.from({ length: days === 2 && e.endTime && e.endTime <= '15:00' ? 1 : days }, (_, i) => new Date(from + i * 864e5).getUTCDate());
    }
    // What moves around the name in some of the openings. All of it repeats what's written beside it, so it isn't read out.
    function heroExtras(kind) {
      const again = `<span class="again"${copied('title', e.title)}>${esc(flat(name))}</span>`;
      if (kind === 'echo') return ['echo-top', 'echo-end'].map((where, i) => `<div class="${where}" aria-hidden="true">${[0, 1].map(row => running(again, again, flat(name).length + 1, { back: (row + i) % 2 === 1 })).join('')}</div>`).join('');
      if (kind === 'tape') {
        const words = [flat(name), ...when, place, e.tagline].filter(Boolean), group = words.map(word => `<span class="again">${esc(word)}</span>`).join('');
        return [0, 1].map(i => `<div class="hero-tape is-${i ? 'end' : 'top'}" aria-hidden="true" style="${tone(i)}">${running(group, group, words.join('').length + words.length * 3, { back: i === 1 })}</div>`).join('');
      }
      if (kind === 'flyer') return `<div class="hero-flyer"${mark('section', 'flyer')}><img src="${esc(data.flyerUrl)}" alt="הפלייר של ${esc(e.title)}"${ratio ? ` style="aspect-ratio:${(1 / ratio).toFixed(4)}"` : ''}></div>`;
      if (kind === 'drawn') return `<div class="drawing" aria-hidden="true">${D.svg(design.drawing, { accent: design.palette.accent, second: design.palette.second || c.text, text: c.text, bg: c.bg })}</div>`;
      // The name around a circle, letter by letter, and against the clock when it's read from the right.
      if (kind === 'ring') {
        const text = `${flat(name)} ✹ `, times = Math.max(1, Math.round(38 / text.length)), chars = [...text.repeat(times)], way = isHebrew(name) ? -1 : 1;
        return `<div class="ring" aria-hidden="true" dir="ltr" style="--n:${chars.length};font-family:${esc(family(f))},system-ui"><div class="ring-turn${way < 0 ? ' is-back' : ''}">${chars.map((ch, i) => (ch.trim() ? `<i style="--a:${(way * i * 360 / chars.length).toFixed(2)}deg">${esc(ch)}</i>` : '')).join('')}</div></div>`;
      }
      // The last line again in another color, seen only where a picture covers it.
      if (kind === 'cut') return `<div class="cut-box" aria-hidden="true"></div><div class="cut-ink" aria-hidden="true"><div class="cut-copy"${copied('title', e.title)}>${lines.map(line => `<span class="fit" style="--w:${widthOf(f, line.text)}"><span class="rise">${esc(line.text)}</span></span>`).join('')}</div></div>`;
      if (kind === 'warp') return '<svg class="warp" width="0" height="0" aria-hidden="true"><filter id="warp" x="-20%" width="140%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.0012 0.0075" numOctaves="1" seed="4"/><feColorMatrix values="1 0 0 0 0  0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 1"/><feDisplacementMap in="SourceGraphic" scale="150" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.1"/><feComponentTransfer><feFuncA type="linear" slope="3" intercept="-1"/></feComponentTransfer></filter></svg>';
      // The first names of the line-up, for openings that are laid out like a poster. They're read out in the line-up itself.
      if (kind === 'corners' || kind === 'plate') return data.artists.length && shows('names') && design.sections.some(s => s.key === 'lineup' && s.on) ? `<div class="bill" aria-hidden="true" style="font-family:${esc(family(FONTS[design.namesFont]))},system-ui">${data.artists.slice(0, kind === 'plate' ? 6 : 5).map(a => `<span><bdi>${esc(a.name)}</bdi>${a.note && shows('notes') ? ` <small><bdi>(${esc(a.note)})</bdi></small>` : ''}</span>`).join('')}</div>` : '';
      // The art directions. The picture is the producer's own, or the first photo of the line-up; without one each has a drawing or a scene.
      const picture = PICTURES[kind] ? data.images?.opening || (shows('photos') && design.sections.some(s => s.key === 'lineup' && s.on) && data.artists.find(a => a.photoDataUrl)?.photoDataUrl) || '' : '';
      const shown = picture ? `<div class="pic${data.images?.opening ? ' is-own' : ''}"${mark('section', 'intro')}><img src="${esc(picture)}" alt=""></div>` : '';
      const first = (most, tag = 'span') => (data.artists.length && shows('names') && design.sections.some(s => s.key === 'lineup' && s.on) ? data.artists.slice(0, most).map(a => `<${tag}><bdi>${esc(a.name)}</bdi></${tag}>`).join('') : '');
      // Three rings of polished metal that hold each other: every one is drawn as a dark edge, a body and two lights, and its front half again over the others.
      if (kind === 'duet') {
        const tube = [['#0e0e10', 15.4], ['#3b3b40', 14.4], ['#6d6d73', 13.2], ['#a5a5ab', 12], ['#dcdcdf', 10.8], ['#ffffff', 9.4], ['#c9c9ce', 7.8], ['#7b7b82', 6.4], ['#29292c', 5], ['#0e0e10', 3.8], ['#55555b', 2.6], ['#b9b9bf', 1.4]];
        const half = front => [-60, 0, 60].map(a => `<g transform="rotate(${a})">${tube.map(([color, w]) => `<path d="${front ? 'M-41 7.6A46 19 0 0 0 41 7.6' : 'M-46 0A46 19 0 1 0 46 0A46 19 0 1 0-46 0Z'}" stroke="${color}" stroke-width="${w}"/>`).join('')}</g>`).join('');
        return `<svg class="rings" viewBox="-60 -60 120 120" fill="none" aria-hidden="true">${half(false)}${half(true)}</svg>`;
      }
      if (kind === 'binary') return `<p class="chip" aria-hidden="true">${esc(data.producerName)}</p>`;
      if (kind === 'portrait') return `${picture ? `<div class="pic is-back" aria-hidden="true"><img src="${esc(picture)}" alt=""></div>` : ''}<div class="billed" aria-hidden="true">${first(5)}</div>`;
      if (kind === 'gazette') return `<div class="cell-pic">${shown || '<svg width="0" height="0" class="warp" aria-hidden="true"><filter id="pour" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.0045 0.007" numOctaves="2" seed="11"/><feDisplacementMap in="SourceGraphic" scale="260" xChannelSelector="R" yChannelSelector="G"/></filter></svg><div class="poured" aria-hidden="true"></div>'}</div><div class="cell-star" aria-hidden="true"><svg viewBox="-50 -50 100 100"><path d="M0-48C3-14 14-3 48 0C14 3 3 14 0 48C-3 14-14 3-48 0C-14-3-3-14 0-48Z"/></svg></div>${first(1) ? `<div class="cell-bill" aria-hidden="true"><b>${esc(design.sections.find(s => s.key === 'lineup').heading || HEADINGS.lineup)}</b>${first(9)}</div>` : ''}`;
      if (kind === 'cover') return `<div class="figure${data.images?.opening ? ' is-own' : picture ? ' is-photo' : ''}" aria-hidden="true">${picture ? `<img src="${esc(picture)}" alt="">` : '<i class="record"></i>'}</div><div class="ticker" aria-hidden="true" style="${tone(0)}">${running(`<span>${esc(flat(name))}</span>${first(8)}`, `<span>${esc(flat(name))}</span>${first(8)}`, flat(name).length + data.artists.slice(0, 8).reduce((n, a) => n + a.name.length + 3, 0))}</div>`;
      const letter = a => `<span class="no-face" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>`;
      if (kind === 'cycle') return data.artists.length ? `<div class="faces" aria-hidden="true">${data.artists.slice(0, 4).map((a, i) => `<div class="duo-photo" style="${tone(i % 2)}">${shows('photos') && a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : letter(a)}${shows('names') ? `<b><bdi>${esc(a.name)}</bdi></b>` : ''}</div>`).join('')}</div>` : '';
      if (kind === 'agency') return counted().length ? `<p class="stat">${tally(counted().slice(0, 1))}</p>` : '';
      if (kind === 'index') return `<div class="pillbar" aria-hidden="true">${running(`<span>${esc(data.producerName)}</span>${first(8)}`, `<span>${esc(data.producerName)}</span>${first(8)}`, 30 + data.artists.slice(0, 8).reduce((n, a) => n + a.name.length + 3, 0))}</div><div class="person">${shown || '<i class="disc" aria-hidden="true"></i>'}</div><div class="cutword" aria-hidden="true">${esc(flat(name))}</div>`;
      if (kind === 'parade') return `<p class="spine" aria-hidden="true">${esc(data.producerName)}</p>${/^\d{4}/.test(e.date || '') ? `<p class="year" aria-hidden="true">${e.date.slice(0, 4)}</p>` : ''}`;
      const face = (a, i) => `<div class="duo-photo" style="${tone(i % 3)}">${shows('photos') && a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : letter(a)}</div>`;
      const listed = shows('names') && design.sections.some(s => s.key === 'lineup' && s.on) ? data.artists : [];
      if (kind === 'numerals') return '<div class="blur" aria-hidden="true"></div>';
      if (kind === 'triple') return `<div class="stage" aria-hidden="true">${shown || '<i class="grid-disc"></i>'}<i class="hoop"></i><i class="hoop"></i></div><div class="over" aria-hidden="true">${[0, 1].map(() => `<div class="over-copy"${copied('title', e.title)}>${lines.map(line => `<span>${esc(line.text)}</span>`).join('')}</div>`).join('')}</div>`;
      if (kind === 'timeline') return picture ? `<div class="pic is-back" aria-hidden="true"><img src="${esc(picture)}" alt=""></div>` : '';
      if (kind === 'rhythm') return listed.length ? `<div class="names" aria-hidden="true" style="font-family:${esc(family(FONTS[design.namesFont]))},system-ui">${first(7)}</div><div class="bits" aria-hidden="true">${listed.slice(0, 7).map(face).join('')}</div>` : '';
      if (kind === 'blots') return `${listed.length ? `<div class="names" aria-hidden="true">${first(18)}</div>` : ''}${daysOf().length ? `<p class="days" aria-hidden="true">${daysOf().map(day => `<b>${day}</b>`).join('')}</p>` : ''}`;
      if (kind === 'doodle') return `<div class="sketch" aria-hidden="true">${picture ? `<img src="${esc(picture)}" alt="">` : ''}${doodles(18, 6)}</div>`;
      if (kind === 'posters') return `<p class="ghost" aria-hidden="true"${copied('title', e.title)}>${esc(flat(name))}</p>${listed.length ? `<div class="bills" aria-hidden="true">${listed.slice(0, 3).map((a, i) => `<div class="bill-card">${face(a, i)}<b style="font-family:${esc(family(FONTS[design.namesFont]))},system-ui"><bdi>${esc(a.name)}</bdi></b></div>`).join('')}</div>` : ''}`;
      if (kind === 'countdown') {
        const words = [flat(name), ...when, place].filter(Boolean), group = words.map(word => `<span>${esc(word)}</span>`).join(''), from = /^\d{4}-\d\d-\d\d$/.test(e.date || '') && !e.over ? `${e.date}T${/^\d\d:\d\d/.exec(e.time || '')?.[0] || '00:00'}` : '';
        return `${from ? `<div class="left" aria-hidden="true" data-until="${from}">${[['days', 'ימים'], ['hours', 'שעות'], ['minutes', 'דקות'], ['seconds', 'שניות']].map(([key, label]) => `<span><b data-left="${key}">00</b>${label}</span>`).join('')}</div>` : ''}<div class="cross" aria-hidden="true">${[0, 1].map(i => `<div class="cross-band" style="${i ? tone(1) : `--fill:${c.text};--ink:${inkOf(design.colors, c.text)}`}">${running(group, group, words.join('').length + words.length * 3, { back: i === 1 })}</div>`).join('')}</div>`;
      }
      if (kind === 'ribs') return `<svg class="aster" viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0-46V46M-46 0H46M-33-33 33 33M33-33-33 33"/></svg><p class="label" aria-hidden="true">${esc(data.producerName)}</p><div class="slot" aria-hidden="true"></div>`;
      if (kind === 'program') { const days = daysOf(); return /^\d{4}-/.test(e.date || '') && shows('when') ? `<p class="corner-date" aria-hidden="true"><b>${esc(new Intl.DateTimeFormat('he', { month: 'long', timeZone: 'UTC' }).format(new Date(`${e.date.slice(0, 10)}T00:00Z`)))} ${days.length > 1 ? `<bdi>${days[0]}–${days.at(-1)}</bdi>` : days[0]}</b><b>${e.date.slice(0, 4)}</b></p>` : ''; }
      if (kind === 'dusk') return `${shown || '<i class="sun" aria-hidden="true"></i>'}${listed.length ? `<ul class="firsts" aria-hidden="true">${listed.slice(0, 4).map((a, i) => `<li><b>#0${i + 1}</b><bdi>${esc(a.name)}</bdi></li>`).join('')}</ul>` : ''}`;
      if (kind === 'halo') return `${shown}<p class="label" aria-hidden="true">${esc(data.producerName)}</p>`;
      if (kind === 'apart') return '<svg class="petals" viewBox="-50 -50 100 100" aria-hidden="true"><g>' + [0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a})" d="M0-3C8-15 9-36 0-49C-9-36-8-15 0-3Z"/><path class="vein" transform="rotate(${a})" d="M0-8V-43"/>`).join('') + '</g></svg>';
      if (kind === 'steps') return '<div class="lens" aria-hidden="true"></div>';
      // The largest of the event's numbers on a card. Without one there's no card.
      if (kind === 'banner') return counted().length ? `<p class="tally">${tally(counted().slice(0, 1))}</p>` : '';
      if (kind === 'arch') return `<div class="arch" aria-hidden="true"><i></i><i></i><i></i></div>`;
      if (kind === 'wall') return `<div class="wall" aria-hidden="true">${[0, 1, 2].map(i => `<div class="wall-row" style="${tone(i)}">${running(`${again}${place ? `<span class="again">${esc(place)}</span>` : ''}`, `${again}${place ? `<span class="again">${esc(place)}</span>` : ''}`, flat(name).length + place.length + 2, { back: i % 2 === 1 })}</div>`).join('')}</div>`;
      if (kind === 'portal') return '<div class="blob" aria-hidden="true"></div>';
      if (kind === 'burst') return '<div class="orb" aria-hidden="true"><i></i></div>';
      if (kind === 'date' && shows('when') && /^\d{4}-/.test(e.date || '')) {
        const two = iso => [iso.slice(8, 10), iso.slice(5, 7)], [day, month] = two(e.date), last = e.endDate > e.date ? two(e.endDate) : null;
        return `<div class="big-date" aria-hidden="true" dir="ltr" style="font-family:${esc(family(FONTS[design.namesFont]))},system-ui"><span class="fit" style="--w:1.3"><span class="rise">${day}</span></span><span class="fit" style="--w:1.3"><span class="rise">${last && last[1] === month ? last[0] : month}</span></span></div>`;
      }
      return '';
    }
    const flyer = hasFlyer ? `<div class="flyer"${mark('section', 'flyer')}><img src="${esc(data.flyerUrl)}" alt="הפלייר של ${esc(e.title)}"${ratio ? ` style="aspect-ratio:${(1 / ratio).toFixed(4)}"` : ''}></div>` : '';
    // On a page with a scene the sections stand on sheets, three on each, and the scene is seen between them with the name running over it.
    const scene = lines && design.scene !== 'none' ? design.scene : '';
    const window = i => `<div class="window" aria-hidden="true">${running(`<span class="again"${copied('title', e.title)}>${esc(flat(name))}</span>`, `<span class="again"${copied('title', e.title)}>${esc(flat(name))}</span>`, flat(name).length + 2, { back: i % 2 === 1 })}</div>`;
    const boxed = plan === 'boxes' || plan === 'sheets';
    const each = design.art === 'duet' ? 1 : design.art ? 99 : 3; // how many sections are on one sheet
    const sheets = scene && !boxed ? Array.from({ length: Math.ceil(sections.length / each) }, (_, i) => `<div class="sheet${i ? '' : ' is-first'}">${sections.slice(i * each, (i + 1) * each).join('\n')}</div>`) : [];
    const main = `<main${celled ? ' class="cells"' : ''}>${scene && !boxed ? sheets.map((sheet, i) => (i && !design.art ? window(i) : '') + sheet).join('') : sections.join('\n')}</main>`;
    const page = lines ? `<div class="content">${main}</div>` : !flyer ? `<div class="content">${intro}${main}</div>`
      : at === 'top' ? `<div class="content">${flyer}${intro}${main}</div>`
      : at === 'below' ? `<div class="content">${intro}${flyer}${main}</div>`
      : sticky ? `<div class="beside">${flyer}<div class="content">${intro}${main}</div></div>`
      : `<div class="beside">${flyer}<div class="content">${intro}</div></div><div class="content">${main}</div>`;

    // Opens without a script; js/event-page.js closes it again after a choice.
    const menuHtml = shows('menu') && menu.length > 1 ? `<details class="menu"><summary aria-label="תפריט" title="תפריט"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary><nav class="ui" aria-label="חלקי הדף"><ul>${menu.join('')}</ul></nav></details>` : '';
    // On a wide screen these pages show the first parts themselves, and the button for the rest is for phones.
    const navHtml = head && shows('menu') && menu.length > 1 ? `<nav class="top-nav" aria-label="ניווט"><ul>${menu.slice(0, 5).join('')}</ul></nav>` : '';
    const brandHtml = shows('brand') ? brand : '';
    const topBuy = canBuy && shows('topBuy') ? `<a class="top-buy ui" href="#tickets"${buttonAttrs('topBuy')}>${esc(buttonText('topBuy'))}</a>` : '';
    const share = shows('share') ? '<button type="button" class="share" data-share aria-label="שיתוף" title="שיתוף"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 6.5 12 2.5l4 4M7 10.5H5.5v10h13v-10H17"/></svg></button>' : '';
    const top = menuHtml || brandHtml || topBuy || share;
    const radius = { sharp: ['0px', '3px'], soft: ['16px', '12px'], round: ['28px', '999px'] }[design.shape];
    const vars = Object.entries({
      bg: c.bg, bg2: c.bg2, text: c.text, soft: c.soft, accent: c.accent, go: c.go, orb: c.tones[0], t1: c.tones[0], t2: c.tones[1] || c.text, t3: c.tones[2] || c.tones[0], night: c.tones.slice(1).find(color => contrast(color, c.bg) >= 4.5) || c.text, fill: c.tones[0], ink: inkOf(design.colors, c.tones[0]), ink1: inkOf(design.colors, c.tones[0]), ink2: inkOf(design.colors, c.tones[1] || c.text), 'on-text': inkOf(design.colors, c.text), 'on-go': c.onGo,
      ...Object.fromEntries(Object.entries(c.ui).map(([k, v]) => [`ui-${k === 'onAccent' ? 'on-accent' : k}`, v])),
      g1: c.tones.find(color => worst(color, c.on) >= 3) || c.text, 'on-g1': inkOf(design.colors, c.tones.find(color => worst(color, c.on) >= 3) || c.text), g2: c.tones.filter(color => worst(color, c.on) >= 3)[1] || c.text, 'top-bg': design.header.bg || (scene && c.bg) || (design.background === 'center' ? c.bg2 : c.bg), 'top-ink': headerOf(design, c).color,
      ...(design.header.height ? { 'head-h': `${design.header.height}px` } : {}), ...(design.header.logo ? { logo: `${design.header.logo}px` } : {}), radius: radius[0], 'radius-btn': radius[1], space: `${design.gap}px`, width: `${design.width}px`, flyer: `${size}%`, 'body-font': `'${FONTS[design.font].body}'`, 'title-font': family(FONTS[design.font])
    }).map(([k, v]) => `--${k}:${v}`).join(';');
    const phone = shows('phone') ? (e.contactPhone || '').replace(/[^\d+]/g, '') : '';
    function footer() {
      const f = design.footer, fc = footerOf(design, c), list = (html, name, label) => (html ? `<nav class="foot-${name}" aria-label="${label}"><ul>${html}</ul></nav>` : '');
      const legal = LEGAL.map(l => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join('');
      if (!f.on) return legal ? `<footer class="foot is-legal"><p class="foot-end">${legal}</p></footer>` : '';
      const who = data.producerName, big = f.layout === 'giant' ? wides('footer.name', who, 'title') : '';
      const name = !shows('footer') || !who ? '' : data.logoUrl && !big ? `<img class="foot-logo" src="${esc(data.logoUrl)}" alt="${esc(who)}">`
        : `<p class="foot-name${big ? ' fit' : ''}"${letters('footer.name', who, '', big)}><bdi>${esc(who)}</bdi></p>`;
      const info = shows('footInfo') ? [eventDates(e, design.dateFormat), e.location].filter(Boolean).map(line => `<span class="line">${esc(line)}</span>`).join('') : '';
      const links = f.links.map(l => ({ ...l, url: typedLink(l.url) })).filter(l => l.url).map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener nofollow">${esc(l.name || linkName(l.url))}</a></li>`).join('');
      const own = f.text || edit ? `<p class="foot-text"${edit ? ' data-hint="משפט משלכם"' : ''}${letters('footer.text', f.text, 'footText')}>${esc(f.text)}</p>` : '';
      const lead = `${name}${own}${info ? `<p class="foot-info">${info}</p>` : ''}`, ask = phone ? `<p class="foot-phone">שאלות? <a href="tel:${esc(phone)}" dir="ltr">${esc(e.contactPhone)}</a></p>` : '';
      const rights = shows('footRights') && who ? `<span>© ${/^\d{4}/.exec(e.date || '')?.[0] || ''} <bdi>${esc(who)}</bdi>. כל הזכויות שמורות.</span>` : '', end = rights || legal ? `<p class="foot-end">${rights}${legal}</p>` : '';
      const contact = links || ask ? `<div class="foot-contact">${list(links, 'links', 'קישורים')}${ask}</div>` : '', parts = list(shows('footMenu') && menu.length > 1 ? menu.join('') : '', 'menu', 'חלקי הדף, בתחתית');
      if (!name && !f.text && !info && !contact && !parts && !end && !edit) return '';
      return `<footer class="foot is-${f.layout}${f.line || fc.fill === c.bg ? ' is-lined' : ''}" style="--foot:${fc.paint};--foot-ink:${fc.color}${f.space === null ? '' : `;--foot-space:${f.space}px`}"${mark('section', 'foot')}><div class="foot-in"><div class="foot-lead">${lead}</div>${parts}${contact}${end}</div>${design.art === 'duet' && /^\d{4}/.test(e.date || '') ? `<p class="foot-year" aria-hidden="true">©${e.date.slice(0, 4)}</p>` : ''}</footer>`;
    }
    const rail = plan === 'rail' ? `<div class="rail" aria-hidden="true" style="${tone(0)}">${running(`<span class="again"${copied('title', e.title)}>${esc(flat(name))}</span>`, `<span class="again"${copied('title', e.title)}>${esc(flat(name))}</span>`, flat(name).length + 2)}</div>` : '';
    return `<body class="${head || design.art ? `is-art ${head ? `k-${head} ` : ''}${design.art ? `z-${design.art} ` : ''}${set ? '' : 'is-flat '}` : ''}${hasFlyer ? `f-${at} on-${side}${at === 'side' && sticky ? ' is-sticky' : ''}` : 'f-none'} p-${plan} a-${design.align} ${c.dark ? 'is-dark' : 'is-light'}${lines ? ' has-hero' : ''}${scene ? ` has-scene e-${design.edge}` : ''}${design.blend ? ' has-blend' : ''}${design.background === 'solid' ? '' : ` g-${design.background}`}${top && design.stickyTop ? ' has-sticky-top' : ''}" style="${esc(`${vars};background:${backgroundCss(design)};color-scheme:${c.dark ? 'dark' : 'light'}`)}">
${['index', 'countdown'].includes(hero) && set ? (text => `<div class="notice" aria-hidden="true">${running(`<span>${esc(text)}</span>`, `<span>${esc(text)}</span>`, text.length + 2)}</div>`)(hero === 'index' ? flat(name) : [flat(name), when[0], place].filter(Boolean).join(' / ')) : ''}${top ? `<header class="top${design.header.bg ? ' is-filled' : ''}${design.header.line ? ' is-lined' : ''}${design.header.place === 'center' ? ' is-centered' : ''}"${mark('section', 'brand')}>${menuHtml}<div class="brand">${brandHtml}</div>${navHtml}${share || topBuy ? `<div class="top-end">${topBuy}${share}</div>` : ''}</header>` : '<div class="no-top"></div>'}
${scene ? `<div class="scene s-${scene}" data-scene="${scene}" data-colors="${sceneColors(design, c, scene).join()}" aria-hidden="true"></div>` : design.motif === 'none' ? '' : `<div class="motif" aria-hidden="true"><i class="m-${design.motif}"></i></div>`}${rail}${plan === 'halves' ? '<div class="halves">' : ''}${lines ? intro : ''}
<div class="page">
${page}
</div>${plan === 'halves' ? '</div>' : ''}
${design.art === 'doodle' ? `<div class="doodle-band" aria-hidden="true">${doodles(26, 4)}</div>` : ''}${design.art === 'posters' && /^\d{4}/.test(e.date || '') ? `<p class="side-year" aria-hidden="true">${e.date.slice(0, 4)}</p>` : ''}${footer()}
${canBuy && shows('buyBar') ? `<div class="buy-bar ui${design.strips.buyBar?.float ? ' is-floating' : ''}"${stripLook(design, 'buyBar') ? ` style="${esc(stripLook(design, 'buyBar'))}"` : ''}${mark('strip', 'buyBar')}><span class="buy-bar-text">${design.strips.buyBar?.text ? esc(design.strips.buyBar.text) : !shows('prices') ? '' : cheapest === 0 ? 'כניסה חינם' : `${open.length > 1 ? 'כרטיסים מ־' : 'כרטיס ב־'}${price(cheapest)}`}</span><a class="buy" href="#tickets"${buttonAttrs('buyBar')}>${esc(buttonText('buyBar'))}</a></div>` : ''}
<div id="overlay-root"></div>
</body>`;
  }

  // The whole document. `live` adds the script that sells tickets; the editor leaves it out.
  // `piece`: only one part of the page, for choosing its design in the editor: a section's key, or "intro". Nothing in it moves, and
  // `still` is a picture of the scene in place of the scene itself.
  function pieceHtml(data, piece, still = '') {
    const design = cleanDesign(data.design), opening = piece === 'intro';
    const only = { ...design, plan: opening ? 'column' : design.plan, stickyTop: false, sections: opening ? design.sections : design.sections.filter(s => s.key === piece).map(s => ({ ...s, on: true, sample: false })) };
    // A section that wasn't in the list comes back switched on, so the others are named as well.
    if (!opening) only.sections.push(...design.sections.filter(s => s.key !== piece).map(s => ({ ...s, on: false })));
    const hide = opening ? '.page, .foot, .buy-bar' : 'body > :not(.page, .scene, .halves), .halves > .hero, .intro, .flyer, .window';
    const css = `${hide} { display: none !important; } html { overflow: hidden; }${opening ? '' : ' .page { padding-block: 0 40px !important; } .beside { display: block !important; }'}${/^data:image\/jpeg;base64,[\w+/=]+$/.test(still) ? ` .scene { background: url("${still}") center / cover !important; }` : ''}`;
    return documentHtml({ ...data, published: false, design: only }, { live: false }).replace('<html lang="he" dir="rtl">', '<html lang="he" dir="rtl" data-edit>').replace('<script src="/js/event-scene.js" defer></script>', '')
      .replace('</head>', `<link rel="stylesheet" href="/css/event-art.css"><style>${css}</style></head>`);
  }
  function documentHtml(data, { live = true, edit = false, origin = '', notice = '' } = {}) {
    const design = drawnDesign(data), e = data.event;
    const summary = [eventDates(e), hours(e), e.location].filter(Boolean).join(', ');
    const payload = { slug: data.slug, title: e.title, producerName: data.producerName, minAge: e.minAge || null, cost: costWords(design), hasRules: !!e.rules,
      // The order form shows the rules from the page itself, unless they aren't on it as they were typed.
      rules: e.rules && !design.sections.some(s => s.key === 'rules' && s.on && ['small', 'fold'].includes(s.layout)) ? e.rules : undefined, rounds: data.rounds.map(({ id, name, priceCents, feeCents = 0 }) => ({ id, name, priceCents, feeCents })) };
    return `<!DOCTYPE html>
<html lang="he" dir="rtl"${edit ? ' data-edit' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(e.title)} | ${esc(data.producerName)}</title>
<meta name="description" content="${esc(summary)}"><meta name="theme-color" content="${colorsFor(design).bg}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(e.title)}"><meta property="og:description" content="${esc(summary)}">
${data.shareImageUrl ? `<meta property="og:image" content="${esc(origin + data.shareImageUrl)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${data.published ? '' : '<meta name="robots" content="noindex">'}
${data.logoUrl ? `<link rel="icon" href="${esc(data.logoUrl)}">` : '<link rel="icon" href="/assets/dashboard-favicon-32.png">'}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link id="event-font" rel="stylesheet" href="${esc(fontHref(design))}"><link rel="stylesheet" href="/css/event.css"><link rel="stylesheet" href="/css/event-looks.css"><link rel="stylesheet" href="/css/event-plans.css">${edit || design.art || Object.hasOwn(ART, design.hero) || design.sections.some(s => s.on && s.skin) ? '<link rel="stylesheet" href="/css/event-art.css">' : ''}${edit ? '<link rel="stylesheet" href="/css/event-canvas.css">' : ''}
<script src="/js/event-motion.js"></script><script src="/js/event-scene.js" defer></script>${live ? `<script id="event-data" type="application/json">${JSON.stringify(payload).replace(/</g, '\\u003c')}</script><script src="/js/event-ticket.js" defer></script><script src="/js/event-page.js" defer></script>` : ''}</head>
${notice ? bodyHtml(data).replace(/<(header|div) class="(no-)?top/, top => `<p class="draft-note">${esc(notice)}</p>\n${top}`) : bodyHtml(data, { edit })}</html>`;
  }

  return { ART, ENDLESS, openWith, dressSection, PICTURES, PLANS, planOf, ORDERS, kitOf, lookOf, inkFor, FOOTERS, MAX_LINKS, LEGAL, footerOf, typedLink, SPOTS, WIDENED, PULLS, TURNS, stops, paintOf, sectionColors, cardColor, arrange, inkOf, kitFromWords, cleanWords, starter, nameLines, widthOf, wearKit, blurb, RULES, SAMPLES, ITEMS, MAX_ITEMS, KITS, HEROES, TITLES, MOTIFS, SCENES, EDGES, sceneColors, cleanDesign, colorsFor, contrast, worst, readableUnder, backgroundCss, ticketLook, bodyHtml, documentHtml, pieceHtml, fontHref, longDate, eventDates, startsBold, headerOf, restyle, follow, partsIn, stripColors, startColor, written, lettering, lined, flat, FONTS, COST, LEFT, FEW, BLOCKS, LEANS, LISTED, BUTTONS, STRIPS, FILLS, HEADER_PLACES, DATE_FORMATS, PLACES, SIDES, TEMPLATES, LAYOUTS, BACKGROUNDS, ALIGNS, SHAPES, PHOTOS, BRANDS, ELEMENTS, SECTIONS, ADDED, layoutsOf, HEADINGS, PALETTE, STYLES };
});
