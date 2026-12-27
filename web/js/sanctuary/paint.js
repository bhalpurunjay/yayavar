// Renders a theme's painted landscape into a texture. The painting supplies a fragment body
// (GLSL ES 3.00 using uSize and its palette uniforms), one palette per time band and a focal point.
import { HEADER, NOISE, createProgram, createTarget } from './gl.js';

const VS = `${HEADER}
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }
`;

export function createPainter(gl, quad, painting) {
  // compiled only if a painting is ever needed
  let program = null;
  return {
    focal: painting.focal || [0.5, 0.4],
    paint(width, height, band) {
      program ??= createProgram(gl, VS, `${HEADER}\n${NOISE}\n${painting.fragment}`);
      const palette = painting.palettes[band] || Object.values(painting.palettes)[0];
      const uniforms = program.u;
      const target = createTarget(gl, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.useProgram(program.program);
      for (const [name, value] of Object.entries(palette)) {
        if (Array.isArray(value)) gl.uniform3fv(uniforms[name], value);
        else gl.uniform1f(uniforms[name], value);
      }
      gl.uniform2f(uniforms.uSize, width, height);
      quad.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(target.framebuffer);
      return { texture: target.texture, width, height };
    },
  };
}
