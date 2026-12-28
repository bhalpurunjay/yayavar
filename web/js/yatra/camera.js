// Orbit camera over the relief: inertial gestures (mouse, touch, trackpad), zoom-to-cursor, eased fly-to and path following.
import { EXAG, DEG, clamp, lerp, smoothstep } from './geo.js';

const BASE_TAN = Math.tan(17 * DEG);
/** Vertical half-angle tangent, widened for portrait screens so the view is not a narrow slit. */
export const tanFovY = (aspect) => (aspect >= 1.2 ? BASE_TAN : Math.min(0.52, (BASE_TAN * 1.2) / Math.max(aspect, 0.62)));
export const LIMITS = { minDist: 7, maxDist: 2600, minPitch: 9 * DEG, maxPitch: 82 * DEG };

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mixAngle = (a, b, t) => a + wrap(b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

function perspective(aspect, near, far, shift) {
  const f = 1 / tanFovY(aspect);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[8] = -shift[0];
  m[9] = -shift[1];
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** van Wijk & Nuij smooth zoom-and-pan between two views (width ~ camera distance). */
function zoomPan(x0, z0, w0, x1, z1, w1) {
  const rho = 1.3, rho2 = rho * rho, rho4 = rho2 * rho2;
  const dx = x1 - x0, dz = z1 - z0, d2 = dx * dx + dz * dz;
  if (d2 < 1e-6) {
    const S = Math.log(w1 / w0) / rho;
    return { S: Math.abs(S), at: (t) => [x0 + dx * t, z0 + dz * t, w0 * Math.exp(rho * t * S)] };
  }
  const d = Math.sqrt(d2);
  const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d);
  const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const S = (r1 - r0) / rho;
  return {
    S: Math.abs(S),
    at: (t) => {
      const s = t * S;
      const u = (w0 / (rho2 * d)) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0));
      return [x0 + u * dx, z0 + u * dz, (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0)];
    },
  };
}

/**
 * @param {any} canvas
 * @param {{ surfaces?: any[], minDist?: number, onUserInput?: (kind: string) => void, onPick?: (x: number, y: number, event: PointerEvent) => void }} [options]
 */
