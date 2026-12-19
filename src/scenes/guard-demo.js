// The skinned guard in the test room, driven the way the brain (ai/guard-brain.js drive()) drives a body:
// patrol, stand and look, level the spear, run, jab, sweep, take a blow, the drum, a takedown. Each runs for
// a few seconds; "Next guard action" skips on. window.__game.scene.demo.go('jab') holds one for looking.
import { SkinnedGuardBody, loadSkinnedGuard } from '../body/skinned-body.js';
import { FIGHT } from '../ai/guard-brain.js';
import { damp, smoothstep, angleDiff, clamp } from '../utils.js';

// [name, seconds]
const STEPS = [['patrol', 9], ['stand', 4], ['alert', 3], ['run', 6], ['jab', 4], ['sweep', 5], ['hit', 4], ['drum', 4], ['takedown', 8]];
const R = 1.5, CX = 0.4, CZ = 0.3; // the walking circle

export class GuardDemo {
  static async load(scene) {
    const files = await loadSkinnedGuard();
    return new GuardDemo(scene, files);
  }

  constructor(scene, files) {
    const g = scene.game;
    this.scene = scene;
    this.body = new SkinnedGuardBody(scene.scene, g.T, g.S, { files, indicator: true, cone: { range: 4, fov: 1 } });
    this.angle = Math.PI / 2;
    this.body.pos.set(CX, 0, CZ + R);
    this.hold = null;
    this.i = 0; this.t = 0;
  }

  get name() { return this.hold ?? STEPS[this.i][0]; }
  next() { this.hold = null; this.i = (this.i + 1) % STEPS.length; this.t = 0; this.restart(); }
  /** Stay on one step; go() lets the round run again. */
  go(name = null) { this.hold = name; this.i = Math.max(0, STEPS.findIndex((s) => s[0] === name)); this.t = 0; this.restart(); }

  restart() {
    const B = this.body, { x, z } = B.pos, yaw = B.yaw;
    B.reset();
    B.pos.set(x, 0, z); B.yaw = yaw;
  }

  update(dt, clock) {
    const B = this.body, step = this.name;
    this.t += dt;
    if (!this.hold && this.t > STEPS[this.i][1]) this.next();
    const t = this.t, player = this.scene.game.player.pos;
    const toPlayer = Math.atan2(player.x - B.pos.x, player.z - B.pos.z);

    let speed = 0, wantYaw = toPlayer;
    if (step === 'patrol' || step === 'run') {
      speed = step === 'run' ? 3 : 1.25;
      this.angle += (speed * dt) / R;
      const px = CX + Math.cos(this.angle) * R, pz = CZ + Math.sin(this.angle) * R;
      wantYaw = Math.atan2(px - B.pos.x, pz - B.pos.z);
      B.pos.x = damp(B.pos.x, px, 6, dt); B.pos.z = damp(B.pos.z, pz, 6, dt);
    }
    const turn = clamp(angleDiff(B.yaw, wantYaw), -5 * dt, 5 * dt);
    B.yaw += turn;
    const turnRate = damp(B.turnRate, turn / Math.max(dt, 1e-4), 8, dt);
    B.setLocomotion(speed, turnRate, dt, 0.68);
    B.lookAt(step === 'stand' || step === 'alert' ? player : null, { idle: step === 'patrol' ? Math.sin(clock * 0.4) * 0.25 : 0, rate: 5, dt });
    const armed = step === 'alert' || step === 'run' || step === 'jab' || step === 'sweep' || step === 'hit';
    B.alertPose = damp(B.alertPose, armed ? 1 : 0, 5, dt);
    B.setStance(step === 'takedown' ? 'down' : step === 'jab' || step === 'sweep' || step === 'hit' ? 'fight' : armed ? 'alert' : 'calm');

    if (step === 'jab' || step === 'sweep') {
      // windup, thrust, recover, a short wait, again
      const sw = step === 'sweep';
      const phases = [['windup', sw ? FIGHT.sweepWindup : FIGHT.windup], ['thrust', sw ? FIGHT.sweepSwing : FIGHT.thrust], ['recover', sw ? FIGHT.sweepRecover : FIGHT.recover]];
      let at = t % (phases.reduce((s, p) => s + p[1], 0) + 0.8), done = true;
      for (const [ph, dur] of phases) {
        if (at < dur) { B.play(`${step}.${ph}`, { t: at, dur }); done = false; break; }
        at -= dur;
      }
      if (done) B.play('ready');
    } else if (step === 'hit') {
      const n = Math.floor(t / 1.3);
      if (t < dt * 1.5) this.blows = -1;
      if (n !== this.blows) { this.blows = n; B.play('hit', { reel: 1, lift: 1.6 }); }
      B.play('flinch');
    } else if (step === 'drum') B.play('drum');
    else B.play('ready');

    // the takedown: held and going limp, down, then up again (the brain plays it backwards too)
    B.takedownT = step === 'takedown' ? (t < 5 ? Math.min(1, t / 3) : 1 - 0.54 * smoothstep(5, 8, t)) : 0;
    if (B.takedownT > 0.11 && !B.spearDropped) B.dropSpear(); // as the brain does
    B.updateSpearFall(dt);
    B.animate(dt, clock);
    B.updateIndicator(step === 'takedown' ? 'takedown' : armed || step === 'drum' ? 'alert' : step === 'stand' ? 'suspicious' : 'calm', step === 'stand' ? 0.6 : armed ? 1 : 0);
  }
}
