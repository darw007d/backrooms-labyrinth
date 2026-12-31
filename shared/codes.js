// Codes that children can read out loud, copy from paper and type back.
// Runs in Node and in the browser.

const WORDS = `APPLE ARROW BADGE BAKER BANJO BEACH BERRY BIRCH BLOCK BOOTS BREAD BRICK BROOM BRUSH BUNNY CABIN
CAMEL CANDY CANOE CARGO CARROT CASTLE CEDAR CHALK CHERRY CIRCUS CLOUD CLOVER COBALT COMET CORAL COTTON
CRANE CRAYON DAISY DANCE DELTA DESERT DOMINO DONKEY DRUM EAGLE EARTH ECHO EMBER ENGINE FALCON FEATHER
FERRY FIDDLE FLAME FLUTE FOREST FOSSIL FROST GALAXY GARDEN GARLIC GINGER GLOBE GRAPE GRAVEL GUITAR HAMMER
HARBOR HAZEL HELMET HONEY IGLOO INDIGO ISLAND JACKET JAGUAR JIGSAW JUNGLE KAYAK KETTLE KITE LADDER LAGOON
LANTERN LEMON LILAC LIZARD LOTUS MAGNET MANGO MAPLE MARBLE MEADOW MELON MIRROR MITTEN MONKEY MOSAIC MUFFIN
NAPKIN NEEDLE NICKEL NOODLE OCEAN OLIVE ONION ORANGE ORCHID PADDLE PARROT PEACH PEBBLE PENCIL PEPPER PIANO
PICKLE PIRATE PLANET POCKET PUZZLE RABBIT RADIO RIBBON RIVER ROCKET SADDLE SALMON SILVER SPOON TIGER TULIP`
  .split(/\s+/);

// An unbiased random number from lo (included) to hi (not included).
function randomInt(lo, hi) {
  const span = hi - lo, limit = Math.floor(2 ** 32 / span) * span;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return lo + (box[0] % span);
}

const words = (n) => Array.from({ length: n }, () => WORDS[randomInt(0, WORDS.length)]);

// About 16 million labyrinth codes and 23 billion explorer codes; guesses are also rate limited.
export const newWorldCode = () => [...words(2), randomInt(100, 1000)].join('-');
export const newPlayerKey = () => [...words(3), randomInt(1000, 10000)].join('-');

export const cleanCode = (s) => (typeof s === 'string' ? s.slice(0, 64).toUpperCase().trim().replace(/[^A-Z0-9]+/g, '-') : '');
