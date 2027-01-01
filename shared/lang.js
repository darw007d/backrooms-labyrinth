// Everything the game says, in English and in French. Players in one labyrinth may use different languages:
// names, teddies and phrases travel as numbers, and every screen puts its own words to them.
import { EMOTES, NAME_A, NAME_B, TEDDY_NAMES, THEMES } from './game.js';

export const LANGS = { en: 'English', fr: 'Français' };

let lang = 'en';
export const getLang = () => lang;
export const setLang = (l) => { lang = Object.hasOwn(LANGS, l) ? l : 'en'; };
// The first language of the device that the game speaks.
export const pickLang = (wanted) => wanted.map((l) => l.slice(0, 2).toLowerCase()).find((l) => Object.hasOwn(LANGS, l)) ?? 'en';

const SHAPE_EN = ['star', 'moon', 'heart', 'diamond'];
const SHAPE_FR = ['étoile', 'lune', 'cœur', 'losange'];
const UN = ['une', 'une', 'un', 'un'];

// [masculine, feminine]
const FR_A = [['Brave', 'Brave'], ['Rusé', 'Rusée'], ['Rigolo', 'Rigolote'], ['Endormi', 'Endormie'], ['Rapide', 'Rapide'],
  ['Curieux', 'Curieuse'], ['Cosmique', 'Cosmique'], ['Bondissant', 'Bondissante'], ['Malin', 'Maligne'], ['Duveteux', 'Duveteuse'],
  ['Chanceux', 'Chanceuse'], ['Costaud', 'Costaude'], ['Dansant', 'Dansante'], ['Étincelant', 'Étincelante'], ['Joyeux', 'Joyeuse'],
  ['Discret', 'Discrète']];
const FR_B = ['Loutre', 'Panda', 'Gecko', 'Pingouin', 'Renard', 'Koala', 'Castor', 'Hibou', 'Tortue', 'Lama', 'Hérisson', 'Dauphin',
  'Raton', 'Hamster', 'Dragon', 'Yéti'];
const FEMININE = new Set(['Loutre', 'Tortue']);

