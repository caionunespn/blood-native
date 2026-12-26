# Guide

How to write an app with Blood Native. Every example on this page is compiled by `npm run test:docs`, so it matches the library in this repository.

You need only a little Blood to start: structs, enums, `match` and closures. `blood guide` prints the language guide.

[The shape of an app](#the-shape-of-an-app) · [Layout](#layout-and-text) · [Style](#style) · [Presses](#presses) · [Fields](#fields-and-switches) · [Pictures](#pictures) · [Lists](#scrolling-and-lists) · [Screens](#screens) · [Tabs](#tabs) · [Outside world](#the-outside-world) · [Expo modules](#expo-modules) · [Native views](#native-views) · [Motion](#motion) · [Saving](#saving) · [Tests](#tests) · [Release](#release) · [Blood's version](#the-version-of-blood)

<!-- blood
@derive(Eq, std.Json)
pub struct State {
    name: str = ""
    password: str = ""
    code: str = ""
    news: bool = false
    busy: bool = false
    failed: bool = false
    adding: bool = false
    open: i64 = -1
    seconds: u64 = 0
    power: str = ""
    left: i64 = 0
    pressed: str = ""
    people: Vec<str> = []
    place: Place = .People
}

@derive(Copy, Eq, std.Json)
pub enum Place { People, News }

@derive(Eq)
pub enum Msg {
    Show(Place)
    Name(str)
    Password(str)
    Code(str)
    News(bool)
    Loaded(bool, str)
    Power(str)
    Pressed(str)
    Ready
    Found(bool, str)
    Open(u64)
    Share(u64)
    Refresh
    Tick
    Hide
    Opened
    Add
    Cancel
    Close
    Save
    Remove
    Keep
    Link(str)
    Leave
    Return
}

const BLOOD: native.Color = native.rgb(0xC4122F)
const CARD: native.Color = native.rgb(0xFFFFFF)
const BUTTON: native.Style = native.Style { padding: 16.0, radius: 14.0, background: BLOOD, color: native.WHITE }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Open(_) => cmds.ask("Remove this person?", "", [
            native.Choice<Msg> { label: "Keep", msg: .Keep, cancel: true }
            native.Choice<Msg> { label: "Remove", msg: .Remove, danger: true }
        ])
        .Remove => { s.people = [] }
        .Pressed(at) => { s.pressed = move at }
        _ => ()
    }
}
pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("person", native.Style {}) { v => v.on_long_press(.Open(0)) }
}
-->

## The shape of an app

An app has four parts, all in `src/`:

| Part | What it is |
| --- | --- |
| `State` | Everything the app remembers. |
| `Msg` | Everything that can happen. |
| `on` | Changes the state when something happens. |
| `draw` | Describes the screen for a state. |

```blood
namespace app

@derive(Eq, std.Json)
pub struct State { count: i64 = 0 }

@derive(Eq)
pub enum Msg { Less, More }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Less => { s.count -= 1 }
        .More => { s.count += 1 }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("page", native.Style { flex: 1.0, justify: .Center, padding: 24.0, gap: 12.0 }) { v =>
        v.text("count", "${s.count}", native.Style { font_size: 64.0, weight: .Bold })
        v.button("more", "More", .More, native.Style { padding: 16.0 })
        v.button("less", "Less", .Less, native.Style { padding: 16.0 })
    }
}

test "more, then less" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/more")
    t.tap("page/more")
    t.tap("page/less")
    assert t.text("page/count") == "1"
}
```

`draw` runs again after every message. It never touches the screen. It makes a list of views, Blood Native compares that list with the last one, and only what changed goes to the phone.

**Keys.** The first argument of a view is its key. It must differ from the keys of its neighbours. The keys from the top down make the view's path, like `page/more`. A view that keeps its path keeps its native view, so its scroll position and keyboard focus survive the next draw. Tests and commands find views by path too. A test fails when two neighbours have the same key, and says which two.

**Names.** Blood Native looks for `State`, `Msg`, `on` and `draw` in the package `src/package.blood` names. An app that can't start from `State {}` adds `pub fn init() -> State`.

## Layout and text

Views are flexbox, as in React Native. A `col` puts its children below each other, a `row` beside each other and centred. Numbers are points.

```blood
v.row("card", native.Style { gap: 12.0, padding: 16.0, radius: 16.0, background: CARD }) { v =>
    v.space("dot", native.Style { width: 10.0, height: 10.0, radius: 5.0, background: BLOOD })
    v.col("words", native.Style { flex: 1.0, gap: 2.0 }) { v =>
        v.text("name", s.name, native.Style { font_size: 17.0, weight: .Semibold })
        v.lines("about", "This one is cut after two lines.", 2, native.Style { font_size: 15.0 })
        v.rich("mixed", native.Style { font_size: 15.0 }) { v =>
            v.raw("a", "Bold words ")
            v.span("b", "inside a line", native.Style { weight: .Bold })
        }
    }
}
```

People can't select a text, unless its style says `selectable: true`. Then holding a finger on it offers to copy, which suits an address, an order number or an error message. Leave it out in a view with `v.on_long_press`, because both wait for the same finger:

