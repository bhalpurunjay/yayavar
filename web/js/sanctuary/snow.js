// Soft layered snowfall; a moving pointer acts like a gust of wind.
import { HEADER, createProgram } from './gl.js';

const VS = `${HEADER}
layout(location = 0) in vec4 aSeed;
uniform vec2 uView;
uniform float uTime, uWind, uWaterY, uScale, uDpr, uLevel;
uniform vec3 uPointer;
out vec4 vColor;
out float vSoft;
void main() {
  float z = aSeed.z;
  bool bokeh = z > 0.972;
  float size = bokeh ? mix(8.0, 13.0, aSeed.w) : mix(1.6, 4.2, z * z);
  float speed = mix(11.0, 40.0, z) * uScale;
  float spanX = uView.x + 80.0, spanY = uView.y + 40.0;
  float x = aSeed.x * spanX + uWind * (0.35 + z) + sin(uTime * 0.45 + aSeed.w * 6.283) * 18.0 * z + sin(uTime * 1.35 + aSeed.w * 17.0) * 3.0;
  float y = aSeed.y * spanY + uTime * speed + sin(uTime * 0.8 + aSeed.x * 40.0) * 5.0;
  vec2 p = vec2(mod(x, spanX) - 40.0, mod(y, spanY) - 20.0);
  vec2 d = p - uPointer.xy;
  float r = max(length(d), 1.0);
  float push = smoothstep(150.0 * uScale, 0.0, r) * uPointer.z;
  p += d / r * push * 38.0 * (0.4 + z) * uScale;
  float a = (bokeh ? 0.12 : mix(0.14, 0.6, z)) * uLevel;
  // flakes vanish where they meet the river
  float land = uWaterY + aSeed.w * (uView.y - uWaterY) * 0.9;
  a *= smoothstep(land, land - 28.0, p.y);
  gl_Position = vec4(p / uView * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
  gl_PointSize = max(1.0, size * uScale * uDpr * 1.15);
  vColor = vec4(vec3(0.94, 0.96, 1.0) * a, a);
  vSoft = bokeh ? 1.0 : 0.85;
}
`;

const FS = `${HEADER}
in vec4 vColor;
in float vSoft;
out vec4 o;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  o = vColor * smoothstep(1.0, 1.0 - vSoft, d);
}
`;

const MAX = 900;

export function createSnow(gl) {
  const program = createProgram(gl, VS, FS);
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  return {
    draw(f, amount, level, pointer) {
      // thinner than by area on small screens, so phones still see snow
      const count = Math.min(MAX, Math.round(amount * ((f.width * f.height) / (1920 * 1200)) ** 0.7));
      if (count < 1 || level <= 0.001) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      const u = program.u;
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform1f(u.uTime, f.snowTime);
      gl.uniform1f(u.uWind, f.windOffset);
      gl.uniform1f(u.uWaterY, f.waterY);
      gl.uniform1f(u.uScale, Math.max(0.8, f.scale));
      gl.uniform1f(u.uDpr, f.dpr);
      gl.uniform1f(u.uLevel, level);
      gl.uniform3f(u.uPointer, pointer.x, pointer.y, pointer.strength);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.bindVertexArray(null);
    },
  };
}
