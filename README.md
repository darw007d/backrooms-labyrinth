# Backrooms Labyrinth

A first-person, multiplayer labyrinth for kids, inspired by the Backrooms: endless humming halls, friends somewhere
in the same maze, and silly monsters that jump out to startle you and then run away. Nothing can hurt you.

It runs in a web browser. iPad comes first (Roblox-style touch controls); computers work too.

## Play at home

You need [Node.js](https://nodejs.org) 22.13 or newer on one computer.

```sh
npm install
npm start
```

On Windows, double-click `start-windows.bat` instead.

The server prints two addresses. Open the "same Wi-Fi" one in Safari on each iPad (allow Node.js through the
computer's firewall if it asks). One player taps **New labyrinth**; the others type the code it shows, or open the link.

| | Touch | Keyboard and mouse |
|---|---|---|
| Walk / run | left thumb / push past the edge | WASD or up and down arrows / Shift |
| Look | drag on the right | mouse, or left and right arrows |
| Jump | arrow button | Space |
| Open a secret door | shape button, appears at the door | E or click |
| Puzzle or team door | button, appears at the door | E or click |
| Jumping course: in, and out again | button at the picture, 🚪 | E, X |
| Jumping course: help, play again | 🐣 🦊 🐉, 🔁 | H, R |
| Selfie, dances, hats | 🤳 | C |
| Big map | tap the small map | M |
| Teleport to a waypoint found earlier | tap its picture on the big map | M, then click |
| Talk | 💬 | 1 to 5 |

## Play from a Claude artifact

`npm run build:artifact` collects a version without a server in `dist/artifact`, made from the same files, to publish as
a [Claude](https://claude.ai) artifact that declares the capabilities `room`, `db` and `ui: {claims: "all"}`. Every open
page is one player, so several tablets can use one Claude account. The start page lists the saved labyrinths and
explorers to tap. Players must be signed in, and anyone who can open the artifact sees that list, so keep it private.
In this version each page runs the rules for its own explorer.

## What is in there

- **A labyrinth of 120 × 120 cells** (480 × 480 m) with five themed districts, generated anew for every group.
- **Eight entry points.** Each new explorer starts at the next one.
- **A map that draws itself** as you see places. Friends show up on it where you have been too.
- **Keys** in four shapes. A key opens every secret door with its shape, for everyone nearby, for 20 seconds.
  Doors always open from the inside, so nobody gets locked in.
- **Parchments** that draw a small section of the map around a secret door or a key.
- **24 waypoints**: rings of light with a picture above. Once found, tap the picture on the big map to teleport there. Each
  explorer finds their own, and starts with the one at their entry point. Saved labyrinths from before have them too.
- **24 secret rooms**, each with a lost teddy.
- **32 bonus doors**, each with a hat behind it. They only open shortcuts to dead ends that can also be reached on foot, so
  nobody needs them and nobody can be locked in. Saved labyrinths from before have them too, worked out from their walls.
  - *Puzzle doors* sing a tune in shapes, and the player repeats it. No reading, no counting, no clock. Each player picks a
    tune of 3, 4 or 6 notes on the spot, and after two mistakes a little ghost points at the next shape.
  - *Team doors* stay open while somebody stands on the glowing plate. For a player who is alone, a monster soon hops onto
    the plate and holds the door.
- **Six jumping courses**, behind 18 pictures on the walls: stepping stones, rafts, sinking cakes, bouncy mushrooms, lights that
  come and go, and a mix with turning brooms. A course is a place of its own: in the labyrinth the explorer stays at the
  picture, so nothing there is moved or blocked. Courses are seen from behind the explorer, the labyrinth never is. A fall is a splash and a new try from the last safe stone. Each player picks the
  help: 🐣 jumps fly to the next stone and nobody walks off an edge, 🦊 a ring shows the next stone, 🐉 no help. After a few
  falls a bubble offers a ride to the next safe stone. Every course gives a hat, and a star for each level.
- **Selfies**: the view turns round to show your explorer, with four dances and the hats found so far. Friends see both.
- **Friendly scares** at three levels, chosen by each player and changed any time on the pause card: Cozy (nothing makes
  you jump), Spooky (the default) and Extra spooky. Windows fly open, spiders and monsters drop from the ceiling, somebody
  waits round the corner. They always start out of sight, at uneven moments, and never twice in a row or in the same place.
  They are pictures and sounds only and cannot change a player's position, items or map.
- **English and French.** The game starts in the device's language and each player can switch, so one labyrinth can mix both.
- **Saving** by itself, every few seconds and on leaving. The start page offers to continue.

Everyone finds their own copy of each item, so nobody can take things from the others.

## Children's safety

- No accounts, no typed names, no free chat: names come from a word list and talking is five fixed phrases.
- No public list of labyrinths. You get in only with a code, and wrong guesses are rate limited.
- No analytics and nothing loaded from other sites. Stored on the server: the labyrinth, and for each explorer the
  picked name and colour, position, map and finds.
- The explorer code (under "For grown-ups" on the pause card) continues that explorer on another device. Keep it private.

## Settings

Environment variables: `PORT` (3000), `DB_FILE` (`data/labyrinth.db`), `MAX_PLAYERS` at the same time in one labyrinth (8),
`WORLD_SIZE` for new labyrinths (120, at least 60), `TRUST_PROXY=1` when behind a reverse proxy that sets
`X-Forwarded-For` and `X-Forwarded-Proto`.

On the open internet, run it behind HTTPS. It is a single Node.js process with a SQLite file, so it needs a host with WebSockets
and a disk that persists.

## Code

- `shared/`: labyrinth generation and the rules (`room.js`, bonus doors in `gates.js`, jumping courses in `courses.js`) and all texts in both languages (`lang.js`)
- `server/`: HTTP, WebSocket and saving. The server decides movement, finds, doors and what each player has seen
- `public/`: the game (three.js, no build step). `js/net-artifact.js` replaces the server in the artifact version
- `npm test`: labyrinth fairness, game rules played by bots, and the server over real sockets
