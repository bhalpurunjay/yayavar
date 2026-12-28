// Small WebGL2 helpers. All shaders work in CSS pixels with y pointing down.

export function getContext(canvas) {
  return canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power',
  });
}

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
`;

// Value noise from a small random texture: one fetch per octave keeps shader compiles quick.
const NOISE_UNIT = 7;

export const NOISE = `
uniform sampler2D uNoise;
float hash12(vec2 p) {
  return texelFetch(uNoise, ivec2(p) & 255, 0).g;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

/** Binds the shared noise texture to its own unit; create it before any program that uses NOISE. */
export function createNoise(gl) {
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(Math.random() * 256);
  const texture = createTexture(gl, { width: 256, height: 256, data });
  gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(gl.TEXTURE0);
}

/** Vertex shader for a screen-space rectangle (uRect = x, y, width, height in CSS px). */
export const RECT_VS = `${HEADER}
layout(location = 0) in vec2 aPos;
uniform vec4 uRect;
uniform vec2 uView;
out vec2 vP;
void main() {
  vP = uRect.xy + aPos * uRect.zw;
  vec2 c = vP / uView * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}
`;

const pending = new WeakMap();

/** Starts compiling; status is only read on first use, so the driver can work in the background. */
export function createProgram(gl, vertexSource, fragmentSource) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram();
  const vs = compile(gl.VERTEX_SHADER, vertexSource);
  const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  let uniforms = null;

  function link() {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || 'shader failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
    }
    if (uniforms.uNoise) {
      gl.useProgram(program);
      gl.uniform1i(uniforms.uNoise, NOISE_UNIT);
    }
  }

  const handle = {
    program,
    get u() {
      if (!uniforms) link();
      return uniforms;
    },
    complete(extension) {
      return Boolean(uniforms) || !extension || gl.getProgramParameter(program, extension.COMPLETION_STATUS_KHR);
    },
  };
  if (!pending.has(gl)) pending.set(gl, []);
  pending.get(gl).push(handle);
  return handle;
}

/** Drops programs still waiting to link: after a context loss they belong to the dead context. */
export function forgetPrograms(gl) {
  pending.delete(gl);
}

/** True once every program has finished compiling (at once where parallel compile is unsupported). */
export function programsReady(gl) {
  const list = pending.get(gl);
  if (!list?.length) return true;
  const extension = gl.getExtension('KHR_parallel_shader_compile');
  if (!list.every((handle) => handle.complete(extension))) return false;
  for (const handle of list) void handle.u;
  list.length = 0;
  return true;
}

/** A unit square drawn as a triangle strip; positions are attribute 0. */
export function createQuad(gl) {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    draw() {
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

/**
 * @param {any} gl
 * @param {{ source?: TexImageSource, data?: Uint8Array, width?: number, height?: number, format?: string, filter?: number }} image
 */
export function createTexture(gl, { source, data, width, height, format = 'rgba', filter = gl.LINEAR }) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const internal = format === 'r8' ? gl.R8 : gl.RGBA8;
  const layout = format === 'r8' ? gl.RED : gl.RGBA;
  if (source) gl.texImage2D(gl.TEXTURE_2D, 0, internal, layout, gl.UNSIGNED_BYTE, source);
  else gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, layout, gl.UNSIGNED_BYTE, data || null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export function createTarget(gl, width, height) {
  const texture = createTexture(gl, { width, height });
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    texture, framebuffer, width, height,
    dispose() {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
    },
  };
}

export function bindTexture(gl, unit, texture, location) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(location, unit);
}