export const TEXT = {
  en: {
    name: (a, b) => `${NAME_A[a]} ${NAME_B[b]}`,
    themes: THEMES,
    welcomeTo: THEMES.map((t) => `Welcome to the ${t}`),
    teddies: TEDDY_NAMES,
    emotes: EMOTES.map((e) => e.text),
    scares: {
      cozy: ['🙂 Cozy', 'Silly monsters say hello. Nothing makes you jump.'],
      spooky: ['👻 Spooky', 'Windows fly open, things drop from the ceiling. You will jump!'],
      extra: ['😱 Extra spooky', 'More often, closer and darker. Still nobody gets hurt.'],
    },
    refused: {
      creations: 'That is a lot of new labyrinths! Try again in a few minutes.',
      guesses: 'Too many wrong codes. Take a break and try again in ten minutes.',
      code: 'No labyrinth has that code. Check the spelling?',
      key: 'That explorer code does not match this labyrinth.',
      full: 'This labyrinth is full.',
      answer: 'The labyrinth did not answer. Please try again.',
      signin: 'Sign in to Claude in this browser first, then open this page again.',
      nosave: 'This Claude account can open the game but cannot save in it, so it cannot make a labyrinth. Ask a grown-up to sign in with the account that made the game.',
      gone: 'That labyrinth is not there any more.',
      explorer: 'That explorer is not there any more.',
    },
    unreachable: 'Cannot reach the labyrinth. Is the server running?',
    noFamily: 'Cannot reach the saved labyrinths. Is this browser signed in to Claude?',
    noLoad: 'The labyrinth could not load. Try reloading the page.',
    elsewhere: 'This explorer was opened in another window, so it carries on there.',
    joinAs: (n) => `Join as ${n}`,
    playing: 'playing now',
    continue: 'Continue exploring',
    suit: (n) => `Suit colour ${n}`,
    cameIn: (n) => `${n} came in`,
    wentHome: (n) => `${n} went home`,
    foundKey: (s) => `A ${SHAPE_EN[s]} key! It opens every secret door with a ${SHAPE_EN[s]}.`,
    foundParchment: (d) => `A parchment! It drew a new piece to the ${
      ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][d]} on your map.`,
    foundTeddy: (t) => `You found ${TEDDY_NAMES[t]}, a lost teddy!`,
    friendTeddy: (n, t) => `${n} found ${TEDDY_NAMES[t]}!`,
    locked: (s) => `Locked. Somewhere there is a ${SHAPE_EN[s]} key.`,
    says: (n, e) => `${n ?? 'You'}: ${EMOTES[e].text}`,
    ready: (n) => `Ready, ${n}?`,
    keyLabel: (s, have) => `${SHAPE_EN[s]} key: ${have ? 'found' : 'not found yet'}`,
    pressE: 'Press E to open the secret door',
    needKey: (s) => `A ${SHAPE_EN[s]} on the wall... A ${SHAPE_EN[s]} key would open it.`,
    percent: (v) => `${v.toFixed(1)}%`,
    copied: 'Link copied!',
    levels: ['Short', 'Medium', 'Long'],
    shapes: SHAPE_EN,
    dances: ['Jump', 'Spin', 'Wiggle', 'Flip'],
    nextHat: 'Next hat',
    close: 'Close',
    noRoom: 'Too close to a wall for a selfie. Take a few steps!',
    pressPuzzle: 'Press E: the door sings a tune, and you play it back',
    teamHow: 'Team door: one of you stands on the glowing plate, the other runs through!',
    gateOpen: 'The door is open! There is a hat for you behind it.',
    helper: 'I will hold it for you. Run!',
    gotHat: 'A new hat! See it with the selfie button.',
    jumps: ['Easy: jumps fly to the next stone', 'Medium: a ring shows the next stone', 'Hard: no help'],
    surface: 'Back to the labyrinth',
    again: 'Play again',
    courseHow: 'Jump to the other side! Splash? Just try again.',
    courseDone: 'You did it! One more star.',
    pressDive: 'Press E to jump into the picture',
    pressBubble: 'Press E: a bubble carries you to the next safe stone',
    courseKeys: 'Space: jump · H: more or less help · X: back to the labyrinth',
    courseKeysEnd: 'You did it! R: play again · X: back to the labyrinth',
    foundWay: 'A waypoint! Tap it on the big map to come back.',
    warped: 'Whoosh! Here you are.',
    notSaving: 'Your exploration is not being saved! Call a grown-up.',
    scareHint: 'Too scary? Not scary enough? You can change it on the pause card.',
  },
  fr: {
    name: (a, b) => `${FR_B[b]} ${FR_A[a][FEMININE.has(FR_B[b]) ? 1 : 0]}`,
    themes: ['Couloirs jaunes', 'Salles piscine', 'Salles de fête', 'Jardin intérieur', 'Bureau de nuit'],
    welcomeTo: ['Bienvenue dans les Couloirs jaunes', 'Bienvenue dans les Salles piscine', 'Bienvenue dans les Salles de fête',
      'Bienvenue dans le Jardin intérieur', 'Bienvenue dans le Bureau de nuit'],
    teddies: ['Biscuit', 'Flan', 'Gaufre', 'Cornichon', 'Nouille', 'Bille', 'Crêpe', 'Bouton', 'Muffin', 'Poivre', 'Cookie', 'Truffe',
      'Bulle', 'Cacahuète', 'Ziggy', 'Mochi', 'Caramel', 'Radis', 'Bonbon', 'Bretzel', 'Cacao', 'Ravioli', 'Pop-corn', 'Figue'],
    emotes: ['Coucou !', 'Par ici !', 'Regarde ça !', 'Ça fait peur !', 'Ha ha ha !'],
    scares: {
      cozy: ['🙂 Tout doux', 'Des monstres rigolos te disent bonjour. Rien ne te fait sursauter.'],
      spooky: ['👻 Qui fait peur', 'Des fenêtres s’ouvrent d’un coup, des choses tombent du plafond. Tu vas sursauter !'],
      extra: ['😱 Qui fait très peur', 'Plus souvent, plus près, plus sombre. Mais personne ne se fait mal.'],
    },
    refused: {
      creations: 'Ça fait beaucoup de nouveaux labyrinthes ! Réessaie dans quelques minutes.',
      guesses: 'Trop de codes faux. Fais une pause et réessaie dans dix minutes.',
      code: 'Aucun labyrinthe n’a ce code. Tu as bien tout écrit ?',
      key: 'Ce code d’explorateur ne va pas avec ce labyrinthe.',
      full: 'Ce labyrinthe est complet.',
      answer: 'Le labyrinthe n’a pas répondu. Réessaie.',
      signin: 'Connecte-toi d’abord à Claude dans ce navigateur, puis rouvre cette page.',
      nosave: 'Ce compte Claude peut ouvrir le jeu mais pas y enregistrer : impossible de créer un labyrinthe. Demande à un grand de se connecter avec le compte qui a créé le jeu.',
      gone: 'Ce labyrinthe n’existe plus.',
      explorer: 'Cet explorateur n’existe plus.',
    },
    unreachable: 'Impossible de joindre le labyrinthe. Le serveur est-il allumé ?',
    noFamily: 'Impossible de trouver les labyrinthes enregistrés. Ce navigateur est-il connecté à Claude ?',
    noLoad: 'Le labyrinthe n’a pas pu se charger. Recharge la page.',
    elsewhere: 'Cet explorateur a été ouvert dans une autre fenêtre : l’aventure continue là-bas.',
    joinAs: (n) => `Rejoindre : ${n}`,
    playing: 'joue en ce moment',
    continue: 'Continuer à explorer',
    suit: (n) => `Couleur de combinaison ${n}`,
    cameIn: (n) => `${n} arrive !`,
    wentHome: (n) => `${n} rentre à la maison`,
    foundKey: (s) => `Une clé ${SHAPE_FR[s]} ! Elle ouvre toutes les portes secrètes qui ont ${UN[s]} ${SHAPE_FR[s]}.`,
    foundParchment: (d) => `Un parchemin ! Il a dessiné un nouveau morceau de ta carte, ${
      ['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest'][d]}.`,
    foundTeddy: (t) => `Tu as trouvé ${TEXT.fr.teddies[t]}, un doudou perdu !`,
    friendTeddy: (n, t) => `${n} a trouvé ${TEXT.fr.teddies[t]} !`,
    locked: (s) => `C’est fermé. Il y a une clé ${SHAPE_FR[s]} quelque part.`,
    says: (n, e) => `${n ?? 'Toi'} : ${TEXT.fr.emotes[e]}`,
    ready: (n) => `On y va, ${n} ?`,
    keyLabel: (s, have) => `Clé ${SHAPE_FR[s]} : ${have ? 'trouvée' : 'pas encore trouvée'}`,
    pressE: 'Appuie sur E pour ouvrir la porte secrète',
    needKey: (s) => `${UN[s] === 'un' ? 'Un' : 'Une'} ${SHAPE_FR[s]} sur le mur... Il faut une clé ${SHAPE_FR[s]} pour ouvrir.`,
    percent: (v) => `${v.toFixed(1).replace('.', ',')} %`,
    copied: 'Lien copié !',
    levels: ['Court', 'Moyen', 'Long'],
    shapes: SHAPE_FR,
    dances: ['Sauter', 'Tourner', 'Se trémousser', 'Salto'],
    nextHat: 'Chapeau suivant',
    close: 'Fermer',
    noRoom: 'Trop près d’un mur pour un selfie. Fais quelques pas !',
    pressPuzzle: 'Appuie sur E : la porte chante un air, et tu le rejoues',
    teamHow: 'Porte d’équipe : l’un reste sur la plaque lumineuse, l’autre passe en courant !',
    gateOpen: 'La porte est ouverte ! Il y a un chapeau pour toi derrière.',
    helper: 'Je la tiens pour toi. Cours !',
    gotHat: 'Un nouveau chapeau ! Regarde-le avec le bouton selfie.',
    jumps: ['Facile : les sauts volent jusqu’à la pierre suivante', 'Moyen : un cercle montre la pierre suivante', 'Difficile : sans aide'],
    surface: 'Retour au labyrinthe',
    again: 'Rejouer',
    courseHow: 'Saute jusqu’à l’autre côté ! Plouf ? Essaie encore.',
    courseDone: 'Bravo, tu as réussi ! Une étoile de plus.',
    pressDive: 'Appuie sur E pour sauter dans le tableau',
    pressBubble: 'Appuie sur E : une bulle te porte jusqu’à la prochaine pierre',
    courseKeys: 'Espace : sauter · H : plus ou moins d’aide · X : retour au labyrinthe',
    courseKeysEnd: 'Bravo ! R : rejouer · X : retour au labyrinthe',
    foundWay: 'Un point de passage ! Touche-le sur la carte pour revenir.',
    warped: 'Zou ! C’est ici !',
    notSaving: 'Ton exploration n’est pas enregistrée ! Appelle un grand.',
    scareHint: 'Ça fait trop peur ? Pas assez ? Tu peux changer avec le bouton pause.',
  },
};