```blood
v.text("order", "Order 1042", native.Style { font_size: 15.0, selectable: true })
```

`v.env` holds the platform, the window size, dark mode, the font scale, the keyboard's height, `reduce_motion` and the safe edges (`top`, `right`, `bottom`, `left`). Add `v.env.top` yourself on a page without a navigation bar.

## Style

A `Style` is a plain value. Keep the ones you reuse as constants. Spread the base last:

```blood
const TITLE: native.Style = native.Style { font_size: 30.0, line_height: 36.0, weight: .Bold }

priv fn heading(mut v: native.View<Msg>, text: str, note: str) {
    v.text("heading", text, TITLE)
    v.text("note", note, native.Style { color: v.ink().fade(0.6) })
}
```

- **Colors** are `native.rgb(0xC4122F)`. `color.fade(0.5)` makes one see-through and `a.mix(b, 0.3)` blends two.
- **Dark mode** works by itself until you choose colors. Text is black on a white page, or white on a dark one. `v.ink()` and `v.paper()` are those two colors. For your own, ask `v.env.dark`. The screen is drawn again when it changes.
- **Fonts** are `.System`, `.Rounded`, `.Serif`, `.Mono`, `.Condensed`, or `v.font("Georgia")` for another font the phone has.
- **Text** has `font_size`, `weight`, `italic`, `line`, `tabular`, `text_align` (`.Left`, `.Center`, `.Right`, `.Justify`) and more.
- **Edges:** `padding`, `padding_x`, `padding_top` and so on. `margin` and `radius` work the same way.
- **Also there:** borders, shadows, a gradient (`background` and `gradient_to`), `opacity`, `move_x`, `move_y`, `scale`, `rotate`, `position: .Absolute` and `z`. [style.blood](../blood/native/style.blood) lists every field.

## Presses

```blood
v.button("save", "Save", .Save, BUTTON)

v.row("story", native.Style { padding: 16.0, press_opacity: 0.5 }) { v =>
    v.on_press(.Open(7))
    v.on_long_press(.Share(7))
    v.role(.Link)
    v.hint("Opens the story")
    v.text("title", "Any view can be pressed", native.Style { font_size: 17.0 })
}
```

`press_opacity`, `press_scale` and `press_background` apply while a finger is on the view, and `v.pressed()` tells you the same thing for anything else. `v.role` and `v.label` are what a screen reader says. A view that can be pressed is a button to it, unless you give it another role. `v.hint` says what a press does, and is read after the label.

`v.checked` says if a checkbox is checked:

```blood
v.row("news", native.Style { padding: 16.0 }) { v =>
    v.on_press(.News(!s.news))
    v.role(.Checkbox)
    v.checked(s.news)
    v.text("title", if s.news { "News: on" } else { "News: off" }, native.Style {})
}
```
`press_area` lets a press start that many points outside of the view, on every side. The view looks the same and nothing around it moves, which suits a small cross. Here a view of 20 points reacts like one of 44:

```blood
v.row("close", native.Style { width: 20.0, height: 20.0, press_area: 12.0 }) { v =>
    v.on_press(.Close)
    v.label("Close")
    v.text("cross", "×", native.Style { font_size: 17.0 })
}
```

Only count on the extra room inside the parent view. Where two views could take the finger, the one drawn later gets it.

`press_opacity`, `press_scale` and `press_background` apply while a finger is on the view, and `v.pressed()` tells you the same thing for anything else. `v.role` and `v.label` are what a screen reader says. A view that can be pressed is a button to it, unless you give it another role.

A label is read instead of everything inside the view, which suits a chart or a rating:

```blood
v.row("rating", native.Style { gap: 4.0 }) { v =>
    v.label("4 of 5 stars")
    v.role(.Image)
    for i in 0..5 { v.space("$i", native.Style { width: 12.0, height: 12.0, radius: 6.0, background: if i < 4 { BLOOD } else { CARD } }) }
}
```

If there is a button, a field, a switch or something that scrolls inside, the views inside are read one by one, so nobody loses the button. Then put the label on a smaller view.

## Drags

`v.on_drag` sends a message for every move of the finger. `v.spring_held` keeps the view under the finger, and when the finger lifts, the spring goes on with its speed:

```blood
struct Tray { x: native.Hand = native.Hand {}, open: bool = false }

pub fn tray(s: Tray, mut v: native.View<native.Drag>) {
    let x = v.spring_held("x", s.x, if s.open { 200.0 } else { 0.0 }, native.SNAPPY)
    v.col("tray", native.Style { width: 80.0, height: 80.0, background: BLOOD, move_x: x }) { v => v.on_drag { drag => drag } }
}

pub fn drag_tray(mut s: Tray, drag: native.Drag) {
    s.x = drag.across(if s.open { 200.0 } else { 0.0 })
    if drag.phase is .Lift { s.open = s.x.at + drag.speed_x * 0.15 > 100.0 }
}
```

