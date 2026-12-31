// Constants shared by the server and the browser.

export const CELL = 4; // metres per labyrinth cell
export const WALL_H = 3;
export const WALL_T = 0.2;
export const PILLAR = 0.7;
export const PLAYER_R = 0.35;
export const WALK = 3.6;
export const RUN = 6;
export const JUMP_SPEED = 5;
export const GRAVITY = 14;
export const JUMP_MAX = JUMP_SPEED ** 2 / (2 * GRAVITY);
export const PICKUP_DIST = 1.5;
export const DOOR_DIST = 3.2;

export const SHAPES = ['star', 'moon', 'heart', 'diamond'];

export const THEMES = ['Yellow Halls', 'Pool Rooms', 'Party Rooms', 'Indoor Garden', 'Night Office'];

// Names, themes, teddies and phrases are in English here; lang.js has the French.

// Players never type a name: they pick from these lists, so no real names
// and no rude ones can reach other children.
export const NAME_A = ['Brave', 'Sneaky', 'Giggly', 'Sleepy', 'Speedy', 'Curious', 'Cosmic', 'Bouncy',
  'Clever', 'Fuzzy', 'Lucky', 'Mighty', 'Wobbly', 'Sparkly', 'Jolly', 'Quiet'];
export const NAME_B = ['Otter', 'Panda', 'Gecko', 'Penguin', 'Fox', 'Koala', 'Badger', 'Owl',
  'Turtle', 'Llama', 'Hedgehog', 'Dolphin', 'Raccoon', 'Hamster', 'Dragon', 'Yeti'];
export const COLORS = ['#ffcf33', '#ff7a59', '#4cc9f0', '#80ed99', '#c77dff', '#ff8fc7', '#f1f1f1', '#ff9f1c'];

export const TEDDY_NAMES = ['Biscuit', 'Pudding', 'Waffles', 'Pickle', 'Noodle', 'Marbles', 'Pancake', 'Button',
  'Muffin', 'Pepper', 'Cookie', 'Truffle', 'Bubbles', 'Peanut', 'Ziggy', 'Mochi', 'Toffee', 'Sprout',
  'Jellybean', 'Pretzel', 'Cocoa', 'Dumpling', 'Popcorn', 'Fig'];

// The only things players can say to each other.
export const EMOTES = [
  { icon: '👋', text: 'Hello!' },
  { icon: '📣', text: 'Over here!' },
  { icon: '👀', text: 'Look at this!' },
  { icon: '😱', text: 'That was scary!' },
  { icon: '😂', text: 'Ha ha ha!' },
];
// Dances for the selfie camera.
export const DANCES = ['🦘', '🌪️', '🪩', '🤸'];
export const PLATE_R = 1.2; // metres: how close to its middle counts as standing on a team door's plate

export const EMOTE_CALL = 1; // "Over here!" also marks the caller on friends' maps

export const SCARE_LEVELS = ['cozy', 'spooky', 'extra'];

// Minimap knowledge of a cell.
export const UNKNOWN = 0;
export const FROM_PARCHMENT = 1;
export const SEEN = 2;