// French for the fixed text of index.html, by data-t; the page itself holds the English.
export const PAGE_FR = {
  title: 'Labyrinthe <span>Backrooms</span>',
  tagline: 'Un immense labyrinthe qui bourdonne, un peu fou. Des surprises surgissent. Rien ne mord.',
  youAre: 'Tu es',
  reroll: '🎲 Un autre nom',
  howSpooky: 'Ça doit faire peur ?',
  create: '▶ Nouveau labyrinthe',
  code: '👫 Rejoins tes amis avec leur code',
  join: 'Rejoindre',
  another: 'Continuer depuis un autre appareil',
  worldCode: 'Code du labyrinthe',
  playerCode: 'Ton code d’explorateur',
  resume: 'Continuer',
  explore: '▶ Explorer',
  thumbs: 'Le pouce gauche fait marcher, et courir si tu pousses plus loin. Le pouce droit fait regarder autour de toi.',
  wasd: '<kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> marcher (W A S D sur un clavier QWERTY)',
  arrows: '<kbd>↑</kbd><kbd>↓</kbd> marcher &nbsp; <kbd>←</kbd><kbd>→</kbd> tourner, sans souris',
  others: '<kbd>Maj</kbd> courir &nbsp; <kbd>Espace</kbd> sauter &nbsp; <kbd>E</kbd> ou clic : porte secrète',
  invite: '👫 Tes amis peuvent te rejoindre avec',
  share: 'Envoyer le lien à un ami',
  saved: 'Tout est enregistré tout seul, tout le temps.',
  notSaved: '⚠️ Ton exploration n’est pas enregistrée. Ce compte Claude peut seulement regarder le jeu, ou il n’y a plus d’internet. Demande à un grand de se connecter avec le compte qui a créé le jeu.',
  notSavedLabel: 'Pas enregistré',
  grownUps: 'Pour les grands : continuer sur un autre appareil',
  grownUpsHow: 'Sur la page de départ de l’autre appareil, choisissez « Continuer depuis un autre appareil », puis tapez le code du labyrinthe et ce code d’explorateur. Gardez-le pour vous :',
  leave: 'Quitter le labyrinthe',
  lights: 'Les lumières se sont éteintes une seconde...',
  wayBack: 'On cherche le chemin du retour. Ton exploration est enregistrée.',
  mapHow: '👆 Touche une image pour y aller d’un coup. Il y en a d’autres à trouver dans le labyrinthe !',
  back: 'Retour au labyrinthe',
  help: '<kbd>1</kbd>–<kbd>5</kbd> parler &nbsp; <kbd>M</kbd> carte &nbsp; <kbd>C</kbd> selfie &nbsp; <kbd>Échap</kbd> pause',
  // Labels for screen readers
  view: 'Le labyrinthe vu par tes yeux',
  openMap: 'Ouvrir la grande carte',
  pause: 'Pause',
  jump: 'Sauter',
  talk: 'Parler aux amis',
  use: 'Ouvrir la porte secrète',
  selfie: 'Selfie et danse',
  courseBar: 'Parcours de sauts',
  closeIt: 'Fermer',
  again: 'Réécouter l’air',
  tuneLength: 'L’air est long comment ?',
  colours: 'Couleur de combinaison',
  sound: 'Son',
};

// French keeps a space, one that never breaks a line, before ! ? : ; % and inside « ».
const spaced = (v) => {
  if (typeof v === 'string') return v.replace(/ ([!?:;%»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  if (typeof v === 'function') return (...a) => spaced(v(...a));
  if (Array.isArray(v)) return v.map(spaced);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spaced(x)]));
};
TEXT.fr = spaced(TEXT.fr);
Object.assign(PAGE_FR, spaced(PAGE_FR));

export const t = () => TEXT[lang];
export const playerName = (look) => t().name(look.a, look.b);