- `drag.x` and `drag.y` say how far the finger has moved since the drag began, `drag.speed_x` and `drag.speed_y` how fast it is, in points per second.
- `drag.phase` is `.Start`, `.Move`, `.Lift` or `.Cancel`. A drag begins after 8 points, so a tap stays a tap, and a button inside the view isn't pressed by a drag. `.Cancel` means the phone took the finger away, for example to go back a screen, or that the view went away. Every drag ends with one of the two.
- `drag.across(from)` and `drag.down(from)` make the `native.Hand` that `v.spring_held` wants. Keep it in your state. `from` is where the view rests. One that is caught on its way there stays under the finger.
- Inside something that scrolls, the scroll view takes the finger after a few points and the drag is cancelled.
- On iOS a swipe anywhere on a pushed screen goes back. A screen with something to drag goes back only with a swipe from its left edge.
- Every move runs `on` and `draw`.
- A screen reader can't drag. Offer the same thing as a button too.

`CARDS` in [Tour](../examples/tour/src/cards.blood) has a stack of cards to throw away and a slider.

## Fields and switches

```blood
v.field("name", s.name, native.Field { placeholder: "Your name", capitalize: .Words, return_key: .Done, autofocus: true, tint: BLOOD }, native.Style { height: 52.0, padding_x: 14.0, radius: 12.0, background: CARD }) { move t => .Name(move t) }
v.accessibility_label("Your name")
v.on_submit(.Save)

v.switch("news", s.news, BLOOD) { on => .News(on) }
v.accessibility_label("News by email")
```

Place `v.accessibility_label` immediately after a field or switch to give it a name for screen readers.

A field shows what is in the state. To limit or change what people type, change it in `on`. The placeholder is a lighter shade of the text color, unless you set `placeholder_color`. `v.on_submit` belongs to the field right above it, and `v.focused("name")` says if the field has the keyboard.

`native.Field` has more:

- `secure` hides what is typed, for a password.
- `multiline` lets the text have more than one line. The return key then starts a new line and `on_submit` is not sent.
- `max_length` is the most characters the field takes. `0` means no limit.
- `editable: false` shows the text, but nobody can change it.
- `autocorrect: false` turns the phone's corrections off, for a user name or a code.
- `tint` is the color of the cursor and of selected text.
- `keep_focus` leaves the keyboard open after the return key, to add one thing after another.
- `purpose` says what the field is for, so the phone can offer a saved password or the code from a text message. It is `.Username`, `.Password`, `.NewPassword`, `.Email` or `.OneTimeCode`.

A page to sign in:

```blood
let plain = native.Field { capitalize: .None, autocorrect: false }
v.field("user", s.name, native.Field { placeholder: "User name", purpose: .Username, return_key: .Next, ..plain }, native.Style { height: 52.0 }) { move t => .Name(move t) }
v.field("password", s.password, native.Field { placeholder: "Password", purpose: .Password, secure: true, return_key: .Go, ..plain }, native.Style { height: 52.0 }) { move t => .Password(move t) }
v.on_submit(.Save)
```

And the field for a code from a text message:

```blood
v.field("code", s.code, native.Field { placeholder: "Code", keyboard: .Number, purpose: .OneTimeCode }, native.Style { height: 52.0 }) { move t => .Code(move t) }
```

## Pictures

`v.spinner("wait", BLOOD)` is the phone's own turning wheel. With `native.CLEAR` as the color it keeps the phone's color.

```blood
v.image("photo", "https://example.com/photo.jpg", .Cover, native.Style { aspect: 1.5, radius: 12.0 })
v.image("map", "asset:map.png", .Contain, native.Style { height: 120.0 })
```

`asset:map.png` is the file `assets/map.png`. Add `map@2x.png` and `map@3x.png` next to it for sharper screens. When using `npm run web`, adding or changing a picture in `assets/` updates the preview without compiling the app or restarting its state.

`v.icon` shows a picture in one color: everything in it that isn't transparent gets that color. One file is then enough for an icon that is grey, red when it is chosen and white in dark mode. The picture fits like `.Contain`. In the browser, remote icons need a server that allows cross-origin requests because the browser uses the image as a CSS mask. Use a bundled asset if you cannot configure the server.

```blood
v.icon("news", "asset:news.png", if s.place is .News { BLOOD } else { v.ink() }, native.Style { width: 24.0, height: 24.0 })
```

For vector graphics and icons, `v.svg` draws native SVG nodes (`v.path`, `v.circle`, `v.rect`, `v.line`, `v.svg_group`) backed by `react-native-svg` on iOS and Android and `<svg>` in the browser. Set `color` on `Svg` or `Style` to drive `.Current` (`currentColor`) brushes:

```blood
v.svg("heart", native.Svg { width: 24.0, height: 24.0, vb_width: 24.0, vb_height: 24.0, color: BLOOD }, native.Style {}) { v =>
    v.path("shape", "M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z", native.Shape {
        fill: .None
        stroke: .Current
        stroke_width: 2.0
        stroke_cap: .Round
        stroke_join: .Round
    })
}
```

A shape takes the `fill` and `stroke` it does not set from its group, and is not drawn when no group sets them. New apps come with `react-native-svg`. An app made with 0.1.2 or older needs `npx expo install react-native-svg`.

## Scrolling and lists