export function createCamera(canvas, { surfaces = [], minDist = LIMITS.minDist, onUserInput, onPick } = {}) {
  const limits = { ...LIMITS, minDist };
  let terrain = null;
  const view = { x: 0, z: 0, dist: 1000, yaw: 0, pitch: 48 * DEG };
  const goal = { ...view };
  const vel = { yaw: 0, pitch: 0, x: 0, z: 0 };
  let ty = 0, effPitch = view.pitch;
  let anim = null;
  let shift = [0, 0], shiftGoal = [0, 0];
  let frame = null;
  let spin = 0;
  let walk = null;

  const size = () => [canvas.clientWidth || 1, canvas.clientHeight || 1];
  const ground = (x, z) => (terrain ? (terrain.heightAt(x, z) * EXAG) / 1000 : 0);

  function clampGoal() {
    goal.dist = clamp(goal.dist, limits.minDist, limits.maxDist);
    goal.pitch = clamp(goal.pitch, LIMITS.minPitch, LIMITS.maxPitch);
    if (terrain) {
      const { proj } = terrain;
      goal.x = clamp(goal.x, proj.minX + 40, -proj.minX - 40);
      goal.z = clamp(goal.z, proj.minZ + 40, -proj.minZ - 40);
    }
  }

  /** Smallest pitch that keeps the camera (and its sight line) clear of the terrain. */
  function clearPitch(x, z, y, dist, yaw, pitch) {
    let p = pitch;
    for (let k = 0; k < 40 && p < LIMITS.maxPitch; k++) {
      const hx = -Math.sin(yaw) * Math.cos(p) * dist, hz = Math.cos(yaw) * Math.cos(p) * dist;
      const hy = Math.sin(p) * dist;
      let clear = y + hy > ground(x + hx, z + hz) + 0.35 + dist * 0.025;
      for (const t of [0.12, 0.25, 0.42, 0.62, 0.82]) {
        if (!clear) break;
        clear = y + hy * t + 0.12 > ground(x + hx * t, z + hz * t);
      }
      if (clear) break;
      p += 0.025;
    }
    return Math.min(p, LIMITS.maxPitch);
  }

  /* ---------- animation ---------- */

  /**
   * @param {any} to
   * @param {{ duration?: number, onDone?: () => void, instant?: boolean }} [options]
   */
  function flyTo(to, { duration, onDone, instant } = {}) {
    const target = {
      x: to.x ?? goal.x, z: to.z ?? goal.z,
      dist: clamp(to.dist ?? goal.dist, limits.minDist, limits.maxDist),
      yaw: to.yaw ?? view.yaw,
      pitch: clamp(to.pitch ?? view.pitch, LIMITS.minPitch, LIMITS.maxPitch),
    };
    vel.yaw = vel.pitch = vel.x = vel.z = 0;
    if (instant) {
      Object.assign(view, target);
      Object.assign(goal, target);
      ty = ground(target.x, target.z);
      effPitch = target.pitch;
      anim = null;
      onDone?.();
      return;
    }
    const from = { ...view, ty, pitch: effPitch };
    const path = zoomPan(from.x, from.z, from.dist, target.x, target.z, target.dist);
    const ms = duration ?? clamp(path.S * 900 + 900, 1500, 4600);
    const endTy = ground(target.x, target.z);
    anim = {
      start: performance.now(),
      ms,
      onDone,
      at(t) {
        const s = sine(t);
        const [x, z, dist] = path.at(ease(t) * 0.5 + s * 0.5);
        return {
          x, z, dist,
          yaw: mixAngle(from.yaw, target.yaw, ease(t)),
          pitch: lerp(from.pitch, target.pitch, ease(t)),
          ty: lerp(from.ty, endTy, ease(t)),
        };
      },
    };
    Object.assign(goal, target);
  }

  /**
   * Fly along a polyline [[x, z], ...] from its start to its end, looking ahead.
   * @param {number[][]} points
   * @param {any} to
   * @param {{ duration?: number, onDone?: () => void }} [options]
   */
  function followPath(points, to, { duration, onDone } = {}) {
    const acc = [0];
    for (let i = 1; i < points.length; i++) acc.push(acc[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const length = acc[acc.length - 1] || 1;
    const along = (d) => {
      const u = clamp(d, 0, length);
      let lo = 0, hi = acc.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (acc[mid] <= u) lo = mid;
        else hi = mid;
      }
      const t = (u - acc[lo]) / (acc[hi] - acc[lo] || 1);
      return [lerp(points[lo][0], points[hi][0], t), lerp(points[lo][1], points[hi][1], t)];
    };
    const from = { ...view, pitch: effPitch };
    const span = Math.max(4, length * 0.14);
    const smoothPoint = (s) => {
      const d = s * length, w = span * Math.min(1, Math.min(s, 1 - s) * 6);
      let x = 0, z = 0;
      for (let k = -3; k <= 3; k++) {
        const p = along(d + (k / 3) * w);
        x += p[0];
        z += p[1];
      }
      return [x / 7, z / 7];
    };
    const heading = (s) => {
      const d = s * length;
      const a = along(d - span), b = along(d + span * 1.6);
      return Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    };
    const cruise = clamp(length * 0.55, 14, 90);
    const ms = duration ?? clamp(length * 55 + 2600, 3200, 8500);
    anim = {
      start: performance.now(),
      ms,
      onDone,
      walking: true,
      at(t) {
        const s = sine(t) * 0.35 + ease(t) * 0.65;
        walk = s;
        const [px, pz] = smoothPoint(s);
        const [sx, sz] = [points[0][0], points[0][1]];
        const blendIn = smoothstep(0, 0.18, s);
        const offX = (from.x - sx) * (1 - blendIn), offZ = (from.z - sz) * (1 - blendIn);
        const lift = Math.sin(Math.PI * s);
        const base = lerp(from.dist, to.dist, smoothstep(0.1, 0.9, s));
        const yawPath = mixAngle(heading(s), to.yaw, smoothstep(0.62, 0.98, s));
        const end = points[points.length - 1];
        const x = px + offX + (to.x - end[0]) * smoothstep(0.8, 1, s);
        const z = pz + offZ + (to.z - end[1]) * smoothstep(0.8, 1, s);
        return {
          x, z,
          dist: lerp(base, Math.max(base, cruise), Math.pow(lift, 0.8)),
          yaw: mixAngle(from.yaw, yawPath, smoothstep(0, 0.32, s)),
          pitch: lerp(lerp(from.pitch, to.pitch, s), Math.max(to.pitch, 30 * DEG), Math.pow(lift, 1.5)),
          ty: ground(x, z),
        };
      },
    };
    Object.assign(goal, to);
  }

  const stop = () => {
    if (!anim) return;
    Object.assign(goal, view);
    anim = null;
  };

  /* ---------- per frame ---------- */

  function update(now, dt, aspect) {
    let moving = false;
    if (anim) {
      moving = true;
      const t = clamp((now - anim.start) / anim.ms, 0, 1);
      const state = anim.at(t);
      Object.assign(view, { x: state.x, z: state.z, dist: state.dist, yaw: state.yaw, pitch: state.pitch });
      ty += (state.ty - ty) * (1 - Math.exp(-dt * 9));
      if (t >= 1) {
        const done = anim.onDone;
        Object.assign(goal, view);
        anim = null;
        done?.();
      }
    } else {
      if (spin) goal.yaw += spin * dt;
      const decay = Math.exp(-dt * 4.2);
      if (Math.abs(vel.yaw) + Math.abs(vel.pitch) > 0.01 || Math.abs(vel.x) + Math.abs(vel.z) > goal.dist * 0.01) {
        goal.yaw += vel.yaw * dt;
        goal.pitch += vel.pitch * dt;
        goal.x += vel.x * dt;
        goal.z += vel.z * dt;
      }
      vel.yaw *= decay;
      vel.pitch *= decay;
      vel.x *= decay;
      vel.z *= decay;
      clampGoal();
      const k = 1 - Math.exp(-dt * 13);
      // A slow cinematic orbit is not "motion": it may render at the calm idle rate.
      const yawGap = Math.max(0, Math.abs(wrap(goal.yaw - view.yaw)) - Math.abs(spin) * 0.2);
      const delta = Math.abs(goal.x - view.x) / view.dist + Math.abs(goal.z - view.z) / view.dist
        + Math.abs(Math.log(goal.dist / view.dist)) + yawGap + Math.abs(goal.pitch - view.pitch);
      if (delta > 2e-4) moving = true;
      if (moving || spin) {
        view.x += (goal.x - view.x) * k;
        view.z += (goal.z - view.z) * k;
        view.dist = Math.exp(lerp(Math.log(view.dist), Math.log(goal.dist), k));
        view.yaw = mixAngle(view.yaw, goal.yaw, k);
        view.pitch += (goal.pitch - view.pitch) * k;
      }
      const g = ground(view.x, view.z);
      const next = ty + (g - ty) * (1 - Math.exp(-dt * 6));
      if (Math.abs(next - ty) > view.dist * 1e-4) moving = true;
      ty = next;
    }

    const need = clearPitch(view.x, view.z, ty, view.dist, view.yaw, view.pitch);
    const rate = need > effPitch ? 10 : 2.5;
    const nextPitch = effPitch + (need - effPitch) * (1 - Math.exp(-dt * rate));
    if (Math.abs(nextPitch - effPitch) > 5e-4) moving = true;
    effPitch = nextPitch;

    const sk = 1 - Math.exp(-dt * 5);
    if (Math.abs(shiftGoal[0] - shift[0]) + Math.abs(shiftGoal[1] - shift[1]) > 1e-4) {
      shift = [shift[0] + (shiftGoal[0] - shift[0]) * sk, shift[1] + (shiftGoal[1] - shift[1]) * sk];
      moving = true;
    }

    const cp = Math.cos(effPitch), sp = Math.sin(effPitch), cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const pos = [view.x - sy * cp * view.dist, ty + sp * view.dist, view.z + cy * cp * view.dist];
    const fwd = [sy * cp, -sp, -cy * cp];
    const right = [cy, 0, sy];
    const up = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0],
    ];
    const v = new Float32Array([
      right[0], up[0], -fwd[0], 0,
      right[1], up[1], -fwd[1], 0,
      right[2], up[2], -fwd[2], 0,
      -(right[0] * pos[0] + right[1] * pos[1] + right[2] * pos[2]),
      -(up[0] * pos[0] + up[1] * pos[1] + up[2] * pos[2]),
      fwd[0] * pos[0] + fwd[1] * pos[1] + fwd[2] * pos[2], 1,
    ]);
    const near = Math.max(0.02, view.dist * 0.02);
    const far = view.dist * 4 + 2400;
    const viewProj = multiply(perspective(aspect, near, far, shift), v);
    const tanY = tanFovY(aspect);
    frame = { viewProj, pos, fwd, right, up, tan: [tanY * aspect, tanY], shift: [...shift], viewDist: view.dist, target: [view.x, ty, view.z], yaw: view.yaw, pitch: effPitch };
    return { frame, moving };
  }

  /* ---------- picking ---------- */

  function rayAt(px, py) {
    if (!frame) return null;
    const [w, h] = size();
    const nx = (px / w) * 2 - 1 - frame.shift[0], ny = 1 - (py / h) * 2 - frame.shift[1];
    const d = frame.fwd.map((f, i) => f + frame.right[i] * nx * frame.tan[0] + frame.up[i] * ny * frame.tan[1]);
    const l = Math.hypot(...d);
    return d.map((c) => c / l);
  }

  function pick(px, py) {
    const d = rayAt(px, py);
    if (!d || !terrain) return null;
    const o = frame.pos;
    let t = 0.05, prev = 0;
    const far = view.dist * 6 + 900;
    while (t < far) {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
      const gap = y - ground(x, z);
      if (gap < 0) {
        let a = prev, b = t;
        for (let i = 0; i < 14; i++) {
          const m = (a + b) / 2;
          if (o[1] + d[1] * m < ground(o[0] + d[0] * m, o[2] + d[2] * m)) b = m;
          else a = m;
        }
        return [o[0] + d[0] * b, o[2] + d[2] * b];
      }
      prev = t;
      t += Math.max(gap * 0.5, t * 0.01 + 0.05);
      if (y > 40 && d[1] >= 0) break;
    }
    return null;
  }

  /** Projects a world point to CSS pixels (null when behind the camera). */
  function project(x, y, z) {
    if (!frame) return null;
    const m = frame.viewProj;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return null;
    const [cw, ch] = size();
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * cw,
      (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * ch,
      w,
    ];
  }

  /* ---------- input ---------- */

  function zoomAt(factor, px, py) {
    stop();
    const next = clamp(goal.dist * factor, limits.minDist, limits.maxDist);
    const f = next / goal.dist;
    const p = px == null ? null : pick(px, py);
    if (p) {
      goal.x = p[0] + (goal.x - p[0]) * f;
      goal.z = p[1] + (goal.z - p[1]) * f;
    }
    goal.dist = next;
    clampGoal();
  }

  function pan(dx, dy) {
    const [w, h] = size();
    const wpp = (2 * view.dist * tanFovY(w / h)) / h;
    const s = Math.sin(view.yaw), c = Math.cos(view.yaw);
    const fwdAmount = (dy * wpp) / Math.max(0.35, Math.sin(effPitch));
    goal.x += -c * dx * wpp + s * fwdAmount;
    goal.z += -s * dx * wpp - c * fwdAmount;
  }

  const pointers = new Map();
  let gesture = null;
  let lastTap = null;
  let lastPointer = 'mouse';
  const local = (e) => {
    const rect = canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  function approach(px, py) {
    const p = pick(px, py);
    if (p) flyTo({ x: p[0], z: p[1], dist: Math.max(12, view.dist * 0.42), pitch: Math.min(view.pitch, 36 * DEG) });
  }

  /** Starts a drag; `onTap` replaces the default tap when the pointer barely moves (used by labels). */
  function onDown(e, onTap) {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    lastPointer = e.pointerType;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stop();
    spin = 0;
    vel.yaw = vel.pitch = vel.x = vel.z = 0;
    if (gesture && pointers.size > 1) {
      gesture.multi = true;
      gesture.onTap = null;
    } else {
      gesture = {
        mode: e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey ? 'pan' : 'orbit',
        moved: 0,
        multi: false,
        slop: e.pointerType === 'mouse' ? 5 : 12,
        onTap,
        last: performance.now(),
        v: { yaw: 0, pitch: 0, x: 0, z: 0 },
      };
    }
    onUserInput?.('down');
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p || !gesture) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pointers.size >= 2) {
      const [first, second] = [...pointers.entries()];
      const at = (entry) => (entry[0] === e.pointerId ? { x: e.clientX, y: e.clientY } : entry[1]);
      const before = Math.hypot(first[1].x - second[1].x, first[1].y - second[1].y);
      const a = at(first), b = at(second);
      const after = Math.hypot(a.x - b.x, a.y - b.y);
      if (before > 0 && after > 0) {
        const rect = canvas.getBoundingClientRect();
        zoomAt(before / after, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        const turn = wrap(Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(second[1].y - first[1].y, second[1].x - first[1].x));
        goal.yaw -= turn;
      }
      pan(dx / 2, dy / 2);
    } else {
      const now = performance.now();
      const dt = Math.max(8, now - gesture.last) / 1000;
      gesture.last = now;
      gesture.moved += Math.abs(dx) + Math.abs(dy);
      if (gesture.moved <= gesture.slop) {
        p.x = e.clientX;
        p.y = e.clientY;
        return;
      }
      const before = { ...goal };
      if (gesture.mode === 'orbit') {
        goal.yaw += dx * 0.0045;
        goal.pitch += dy * 0.0036;
      } else pan(dx, dy);
      clampGoal();
      gesture.v = {
        yaw: wrap(goal.yaw - before.yaw) / dt, pitch: (goal.pitch - before.pitch) / dt,
        x: (goal.x - before.x) / dt, z: (goal.z - before.z) / dt,
      };
    }
    p.x = e.clientX;
    p.y = e.clientY;
    onUserInput?.('move');
  }

  function onUp(e) {
    if (!pointers.delete(e.pointerId) || !gesture || pointers.size) return;
    const tapped = !gesture.multi && gesture.moved <= gesture.slop && e.type === 'pointerup';
    if (!tapped && performance.now() - gesture.last < 90) {
      vel.yaw = clamp(gesture.v.yaw, -2, 2) * 0.8;
      vel.pitch = clamp(gesture.v.pitch, -1, 1) * 0.6;
      vel.x = gesture.v.x * 0.8;
      vel.z = gesture.v.z * 0.8;
    }
    const { onTap } = gesture;
    gesture = null;
    if (!tapped) return;
    if (onTap) {
      onTap();
      return;
    }
    const [px, py] = local(e);
    const now = performance.now();
    if (e.pointerType !== 'mouse' && lastTap && now - lastTap.t < 340 && Math.hypot(px - lastTap.x, py - lastTap.y) < 36) {
      lastTap = null;
      approach(px, py);
      onUserInput?.('wheel');
      return;
    }
    lastTap = { t: now, x: px, y: py };
    onPick?.(px, py, e);
  }

  function onWheel(e) {
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const [px, py] = local(e);
    // Trackpad pinch arrives as ctrl + wheel with small deltas.
    zoomAt(Math.exp(clamp(delta, -300, 300) * (e.ctrlKey ? 0.01 : 0.0012)), px, py);
    onUserInput?.('wheel');
  }

  function onDouble(e) {
    if (lastPointer !== 'mouse') return;
    approach(...local(e));
    onUserInput?.('wheel');
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus({ preventScroll: true });
    onDown(e);
  });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('dblclick', onDouble);
  for (const surface of [canvas, ...surfaces]) {
    surface.addEventListener('wheel', onWheel, { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    // Safari reports macOS trackpad pinch and rotate as gesture events (touch pinches use pointers above).
    let scale = 1, rotation = 0;
    surface.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      scale = e.scale || 1;
      rotation = e.rotation || 0;
    });
    surface.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      if (pointers.size || !e.scale) return;
      zoomAt(scale / e.scale, ...local(e));
      goal.yaw -= ((e.rotation - rotation) * Math.PI) / 180;
      scale = e.scale;
      rotation = e.rotation;
      onUserInput?.('wheel');
    });
  }

  return {
    view,
    grab: onDown,
    get animating() { return !!anim; },
    get spinning() { return spin !== 0 && !anim; },
    /** Progress (0..1) along the polyline being followed, or null. */
    get walk() { return anim?.walking ? walk : null; },
    get frame() { return frame; },
    setTerrain(t) {
      terrain = t;
      ty = ground(view.x, view.z);
    },
    setShift(x, y) { shiftGoal = [x, y]; },
    snapShift() { shift = [...shiftGoal]; },
    setSpin(rate) { spin = rate; },
    flyTo,
    followPath,
    stop,
    update,
    project,
    pick,
    zoomBy(factor) {
      stop();
      flyTo({ dist: goal.dist * factor }, { duration: 450 });
    },
    nudge({ yaw = 0, pitch = 0, panX = 0, panY = 0 }) {
      stop();
      spin = 0;
      goal.yaw += yaw;
      goal.pitch += pitch;
      if (panX || panY) pan(panX, panY);
      clampGoal();
    },
    /** Picks a flattering heading for a place: high ground beyond it, clear sight line. */
    bestYaw(x, z, dist, pitch) {
      const h0 = ground(x, z);
      let best = 0, bestScore = -1e9;
      for (let k = 0; k < 24; k++) {
        const yaw = (k / 24) * Math.PI * 2;
        const fx = Math.sin(yaw), fz = -Math.cos(yaw);
        let backdrop = 0;
        for (const side of [-0.45, 0, 0.45]) {
          const sx = Math.sin(yaw + side), sz = -Math.cos(yaw + side);
          let top = 0;
          for (const r of [2.5, 5, 8, 12, 17, 24, 32]) top = Math.max(top, (ground(x + sx * r, z + sz * r) - h0) / r);
          backdrop += top * (side === 0 ? 0.5 : 0.25);
        }
        let blocked = 0;
        const cp = Math.cos(pitch) * dist, hy = Math.sin(pitch) * dist;
        for (let s = 1; s <= 14; s++) {
          const t = s / 15;
          const gx = x - fx * cp * t, gz = z - fz * cp * t;
          const over = ground(gx, gz) - (h0 + hy * t + 0.15);
          if (over > 0) blocked = Math.max(blocked, over / (hy * t + 0.5));
        }
        const score = backdrop - blocked * 2.5 + 0.09 * Math.cos(yaw);
        if (score > bestScore) { bestScore = score; best = yaw; }
      }
      return best;
    },
  };
}
