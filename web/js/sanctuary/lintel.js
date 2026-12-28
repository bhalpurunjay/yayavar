// The theme's lintel above the bell (a carved beam, a toran), drawn by its own fragment shader.
import { HEADER, NOISE, RECT_VS, createProgram } from './gl.js';

/** art: {fragment, above, below}; above and below are how far it reaches from the underside, in design px. */
export function createLintel(gl, quad, art) {
  const program = createProgram(gl, RECT_VS, `${HEADER}\n${NOISE}\n${art.fragment}`);
  return {
    /** place: {x0, x1, y, hook, scale} in CSS px; y is the underside the bell hangs from. */
    draw(f, place, fire, alpha) {
      if (alpha <= 0.001) return;
      const s = place.scale;
      const g = f.grade;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      const u = program.u;
      gl.uniform4f(u.uRect, place.x0 - 30 * s, place.y - art.above * s, place.x1 - place.x0 + 30 * s, (art.above + art.below) * s);
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform4f(u.uBeam, place.x0, place.x1, place.y, s);
      gl.uniform1f(u.uHook, place.hook);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uWind, f.calm ? 0 : f.wind);
      gl.uniform1f(u.uCalm, f.calm);
      gl.uniform3f(u.uTint, g.tint[0] * g.exposure, g.tint[1] * g.exposure, g.tint[2] * g.exposure);
      gl.uniform3fv(u.uLight, g.light);
      gl.uniform1f(u.uFire, fire);
      gl.uniform1f(u.uAlpha, alpha);
      quad.draw();
    },
  };
}