For a scroll-driven effect, read `v.scroll_y("track")` before drawing a vertical scroll view named `track` in the same scope. The value starts at zero and can go negative during overscroll. Reading it opts this draw into updates as the offset changes. Skip the read on screens that only need ordinary scrolling. [Pulse](../examples/tour/src/pulse.blood) maps each 180 points of travel to a new shape.

`v.scroll` draws everything in it. `v.list` draws only the rows on screen and a few around them, so it can be as long as you like. Its rows all have the same height.

```blood
v.refresh("pull", s.busy, BLOOD, .Refresh) { v =>
    v.list("people", s.people.len(), 64.0, native.Style { padding_x: 20.0 }) { v, i =>
        v.row("person", native.Style { height: 64.0 }) { v =>
            v.on_press(.Open(i))
            v.text("name", s.people[i], native.Style { font_size: 17.0 })
        }
    }
}
```

A row's path has its number in it: `pull/people/3/person`.

Switching between `v.list` and `v.feed` or `v.feed_ahead` with the same key keeps the scroll offset and discards the old row measurements. A different row may be visible at that offset.

In a chat or a feed every row has its own height. `v.feed` is the list for that. A row is as tall as what you draw in it, and you give a guess for each one:

```blood
v.feed("posts", s.people.len(), { i => 90.0 }, native.Style { gap: 12.0, padding: 20.0 }) { v, i =>
    v.col("post", native.Style { padding: 16.0, radius: 14.0, background: CARD }) { v =>
        v.text("text", s.people[i], native.Style { font_size: 17.0 })
    }
}
```

The guess only counts until the row is drawn for the first time. Then the library measures it and keeps the height. If a row above the screen turns out taller or shorter, what you see stays where it is. A good guess makes the scroll bar and `cmds.scroll_to` more exact. If you know the heights, return them, and nothing is corrected.

Heights are kept by row number. When you add a row at the top, every number moves on by one. The rows on the screen are measured again at once, the others when they are drawn.

`cmds.scroll_to_row` goes to a row of a list or a feed by its number, and the first one is 0. A far jump goes close to the row at once and animates only the last screen:

```blood
cmds.scroll_to_row("nav/home/posts", 120)
```

For a sideways strip use `v.strip`, and `v.scroll_with` takes `ScrollOptions` for paging, snapping and hidden bars:

```blood
v.strip("days", native.Style { gap: 8.0, padding_x: 20.0 }, native.ScrollOptions { bars: false, snap: 128.0 }) { v =>
    for i in 0..7 { v.space("$i", native.Style { width: 120.0, height: 80.0, radius: 12.0, background: CARD }) }
}
```

`ScrollOptions` also has:

- `bounce: false` stops the page at its end on iOS instead of letting it spring back.
- `fast` makes a flick stop sooner, which suits a strip that snaps.
- `dismiss_keyboard: false` keeps the keyboard open while the page moves. Otherwise dragging the page can close it.
- `adjust_insets` lets iOS add the space for the safe edges and the bars.

## Screens

A screen is open because you draw it. `v.stack` turns that into the platform's own navigation: `UINavigationController` on iOS, fragments and a toolbar on Android.

```blood
v.stack("nav") { v =>
    v.screen("home", native.Screen { title: "People", large_title: true, right: "Add", tint: BLOOD }) { v =>
        v.on_right(.Add)
        v.scroll("page", native.Style { padding: 20.0 }) { v => v.text("hi", "Hello", native.Style {}) }
    }
    if s.open >= 0 {
        v.screen("person", native.Screen { title: "Person", back: "People", background: CARD }) { v =>
            v.on_back(.Close)
            v.text("name", s.people[s.open.to_u64()], native.Style { font_size: 30.0 })
        }
    }
    if s.adding {
        v.screen("add", native.Screen { presentation: .Sheet, half: true }) { v =>
            v.on_back(.Cancel)
            v.button("save", "Save", .Save, BUTTON)
        }
    }
}
```

`on_back` is sent for the back button, the swipe, Android's back gesture and a sheet that is pulled down. Your `on` then changes the state so the screen is not drawn any more. `presentation` is `.Push`, `.Modal`, `.Sheet` or `.FullScreen`. A sheet can hide the short line at its top with `grabber: false`; it can still be pulled down.

`left` puts a button on the left of the bar, and `v.on_left` is its message, like `right` and `v.on_right`. `title_color` is the color of the title. `back` is the text next to the back arrow on iOS, which has none without it. `background` is the color of the page. `header: false` leaves the bar out.

```blood
v.stack("steps") { v =>
    v.screen("first", native.Screen { title: "New person", left: "Cancel", right: "Save", title_color: BLOOD }) { v =>
        v.on_left(.Cancel)
        v.on_right(.Save)
        v.status_bar(.Dark)
    }
}
```

`v.status_bar(.Light)` makes the clock and the battery at the top of the phone white, for a dark page, and `.Dark` makes them black. Without it they follow dark mode.

The bar has the color of the page, or the one you give as `bar`. If the first thing in a screen is a scroll view or a list, the page slides under the bar on iOS, and from iOS 26 the bar is glass. `cmds.scroll_to` with `0.0` goes to the top of the page, just below the bar.

## Tabs

