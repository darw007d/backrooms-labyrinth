// The picture puzzle on a puzzle door: the door sings a tune in shapes, and you sing it back.
// No reading, no counting, no clock. Each player picks how long the tune is, for themselves.
import { SHAPE_COLORS, drawShape } from './shapes.js';
import { sounds } from './audio.js';

export const LEVELS = [{ icon: '🐣', notes: 3 }, { icon: '🦊', notes: 4 }, { icon: '🐉', notes: 6 }];
const HELP_AFTER = 2; // wrong tries before the little ghost points at the next shape

const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

export class Puzzle {
  // `onDone(solved)` is called once, when the puzzle is solved or put away.
  constructor(root, { level, onLevel }) {
    this.root = root;
    this.level = level;
    this.onLevel = onLevel;
    this.run = 0; // counts up to stop whatever is still playing
    const $ = (s) => root.querySelector(s);
    this.dots = $('.dots');
    this.helper = $('.helper');
    this.pads = SHAPE_COLORS.map((color, i) => {
      const b = document.createElement('button'), c = document.createElement('canvas');
      b.type = 'button';
      b.style.setProperty('--pad', color);
      c.width = c.height = 200;
      drawShape(c.getContext('2d'), i, 100, 100, 66);
      b.append(c);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.press(i); });
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.press(i); } });
      $('.pads').append(b);
      return b;
    });
    this.levels = LEVELS.map(({ icon }, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.append(icon, document.createElement('small'));
      b.onclick = () => { this.level = i; onLevel(i); this.fresh(); };
      $('.levels').append(b);
      return b;
    });
    $('.again').onclick = () => { if (this.open) this.sing(); };
    $('.close').onclick = () => this.close(false);
  }

  get open() { return !this.root.hidden; }

  say({ levels, shapes }) {
    this.levels.forEach((b, i) => { b.lastChild.textContent = levels[i]; });
    this.pads.forEach((b, i) => b.setAttribute('aria-label', shapes[i]));
  }

  start(onDone) {
    this.onDone = onDone;
    this.root.hidden = false;
    this.fresh();
  }

  close(solved) {
    if (!this.open) return;
    this.cancel();
    this.onDone(solved);
  }

  // Put it away without a word.
  cancel() {
    this.run++;
    this.root.hidden = true;
  }

  fresh() {
    const tune = [];
    while (tune.length < LEVELS[this.level].notes) {
      const n = Math.floor(Math.random() * 4);
      if (n !== tune.at(-1)) tune.push(n); // never the same twice in a row: that looks like one
    }
    this.tune = tune;
    this.wrong = 0;
    this.levels.forEach((b, i) => b.setAttribute('aria-pressed', i === this.level));
    this.sing();
  }

  draw() {
    this.dots.replaceChildren(...this.tune.map((_, i) => {
      const d = document.createElement('i');
      d.className = i < this.at ? 'on' : '';
      return d;
    }));
    const help = this.listening && this.wrong >= HELP_AFTER;
    this.helper.hidden = !help;
    this.pads.forEach((b, i) => b.classList.toggle('hint', help && i === this.tune[this.at]));
    this.root.classList.toggle('singing', !this.listening);
  }

  light(i, ms = 380) {
    sounds.pad(i);
    this.pads[i].classList.add('lit');
    setTimeout(() => this.pads[i].classList.remove('lit'), ms);
  }

  async sing() {
    const run = ++this.run;
    this.at = 0;
    this.listening = false;
    this.draw();
    await wait(700);
    for (const n of this.tune) {
      if (run !== this.run) return;
      this.light(n);
      await wait(this.level === 2 ? 520 : 680);
    }
    if (run !== this.run) return;
    this.listening = true;
    this.draw();
  }

  async press(i) {
    if (!this.listening) return;
    this.light(i, 220);
    if (i !== this.tune[this.at]) {
      // The same tune again. Nothing is lost.
      this.wrong++;
      this.listening = false;
      const run = ++this.run;
      this.root.classList.add('oops');
      await wait(250);
      sounds.oops();
      await wait(350);
      this.root.classList.remove('oops');
      if (run === this.run) this.sing();
      return;
    }
    this.at++;
    this.draw();
    if (this.at < this.tune.length) return;
    this.listening = false;
    const run = ++this.run;
    await wait(450);
    if (run === this.run) { sounds.found(); this.close(true); }
  }
}
