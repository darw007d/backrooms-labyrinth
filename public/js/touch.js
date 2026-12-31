// Touch controls, laid out like the ones kids know from Roblox on a tablet:
// thumbstick on the left, drag anywhere else to look, jump button on the right.
const REACH = 56; // pixels from the middle of the stick to its edge

export class Touch {
  constructor(surface, { onLook, active }) {
    this.x = 0; this.y = 0; // stick, -1..1, y forward
    this.run = false;
    this.stick = null;
    this.look = null;
    this.base = document.getElementById('stick');
    this.knob = this.base.firstElementChild;

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !active()) return;
      // Fingers are tracked one by one, so walking, looking and jumping work together.
      if (e.clientX < innerWidth * 0.45 && !this.stick) {
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
        this.base.style.left = `${e.clientX}px`;
        this.base.style.top = `${e.clientY}px`;
        this.base.classList.add('held');
      } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick?.id) {
        const dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y;
        const d = Math.hypot(dx, dy), k = d > REACH ? REACH / d : 1;
        this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
        const dead = d < 9;
        this.x = dead ? 0 : (dx * k) / REACH;
        this.y = dead ? 0 : (-dy * k) / REACH;
        this.run = d > REACH * 1.25; // push past the edge to run
        this.base.classList.toggle('run', this.run);
      } else if (e.pointerId === this.look?.id) {
        onLook(e.clientX - this.look.x, e.clientY - this.look.y);
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const up = (e) => {
      if (e.pointerId === this.stick?.id) this.release();
      if (e.pointerId === this.look?.id) this.look = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);

    // Safari ignores the viewport's zoom settings, so stop its gestures here too.
    for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('.screen')) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, output')) e.preventDefault(); });
  }

  release() {
    this.stick = null;
    this.x = this.y = 0;
    this.run = false;
    this.knob.style.transform = '';
    this.base.classList.remove('held', 'run');
    this.base.style.left = this.base.style.top = '';
  }

  reset() { this.release(); this.look = null; }
}