`v.tabs` is the phone's own tab bar: `UITabBarController` on iOS, Material's bottom bar on Android. A tab is open because the state says so. The third argument of `v.tab` is true for the open tab, and the fourth is the message for a tap on it:

```blood
v.tabs("tabs", native.Tabs { tint: BLOOD }) { v =>
    v.tab("people", native.Tab { title: "People", symbol: "person.2.fill", icon: "people.png" }, s.place is .People, .Show(.People)) { v =>
        v.scroll("page", native.Style { padding_top: v.env.top, padding_bottom: v.env.bottom + 20.0 }) { v => v.text("hi", "Hello", native.Style {}) }
    }
    v.tab("news", native.Tab { title: "News", symbol: "bell.fill", icon: "news.png", badge: "3" }, s.place is .News, .Show(.News)) { v =>
        v.stack("nav") { v =>
            v.screen("all", native.Screen { title: "News" }) { v => v.text("none", "Nothing new", native.Style {}) }
        }
    }
}
```

`State` has `place: Place`, and `on` answers `.Show(place)` with `s.place = place`. If `on` doesn't change the state, the phone goes back to the tab that the state names. A tap on the tab that is already open sends its message again and scrolls its page to the top.

`symbol` is the name of one of Apple's [SF Symbols](https://developer.apple.com/sf-symbols/), for iOS. `icon` is a picture in `assets`, 24 points wide, for Android and the browser, and for iOS when there is no `symbol`. Only its shape counts, because the phone fills it with the color of the tab. `badge` is a short text on the icon, and an empty one shows nothing.

A page is drawn when its tab is opened for the first time. From then on it stays, with its scroll position, its open screens and its timers. A screen that should cover the bar belongs next to the tabs, in a stack around them. On Android that is true for sheets and modals too, while on iOS they cover the bar by themselves.

In a tab, `v.env.top` and `v.env.bottom` are the room for the status bar and the tab bar. On iOS the page reaches under the bar. On Android and in the browser it ends above the bar, so `v.env.bottom` is zero there. Android's bar moves up with the keyboard and takes the page along, so `v.env.keyboard` is zero there too. `v.on_back` in a tab is for Android's back button while no screen is open in that tab, for example to go to the first tab.

`tint` is the color of the open tab, `bar` the color of the bar, and `scheme` (`.Auto`, `.Light`, or `.Dark`) sets the bar's light or dark appearance. Without them the phone chooses, in light and dark mode. From iOS 26 the bar is glass and ignores `bar`.

Give an app two to five tabs, and call `v.tab` directly in `v.tabs`. Android makes a new bar when a tab comes or goes, and then every page starts at its top.

## The outside world

Work that answers later is declared in `draw`, like a view. It starts when it first appears. When you stop drawing it, it is cancelled, and a request that is still running is aborted.

```blood
if s.busy {
    v.fetch("people", native.Request { url: "https://example.com/people.json" }) { move r => .Loaded(r.ok, r.body.clone()) }
}
if s.adding { v.every("tick", 1000.0, .Tick) }
if s.failed { v.after("hide", 3000.0, .Hide) }
v.on_open(.Opened)
v.on_leave(.Leave)
v.on_return(.Return)
```

`v.on_leave` sends its message when the app goes to the background, and `v.on_return` when it comes back. That is the time to save, and to load again what got old:

```blood
priv fn on_away(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Leave => {
            s.left = cmds.time()
            cmds.save("people", std.json.encode(s.people))
        }
        .Return => { s.busy = cmds.time() - s.left > 3600000 }
        _ => {}
    }
}
```

What counts is up to the phone. On an iPhone Control Center is not leaving, but the notifications are, once they cover the whole screen. On Android the notifications are not, but the share sheet is, because it is a screen of another app. In the browser preview the app leaves when its tab is hidden.

The browser preview draws the whole phone smaller when the window is too low for it. `v.env.width` and `v.env.height` stay the same.

If a request works on a phone but the browser preview says `Failed to fetch`, check the browser console for a CORS error. The browser can read a response from another origin only if the server allows it. If you control the server, configure it to allow the preview's origin with `Access-Control-Allow-Origin`. You can also try the request on a phone or in a simulator.

Things that just happen are commands. `on` gives them to `cmds`:

```blood
cmds.haptic(.Success)
cmds.focus("nav/add/name")
cmds.blur()
cmds.scroll_to("nav/home/page", 0.0)
cmds.open_url("https://example.com")
cmds.share("Some text or a link")
cmds.after(300.0, .Hide)
cmds.log("${s.people.len()} people")
cmds.ask("Remove this person?", "You can't undo this.", [
    native.Choice<Msg> { label: "Keep", msg: .Keep, cancel: true }
    native.Choice<Msg> { label: "Remove", msg: .Remove, danger: true }
])
```

`cmds.scroll_to(path, y)` glides to a vertical offset in a scroll view or a list. `cmds.slide_to("days", 128.0)` glides to the second card in the strip above. To go straight to a saved position, use `cmds.jump_to(path, offset)`. The offset counts from the left in a strip and from the top in a scroll view or a list.

`cmds.send(.Hide)` sends another message, which `on` gets right after this one.

Without choices, `cmds.ask` shows an "OK" that sends no message. Android has room for three choices and leaves out the rest.

`cmds.log` prints in the terminal where `npx expo start` runs, and in the browser's console.

`v.clock()` is the time on the phone, in its own time zone, with `year`, `month`, `day`, `hour`, `minute`, `second` and `weekday`. It is read when the screen is drawn, so use `v.every` for a clock that runs. `v.clock_at(ms)` does the same for a time you saved. In `on` there are `cmds.clock()`, and `cmds.time()` for the milliseconds to save.

```blood
let now = v.clock()
v.text("time", if now.minute < 10 { "${now.hour}:0${now.minute}" } else { "${now.hour}:${now.minute}" }, native.Style { tabular: true })
```

Use `std.json.decode` for what comes back:

```blood
priv fn names(body: str) -> Vec<str> { std.json.decode<Vec<str>>(body) catch { _ => [] } }
```

To send something, give the request a method, headers and a body. `std.json.encode` makes the body from a value that derives `std.Json`:

```blood
@derive(std.Json)
struct Person { name: str }

priv fn draw_add(s: State, mut v: native.View<Msg>) {
    if s.busy {
        let body = std.json.encode(Person { name: s.name.clone() })
        v.fetch("add", native.Request { url: "https://example.com/people", method: "POST", headers: [("Content-Type", "application/json")], body }) { move r => .Loaded(r.ok, r.body.clone()) }
    }
}

priv fn on_add(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Loaded(ok, _) => {
            s.busy = false
            s.failed = !ok
        }
        _ => {}
    }
}
```

`r.status` is the server's number, and `r.ok` is true when it is from 200 to 299. When there was no answer at all, `r.ok` is false, `r.status` is `0` and `r.body` says why.

In a test, you are the server:

```blood
test "a new person is sent" {
    let t = native.Test.open<State, Msg>(State { busy: true, name: "Ada" }, draw_add, on_add)
    assert t.called("http", "fetch").contains("\"method\":\"POST\"")
    t.reply("http", 201, "{\"id\":7}")
    assert !t.app.state.busy && !t.app.state.failed
}
```

A link can open your app. `blood-native new` gives every app its own word for that, the `scheme` in `app.json`, so `people://person/1` belongs to the app with the scheme `people`. `v.on_link` sends one message for the link that started the app, and one for each link that comes while it is open. Draw it outside of the screens, because a link that comes while nothing listens is lost. A screen is open because you draw it, so the message only has to change the state:

```blood
priv fn draw_links(s: State, mut v: native.View<Msg>) {
    v.on_link { move url => .Link(move url) }
}

priv fn on_link(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Link(url) => {
            let parts = url.split("://person/")
            if parts.len() < 2 { return }
            let person = std.num.parse_u64(parts[1]) catch { _ => return }
            if person < s.people.len() { s.open = person.to_i64() }
        }
        _ => {}
    }
}

test "a link opens a person" {
    let t = native.Test.open<State, Msg>(State { people: ["Ada", "Grace"] }, draw_links, on_link)
    t.open_link("people://person/1")
    assert t.app.state.open == 1
}
```

Anyone can write a link, so check what it says. What comes after `://` is the same everywhere, only the word before it is not:

| Where | The link | What `v.on_link` gets |
| --- | --- | --- |
| Your own build | `people://person/1` | `people://person/1` |
| Expo Go | `exp://192.168.1.5:8081/--/person/1` | `exp://person/1` |
| Browser preview | `http://localhost:4800/#/person/1` | `web://person/1` |

The address that only starts Expo Go, without `/--/`, sends no message. `npx uri-scheme open people://person/1 --ios` opens a link in the simulator, and with `--android` in the emulator.

## Expo modules

Any Expo module can be called by name. Install it as usual (`npx expo install expo-battery`), then give the module's native name, the method and its arguments as a JSON list:

```blood
v.call("power", "ExpoBattery", "getBatteryLevelAsync", "[]") { move r => .Power(r.body.clone()) }
```

`r.body` is the answer as JSON. The native name is the one in the package's `requireNativeModule` call. If the app doesn't have the module, `r.ok` is `false` and `r.body` says so. `cmds.call` does the same when you don't need the answer. `cmds.copy_text` needs `expo-clipboard`.

For anything else, add a module of your own in JavaScript. Make `index.js`, and set `"main": "index.js"` in `package.json`:

```js
import { services } from 'blood-native'
import 'blood-native/entry'

services.add('dice', { roll: (sides) => 1 + Math.floor(Math.random() * sides) })
```

Some modules also speak when nobody asks, because the battery gets low or someone copies a text. `v.listen` takes the name of an event where `v.call` takes a method, and sends a message each time it happens:

```blood
v.listen("battery", "ExpoBattery", "Expo.batteryLevelDidChange", "[]") { move r => .Power(r.body.clone()) }
```

`r.body` is what the event brings, as JSON. Like the other work in `draw`, it stops when you no longer draw it. The name of the event is the one in the package's `addListener` call. If the app doesn't have the module, there is one message with `r.ok` `false`.

A module of your own sends events the same way. Its `addListener` gets the name and a function to call, and returns an object with `remove`:

```js
services.add('heart', {
  addListener(event, run) {
    const timer = setInterval(() => run({ strength: Math.random() }), 800)
    return { remove: () => clearInterval(timer) }
  },
})
```

The browser preview runs `index.js` too, but it can't load packages. Get those with `require` inside a function, as `examples/tour/index.js` does, and the rest of your modules works there.

## Native views

A view of another library, such as a map or a video, can be drawn by name too. Install the library as usual, then give the view a key, its native name, its props as a JSON object and a style with a size:

```blood
priv fn draw_map(_: State, mut v: native.View<Msg>) {
    let props = r#"{"initialRegion":{"latitude":41.0,"longitude":29.0,"latitudeDelta":0.2,"longitudeDelta":0.2}}"#
    v.native("map", "RNMapsMapView", props, native.Style { height: 240.0, radius: 16.0, overflow: .Hidden }) { v =>
        v.on_event("onPress") { move e => .Pressed(e.body.clone()) }
    }
}
```

`e.body` is the event's data as JSON, for `std.json.decode`. In `r#"..."#` the quotes need no backslash, and `std.json.encode` makes the props from a value of your own.

| View | Library | Name |
| --- | --- | --- |
| Map | `react-native-maps` | `RNMapsMapView` |
| Video | `expo-video` | `ExpoVideo` |
| Web page | `@expo/dom-webview` | `ExpoDomWebViewModule` |

For another library, look into its source. The name is the one in its `requireNativeView` or `requireNativeViewManager` call, and with two names there, join them with a dot. In a library that is not made with Expo, it is the one in `codegenNativeComponent` or `requireNativeComponent`. The props are there too. They are mostly the ones in the library's documentation, but some libraries fill in or change values in JavaScript first, and a prop the native view doesn't know is ignored.

Colors and pictures have a different form on each system, so they have setters of their own:

```blood
v.native("logo", "ExpoImage", "{}", native.Style { width: 90.0, height: 90.0 }) { v =>
    v.prop_image("source", "asset:logo.png")
    v.prop_color("tintColor", BLOOD)
}
```

Views you draw inside the braces go into the native view, if it is made to hold some. On Android it is an error if it isn't. Views such as a gradient or a blur are made to lie behind your content: give them `position: .Absolute` and draw your content after them.

A video needs a player, which is an object of the library. `v.prop_object` makes it from the name of the module, the name of the class and its arguments, and lets it go when the view goes:

```blood
v.native("clip", "ExpoVideo", "{\"nativeControls\":false}", native.Style { aspect: 1.5 }) { v =>
    v.prop_object("player", "ExpoVideo", "VideoPlayer", r#"[{"uri":"https://example.com/clip.mp4"},false]"#)
    v.on_event("onFirstFrameRender") { move _ => .Ready }
}
```

`cmds.view_call` calls a function of the view, with its arguments as a JSON list. With the name of the prop in front, it calls a method of the object or sets one of its properties:

```blood
cmds.view_call("nav/page/clip", "enterFullscreen", "[]")
cmds.view_call("nav/page/clip", "player.play", "[]")
cmds.view_call("nav/page/clip", "player.loop", "[true]")
```

If the app doesn't have the view, an empty one takes its place and the terminal says so. `v.on_event("onMissing")` tells the app, so that it can draw something else. The browser preview has no native views and shows a box with the name.

In a test, you send the events:

```blood
test "a press on the map" {
    let t = native.Test.open<State, Msg>(State {}, draw_map, on)
    assert t.prop("map", "initialRegion").contains("41.0")
    t.view_event("map", "onPress", "{\"coordinate\":{\"latitude\":41.2,\"longitude\":29.1}}")
    assert t.app.state.pressed.contains("41.2")
}
```

## Motion

`v.spring` returns the value for this moment and keeps the screen drawing until it rests. The first argument is a key, the second is where it should go.

```blood
let open = v.spring("open", if s.adding { 1.0 } else { 0.0 }, native.SNAPPY)
v.col("panel", native.Style { opacity: open, move_y: (1.0 - open) * 40.0 }) { v =>
    v.text("hi", "Hello", native.Style {})
}
```

There are `native.SMOOTH`, `native.SNAPPY` and `native.BOUNCY`, or give your own `native.Motion { stiffness: 300.0, damping: 20.0 }`. `v.spring_from` starts somewhere else the first time. With "Reduce motion" on, springs jump to the end.

`cmds.animate()` asks the system to animate the next change of layout, such as a row that goes away. A screen that opens or closes in the same step keeps its own animation. `cmds.animate_bouncy()` does the same with a bounce. With "Reduce motion" on, both show the change at once.

## Saving

`cmds.save` keeps a text under a name, in a file in the app's own folder. `v.load` reads it back:

```blood
if s.busy { v.load("people") { move r => .Found(r.ok, r.body.clone()) } }
```

```blood
cmds.save("people", std.json.encode(s.people))
```

`v.load` reads a name once while that load stays in `draw`. It reads after the saves or removals from that step. `cmds.forget("people")` removes the text; loading a missing name answers with `ok` = `false` and status 404. An empty saved text is still a successful load. Loads of the same name under one parent view are distinguished by their order in draw; keep that order stable or give them distinct keyed parent views. A failed disk write leaves the in-memory change pending; repeating a forget can retry it.

Saves are written to a second file before replacing the saved file. An interrupted replacement can be recovered on startup; malformed saved files are kept under a separate name. If reading the file fails, the host does not replace it with an empty save.

A save waits for a moment, so that many in a row are written once. When the app goes to the background it is written right away, also one from the message of `v.on_leave`.

`@derive(std.Json)` on `State` is for hot reload. It lets the app keep its state when you save a file.

## Tests

[Record a sequence of actions](RECORDER.md) to rewind a test screen and export the steps as a replay trace.

Tests run on your computer, in Blood, against the real view tree. `blood-native test` runs them.

```blood
test "adding a person" {
    let t = native.Test.open<State, Msg>(State { adding: true }, draw, on)
    assert t.app.state.adding
    assert !t.has("nav/person")
}
```

| Call | What it does |
| --- | --- |
| `tap`, `press`, `release` | Touch the view at a path |
| `hold` | Press the view at a path long enough for a long press, and lift |
| `press_with`, `release_with` | The same with one of several fingers, by number |
| `drag(path, x, y, ms)` | Move a finger over a view and lift it |
| `move_by(path, x, y, ms)`, `cancel` | A part of a drag, between `press` and `release`, and a finger the phone takes away |
| `type_text`, `submit`, `flip`, `focus`, `blur` | Use a field or a switch |
| `back`, `swipe_back`, `pull`, `scroll_to` | Move around |
| `open_tab` | Tap a tab in the bar, such as `"tabs/news"` |
| `row_height(path, height)` | Say how tall a row of a feed is, as the phone's layout would |
| `wait(ms)`, `settle()`, `frame()` | Let timers and springs run, or one frame of them |
| `reply(module, status, body)` | Answer a call, a request or a question (`"http"`, `"storage"`, `"alert"`) |
| `called(module, method)` | The arguments of the last call |
| `emit(module, event, body)` | Send an event that the app listens to |
| `open_link(url)`, `leave()`, `come_back()` | Open a link, go to the background and return |
| `view_event(path, event, body)` | Send an event of a native view, with its data as JSON |
| `has`, `text`, `prop`, `sketch` | Look at the screen |

A finger that stays for half a second is a long press, and `hold` waits that long. A question from `cmds.ask` is answered with the number of the choice, and the first one is 0:

```blood
test "a long press asks before it removes" {
    let t = native.Test.open<State, Msg>(State { people: ["Ada"] }, draw, on)
    t.hold("person")
    assert t.app.state.people.len() == 1
    t.reply("alert", 1, "")
    assert t.app.state.people.len() == 0
}
```

A command with a wrong path does nothing on the phone. In a test it fails, and the message has the path in it. That goes for `cmds.focus`, `cmds.scroll_to` and `cmds.scroll_to_row`. The path is looked up after drawing, so a field can be new.

`Test.open_in` takes an `Env`, for dark mode, Android or a small phone.

Maestro, Detox and Appium test the app on a phone and find a view by its id. `v.test_id` gives one to the view it is called in, and the browser preview writes it as `data-testid`:

```blood
v.col("save", native.Style { padding: 16.0 }) { v =>
    v.on_press(.Save)
    v.test_id("save")
    v.text("label", "Save", native.Style {})
}
```

## Release

```sh
npx expo run:ios --configuration Release
npx expo run:android --variant release
```

A release build compiles your Blood code to machine code for the phone and links it into the app. The JavaScript bundle also holds a second copy, for one case: an update sent over the air changes the bundle but not the library inside the app. When the two don't match, the app runs the copy from the bundle.

`package.json` can choose:

```json
{ "blood-native": { "app": "src", "engine": "auto" } }
```

| `engine` | Runs in development | Runs in release | Android processors |
| --- | --- | --- | --- |
| `auto` | JavaScript copy | Native library, or the JavaScript copy after an update over the air | All. The library needs 64-bit ARM, the others run the copy |
| `native` | Native library until you save a change, then the JavaScript copy | Native library only, and a smaller bundle | Only 64-bit ARM (`arm64-v8a`) |
| `javascript` | JavaScript copy | JavaScript copy | All |

The processors are written into `android/` when Expo makes that folder, so run `npx expo prebuild` again after you change `engine`.

## The version of Blood

`npx blood-native --version` (or `-v`) prints the library's version. Use `--help` (or `-h`) to list the commands, on its own or after a command. The `test` command passes its options to Blood.

Blood is young and changes often, so every app is built with the version this library was tested with. The line is in `workspace.blood`, which Blood Native writes. Blood switches to that version by itself and downloads it if you don't have it. To use another one, name it in `package.json`:

```json
{ "blood-native": { "blood": "0.0.20" } }
```

`npx blood-native doctor` says when the version you installed is not the tested one. It also says whether it found a JDK for `npx expo run:android`. With `BLOOD_TOOLCHAIN=local` in front of a command, Blood keeps the version you installed.
