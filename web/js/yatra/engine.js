// WebGL2 renderer for the Yatra relief: CDLOD terrain, baked light maps, sky, rivers, routes, lamps, snow.
import * as GLSL from './shaders.js';
import { EXAG } from './geo.js';
import { GUTTER } from './terrain.js';
import { noiseData } from './noise.js';

const GRID = 32;
const MAX_DEPTH = 5;
const LOD_K = 2.7;
const MAX_NODES = 1536;
const RIVER_LIFT = 0.012;
const UNIT = { h8: 0, h10: 1, page: 2, n8: 3, n10: 4, lake: 5, climate: 6, noise: 7, h12: 8, n12: 9 };
// Close views over a loaded patch refine the mesh one level further.
const CLOSE_DIST = 45;

/**
 * @param {any} canvas
 * @param {{ onRestored?: () => void, look?: any }} [options]
 */
export function createEngine(canvas, { onRestored, look = {} } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: false, powerPreference: 'default' });
  if (!gl) return null;

  let R = null;
  let lost = false;
  const cpu = { terrain: null, atlas: null, patch: null, rivers: null, path: null, threads: null, sprites: {}, lake: null, climate: null };
  const bake = { jobs: [], light: [0, 1, 0] };
  const instances = new Float32Array(MAX_NODES * 4);
  const nodes = [];
  let noise = null;

  /* ---------- GL helpers ---------- */

  // Status is only queried once compiling has finished (see ready()), so building never blocks the page.
  let pending = [];

  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }

  function program(vs, fs) {
    const id = gl.createProgram();
    const shaders = [shader(gl.VERTEX_SHADER, vs), shader(gl.FRAGMENT_SHADER, fs)];
    for (const s of shaders) gl.attachShader(id, s);
    gl.linkProgram(id);
    pending.push({ id, shaders });
    const cache = new Map();
    return {
      id,
      u(name) {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(id, name));
        return cache.get(name);
      },
    };
  }

  function linkError({ id, shaders }) {
    if (gl.isContextLost() || gl.getProgramParameter(id, gl.LINK_STATUS)) return null;
    const bad = shaders.find((s) => !gl.getShaderParameter(s, gl.COMPILE_STATUS));
    return new Error(bad ? 'shader: ' + gl.getShaderInfoLog(bad) : 'link: ' + gl.getProgramInfoLog(id));
  }

  function texture(unit, { internal, format, type, width, height, data = null, levels = 1, min = gl.LINEAR, mag = gl.LINEAR }) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, internal, width, height);
    if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  const levelsFor = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

  function bindAll() {
    const t = R.tex;
    for (const [key, unit] of Object.entries(UNIT)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t[key]);
    }
  }

  function buffer(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  }

  function attribute(location, size, stride, offset, divisor = 0) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(location, divisor);
  }

  /* ---------- static resources ---------- */

  function gridMesh() {
    const N = GRID, row = N + 1;
    const verts = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) verts.push(i, j, 0);
    const skirtStart = verts.length / 3;
    const ring = [];
    for (let i = 0; i < N; i++) ring.push([i, 0]);
    for (let j = 0; j < N; j++) ring.push([N, j]);
    for (let i = N; i > 0; i--) ring.push([i, N]);
    for (let j = N; j > 0; j--) ring.push([0, j]);
    for (const [i, j] of ring) verts.push(i, j, 1);
    const index = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    for (let k = 0; k < ring.length; k++) {
      const n = (k + 1) % ring.length;
      const a = ring[k][1] * row + ring[k][0], b = ring[n][1] * row + ring[n][0];
      const sa = skirtStart + k, sb = skirtStart + n;
      index.push(a, b, sa, sa, b, sb);
    }
    return { verts: new Float32Array(verts), index: new Uint16Array(index) };
  }

  const programs = () => ({
    terrain: program(GLSL.terrainVS, GLSL.terrainFS(look)),
    sky: program(GLSL.skyVS, GLSL.skyFS),
    bake: program(GLSL.bakeVS, GLSL.bakeFS),
    river: program(GLSL.ribbonVS(look), GLSL.riverFS),
    path: program(GLSL.ribbonVS(look), GLSL.pathFS),
    glow: program(GLSL.glowVS, GLSL.glowFS(look)),
    snow: program(GLSL.snowVS, GLSL.snowFS),
  });

  // A broken theme shader must not take the view down: fall back once to the plain ground.
  function check(retried = false) {
    const error = pending.splice(0).map(linkError).find(Boolean);
    if (!error) return;
    if (retried) throw error;
    console.warn('theme shader failed', error);
    look = {};
    Object.assign(R, programs());
    check(true);
  }

  /** Resolves when the programs are built; with KHR_parallel_shader_compile the page stays responsive. */
  async function ready() {
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const building = () => !gl.isContextLost()
      && pending.some(({ id }) => !gl.getProgramParameter(id, parallel.COMPLETION_STATUS_KHR));
    while (parallel && building()) await new Promise((resolve) => setTimeout(resolve, 30));
    check();
  }

  function init() {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    R = {
      aniso,
      ...programs(),
      tex: {},
      fbo: {},
      ribbons: {},
      sprites: {},
    };

    const mesh = gridMesh();
    R.gridVao = gl.createVertexArray();
    gl.bindVertexArray(R.gridVao);
    buffer(mesh.verts);
    attribute(0, 3, 12, 0);
    R.instanceBuffer = buffer(instances.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attribute(1, 4, 16, 0, 1);
    buffer(mesh.index, gl.ELEMENT_ARRAY_BUFFER);
    R.gridCount = mesh.index.length;

    R.emptyVao = gl.createVertexArray();

    R.bakeVao = gl.createVertexArray();
    gl.bindVertexArray(R.bakeVao);
    R.bakeBuffer = buffer(64 * 24, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attribute(0, 4, 24, 0, 1);
    attribute(1, 2, 24, 16, 1);

    R.beamVao = gl.createVertexArray();
    gl.bindVertexArray(R.beamVao);
    buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    attribute(0, 2, 8, 0);
    R.beamBuffer = buffer(32, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attribute(1, 4, 32, 0, 1);
    attribute(2, 4, 32, 16, 1);
    gl.bindVertexArray(null);

    // Placeholders until real data arrives.
    const t = R.tex;
    t.page = texture(UNIT.page, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: 1, height: 1, data: new Uint8Array(4), min: gl.NEAREST, mag: gl.NEAREST });
    t.h10 = texture(UNIT.h10, { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width: 1, height: 1 });
    t.n10 = texture(UNIT.n10, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: 1, height: 1, data: new Uint8Array([128, 128, 255, 255]) });
    t.lake = texture(UNIT.lake, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: 1, height: 1 });
    t.climate = texture(UNIT.climate, { internal: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, width: 1, height: 1 });
    placeholderPatch();
    noise = noise || noiseData(512);
    t.noise = texture(UNIT.noise, {
      internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: 512, height: 512, data: noise,
      levels: 10, min: gl.LINEAR_MIPMAP_LINEAR,
    });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  function makeTarget(tex, alpha) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0.5, 0.5, 1, alpha);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fbo;
  }

  function uploadOverview() {
    const terrain = cpu.terrain;
    const chain = terrain.mips();
    gl.deleteTexture(R.tex.h8 || null);
    R.tex.h8 = texture(UNIT.h8, {
      internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width: terrain.OW, height: terrain.OH,
      levels: chain.length, min: gl.LINEAR_MIPMAP_LINEAR,
    });
    chain.forEach((level, i) => { gl.texSubImage2D(gl.TEXTURE_2D, i, 0, 0, level.w, level.h, gl.RED, gl.FLOAT, level.data); });
    R.tex.n8 = texture(UNIT.n8, {
      internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: terrain.OW, height: terrain.OH,
      levels: levelsFor(terrain.OW, terrain.OH), min: gl.LINEAR_MIPMAP_LINEAR,
    });
    if (R.aniso) gl.texParameterf(gl.TEXTURE_2D, R.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    R.fbo.n8 = makeTarget(R.tex.n8, 1);
    gl.activeTexture(gl.TEXTURE0 + UNIT.n8);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  function uploadMasks() {
    const terrain = cpu.terrain;
    if (cpu.lake) {
      R.tex.lake = texture(UNIT.lake, {
        internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: terrain.OW, height: terrain.OH, data: cpu.lake,
        levels: levelsFor(terrain.OW, terrain.OH), min: gl.LINEAR_MIPMAP_LINEAR,
      });
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (cpu.climate) {
      const c = cpu.climate;
      R.tex.climate = texture(UNIT.climate, { internal: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, width: c.width, height: c.height, data: c.data });
    }
  }

  /** Uploads the detail atlas; `pause` (optional) yields between batches to avoid a hitch. */
  async function uploadAtlas(pause) {
    const atlas = cpu.atlas;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (atlas.width > max || atlas.height > max || !atlas.slots.length) return;
    const h10 = texture(UNIT.h10, { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width: atlas.width, height: atlas.height });
    R.tex.h10 = h10;
    const s = atlas.slot;
    for (let i = 0; i < atlas.slots.length; i++) {
      if (pause && i && i % 16 === 0) {
        await pause();
        if (lost || R.tex.h10 !== h10) return;
      }
      const slot = atlas.slots[i];
      gl.activeTexture(gl.TEXTURE0 + UNIT.h10);
      gl.bindTexture(gl.TEXTURE_2D, h10);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.sx * s, slot.sy * s, s, s, gl.RED, gl.FLOAT, atlas.pixels(slot));
    }
    R.tex.n10 = texture(UNIT.n10, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: atlas.width, height: atlas.height });
    // Alpha 0 marks texels not yet lit; the shader falls back to the overview there.
    R.fbo.n10 = makeTarget(R.tex.n10, 0);
    R.tex.page = texture(UNIT.page, {
      internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: atlas.gridW, height: atlas.gridH,
      data: atlas.page, min: gl.NEAREST, mag: gl.NEAREST,
    });
  }

  /* ---------- close-up patch ---------- */

  function placeholderPatch() {
    R.tex.h12 = texture(UNIT.h12, { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width: 1, height: 1 });
    R.tex.n12 = texture(UNIT.n12, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: 1, height: 1, data: new Uint8Array(4) });
  }

  function uploadPatch() {
    gl.deleteTexture(R.tex.h12);
    gl.deleteTexture(R.tex.n12);
    if (R.fbo.n12) gl.deleteFramebuffer(R.fbo.n12);
    R.fbo.n12 = null;
    bake.jobs = bake.jobs.filter((job) => job.mode !== 2);
    const patch = cpu.patch;
    if (!patch) { placeholderPatch(); return; }
    // Heights relative to a base keep half-float precision at about a metre.
    const base = (patch.lo + patch.hi) / 2;
    patch.base = base;
    const relative = patch.data.map((h) => h - base);
    R.tex.h12 = texture(UNIT.h12, { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width: patch.w, height: patch.h, data: relative });
    R.tex.n12 = texture(UNIT.n12, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: patch.w, height: patch.h });
    R.fbo.n12 = makeTarget(R.tex.n12, 0);
    bake.jobs.unshift(...patchJobs());
  }

  function patchJobs() {
    const { w, h } = cpu.patch;
    const jobs = [];
    for (let y = 0; y < h; y += 256) {
      for (let x = 0; x < w; x += 256) jobs.push({ rects: [x, y, Math.min(256, w - x), Math.min(256, h - y), 0, 0], mode: 2, cost: 2 });
    }
    return jobs;
  }

  /* ---------- light-map baking ---------- */

  function planBake(light, focus) {
    const terrain = cpu.terrain;
    if (!terrain || !R?.fbo.n8) return;
    bake.light = light;
    const { proj, OW, OH } = terrain;
    const jobs = [];
    const RW = 512, RH = 384;
    const overview = [];
    for (let y = 0; y < OH; y += RH) {
      for (let x = 0; x < OW; x += RW) {
        const cx = proj.minX + ((x + RW / 2) / OW) * proj.width, cz = proj.minZ + ((y + RH / 2) / OH) * proj.depth;
        overview.push({ rects: [x, y, Math.min(RW, OW - x), Math.min(RH, OH - y), 0, 0], mode: 0, cost: 2, d: Math.hypot(cx - focus[0], cz - focus[1]) });
      }
    }
    overview.sort((a, b) => a.d - b.d);
    overview[overview.length - 1].mips = true;
    jobs.push(...overview);
    if (R.fbo.n10 && cpu.atlas) {
      const half = proj.tile10 / 2, size = cpu.atlas.slot;
      const slots = cpu.atlas.slots
        .map((s) => ({ s, d: Math.hypot(s.originX + half - focus[0], s.originZ + half - focus[1]) }))
        .sort((a, b) => a.d - b.d);
      const atlasJobs = [];
      for (let i = 0; i < slots.length; i += 4) {
        const group = slots.slice(i, i + 4);
        atlasJobs.push({
          rects: group.flatMap(({ s }) => [s.sx * size, s.sy * size, size, size, s.originX, s.originZ]),
          mode: 1, cost: 1.4, d: group[0].d,
        });
      }
      // Detail near the camera first, then the rest of the overview.
      jobs.splice(4, 0, ...atlasJobs.slice(0, 8));
      jobs.push(...atlasJobs.slice(8));
    }
    bake.jobs = cpu.patch ? [...patchJobs(), ...jobs] : jobs;
  }

  function stepBake(budget) {
    if (!bake.jobs.length || lost) return false;
    const p = R.bake;
    const terrain = cpu.terrain;
    gl.useProgram(p.id);
    bindAll();
    setHeightUniforms(p);
    gl.uniform3fv(p.u('uLight'), bake.light);
    gl.uniform1f(p.u('uExag'), EXAG);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(R.bakeVao);
    let spent = 0;
    while (bake.jobs.length && spent < budget) {
      const job = bake.jobs.shift();
      spent += job.cost;
      const w = job.mode === 0 ? terrain.OW : job.mode === 1 ? cpu.atlas.width : cpu.patch.w;
      const h = job.mode === 0 ? terrain.OH : job.mode === 1 ? cpu.atlas.height : cpu.patch.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, job.mode === 0 ? R.fbo.n8 : job.mode === 1 ? R.fbo.n10 : R.fbo.n12);
      gl.viewport(0, 0, w, h);
      gl.uniform1i(p.u('uMode'), job.mode);
      gl.uniform2f(p.u('uTarget'), w, h);
      gl.bindBuffer(gl.ARRAY_BUFFER, R.bakeBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(job.rects));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, job.rects.length / 6);
      if (job.mips) {
        gl.activeTexture(gl.TEXTURE0 + UNIT.n8);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return bake.jobs.length > 0;
  }

  /* ---------- uniforms ---------- */

  function setHeightUniforms(p) {
    const { proj } = cpu.terrain;
    gl.uniform1i(p.u('uH8'), UNIT.h8);
    gl.uniform1i(p.u('uH10'), UNIT.h10);
    gl.uniform1i(p.u('uPage'), UNIT.page);
    gl.uniform4f(p.u('uWorld'), proj.minX, proj.minZ, proj.width, proj.depth);
    const a = cpu.atlas;
    gl.uniform4f(p.u('uAtlas'), a?.width || 1, a?.height || 1, a?.slot || 1, GUTTER);
    gl.uniform1f(p.u('uTexel8'), proj.texel8);
    gl.uniform1f(p.u('uTexel10'), proj.texel10);
    gl.uniform1f(p.u('uTile10'), proj.tile10);
    const patch = cpu.patch;
    gl.uniform1i(p.u('uH12'), UNIT.h12);
    gl.uniform4f(p.u('uPatch'), patch?.x0 || 0, patch?.z0 || 0, patch?.width || 0, patch?.depth || 0);
    gl.uniform2f(p.u('uPatchInfo'), patch?.base || 0, patch?.texel || 1);
  }

  function setSkyUniforms(p, f, a) {
    gl.uniform1i(p.u('uNoise'), UNIT.noise);
    gl.uniform3fv(p.u('uZenith'), a.zenith);
    gl.uniform3fv(p.u('uHorizon'), a.horizon);
    gl.uniform3fv(p.u('uAbyss'), a.abyss);
    gl.uniform3fv(p.u('uGlow'), a.glow);
    gl.uniform3fv(p.u('uSunPos'), a.sunPos);
    gl.uniform3fv(p.u('uMistColor'), a.mistColor);
    gl.uniform3fv(p.u('uCam'), f.pos);
    gl.uniform1f(p.u('uExposure'), a.exposure);
    gl.uniform1f(p.u('uTime'), f.time);
  }

  /* ---------- quadtree selection ---------- */

  function planesOf(m) {
    const planes = [];
    for (let i = 0; i < 3; i++) {
      for (const s of [1, -1]) {
        planes.push([m[3] + s * m[i], m[7] + s * m[4 + i], m[11] + s * m[8 + i], m[15] + s * m[12 + i]]);
      }
    }
    return planes;
  }

  const detailLevel = (f) => (cpu.patch && f.viewDist < CLOSE_DIST
    ? { maxDepth: MAX_DEPTH + 1, k: LOD_K * 1.2 }
    : { maxDepth: MAX_DEPTH, k: LOD_K });

  function select(f, { maxDepth, k: lodK }) {
    const { proj, bounds, depths, gridW, gridH } = cpu.terrain;
    const planes = planesOf(f.viewProj);
    const [cx, cy, cz] = f.pos;
    nodes.length = 0;
    const visit = (d, i, j) => {
      const size = proj.tile / (1 << d);
      const x0 = proj.minX + i * size, z0 = proj.minZ + j * size;
      const bd = Math.min(d, depths - 1);
      const b = bounds[bd];
      const k = (j >> (d - bd)) * b.w + (i >> (d - bd));
      const lo = b.min[k] < 1e8 ? b.min[k] : 0, hi = b.max[k] > -1e8 ? b.max[k] : 0;
      const y0 = (lo * EXAG) / 1000 - size * 0.05, y1 = (hi * EXAG) / 1000 + 0.4;
      for (const [a, bb, c, w] of planes) {
        if (a * (a > 0 ? x0 + size : x0) + bb * (bb > 0 ? y1 : y0) + c * (c > 0 ? z0 + size : z0) + w < 0) return;
      }
      const dx = Math.max(x0 - cx, 0, cx - x0 - size);
      const dy = Math.max(y0 - cy, 0, cy - y1);
      const dz = Math.max(z0 - cz, 0, cz - z0 - size);
      const dist = Math.hypot(dx, dy, dz);
      if (d < maxDepth && dist < size * lodK) {
        visit(d + 1, i * 2, j * 2);
        visit(d + 1, i * 2 + 1, j * 2);
        visit(d + 1, i * 2, j * 2 + 1);
        visit(d + 1, i * 2 + 1, j * 2 + 1);
      } else {
        nodes.push([dist, x0, z0, size, d]);
      }
    };
    const rootsX = gridW / 4, rootsY = gridH / 4;
    for (let j = 0; j < rootsY; j++) for (let i = 0; i < rootsX; i++) visit(0, i, j);
    // Near nodes first so hidden ground is rejected by the depth test.
    nodes.sort((a, b) => a[0] - b[0]);
    const count = Math.min(nodes.length, MAX_NODES);
    for (let n = 0; n < count; n++) instances.set(nodes[n].slice(1), n * 4);
    return count;
  }

  /* ---------- ribbons (rivers and paths) ---------- */

  function buildRibbon(key, lines) {
    const old = R.ribbons[key];
    if (old) {
      gl.deleteVertexArray(old.vao);
      for (const b of old.buffers) gl.deleteBuffer(b);
      delete R.ribbons[key];
    }
    let points = 0, segments = 0;
    for (const l of lines) {
      const n = l.length / 6;
      if (n > 1) { points += n; segments += n - 1; }
    }
    if (!segments) return;
    const data = new Float32Array(points * 2 * 13);
    const index = new Uint32Array(segments * 6);
    let v = 0, k = 0, base = 0;
    for (const l of lines) {
      const n = l.length / 6; // x, y, z, size, distance, leg
      if (n < 2) continue;
      for (let i = 0; i < n; i++) {
        const c = i * 6, p = Math.max(0, i - 1) * 6, q = Math.min(n - 1, i + 1) * 6;
        for (const side of [-1, 1]) {
          data.set([l[c], l[c + 1], l[c + 2], l[p], l[p + 1], l[p + 2], l[q], l[q + 1], l[q + 2], side, l[c + 3], l[c + 4], l[c + 5]], v);
          v += 13;
        }
        if (i < n - 1) {
          const a = base + i * 2;
          index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], k);
          k += 6;
        }
      }
      base += n * 2;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = buffer(data);
    attribute(0, 3, 52, 0);
    attribute(1, 3, 52, 12);
    attribute(2, 3, 52, 24);
    attribute(3, 4, 52, 36);
    const ib = buffer(index, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    R.ribbons[key] = { vao, count: index.length, buffers: [vb, ib] };
  }

  function riverLines() {
    const terrain = cpu.terrain;
    return cpu.rivers.map(({ points }) => {
      const out = [];
      let dist = 0;
      const push = (x, z, a) => out.push(x, (terrain.heightAt(x, z) * EXAG) / 1000 + RIVER_LIFT, z, a, dist, 0);
      for (let i = 0; i < points.length / 3; i++) {
        const x = points[i * 3], z = points[i * 3 + 1], a = points[i * 3 + 2];
        if (i > 0) {
          const px = points[i * 3 - 3], pz = points[i * 3 - 2], pa = points[i * 3 - 1];
          const len = Math.hypot(x - px, z - pz);
          const steps = Math.min(8, Math.max(1, Math.ceil(len / (terrain.hasDetail(x, z) ? 0.45 : 1.2))));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            dist += len / steps;
            push(px + (x - px) * t, pz + (z - pz) * t, pa + (a - pa) * t);
          }
          dist += len / steps;
        }
        push(x, z, a);
      }
      return new Float32Array(out);
    });
  }

  function drawRibbon(key, p, f) {
    const r = R.ribbons[key];
    if (!r) return;
    gl.uniformMatrix4fv(p.u('uViewProj'), false, f.viewProj);
    gl.uniform3fv(p.u('uCam'), f.pos);
    gl.uniform2f(p.u('uViewport'), canvas.width, canvas.height);
    gl.uniform1f(p.u('uPixel'), f.pixel);
    gl.bindVertexArray(r.vao);
    gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, 0);
  }

  /* ---------- frame ---------- */

  function render(f, a) {
    if (lost || !cpu.terrain || !R?.tex.h8) return;
    const level = detailLevel(f);
    const count = select(f, level);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    bindAll();

    let p = R.terrain;
    gl.useProgram(p.id);
    setHeightUniforms(p);
    setSkyUniforms(p, f, a);
    gl.uniform1i(p.u('uN8'), UNIT.n8);
    gl.uniform1i(p.u('uN10'), UNIT.n10);
    gl.uniform1i(p.u('uLake'), UNIT.lake);
    gl.uniform1i(p.u('uClimate'), UNIT.climate);
    gl.uniformMatrix4fv(p.u('uViewProj'), false, f.viewProj);
    const morph = new Float32Array(16);
    morph.set([1e9, 2e9]);
    for (let d = 1; d <= level.maxDepth; d++) {
      const range = (cpu.terrain.proj.tile / (1 << (d - 1))) * level.k;
      morph.set([range * 0.8, range * 0.97], d * 2);
    }
    gl.uniform2fv(p.u('uMorph'), morph);
    gl.uniform1i(p.u('uN12'), UNIT.n12);
    gl.uniform1f(p.u('uExag'), EXAG);
    gl.uniform1f(p.u('uGrid'), GRID);
    gl.uniform3fv(p.u('uLightDir'), a.light);
    gl.uniform3fv(p.u('uLightColor'), a.lightColor);
    gl.uniform3fv(p.u('uSkyAmb'), a.skyAmb);
    gl.uniform3fv(p.u('uGroundAmb'), a.groundAmb);
    gl.uniform3fv(p.u('uFillDir'), a.fill);
    gl.uniform3fv(p.u('uAlpen'), a.alpen);
    gl.uniform3fv(p.u('uAlpenDir'), a.alpenDir);
    gl.uniform1f(p.u('uSnowline'), a.snowline);
    gl.uniform1f(p.u('uGreen'), a.green);
    gl.uniform1f(p.u('uViewDist'), f.viewDist);
    gl.uniform1f(p.u('uMist'), a.mist);
    gl.uniform1f(p.u('uMistTop'), a.mistTop);
    gl.uniform1f(p.u('uCloud'), a.cloud);
    gl.uniform1f(p.u('uNight'), a.night);
    gl.uniform1f(p.u('uGolden'), a.golden);
    gl.bindVertexArray(R.gridVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances, 0, count * 4);
    gl.drawElementsInstanced(gl.TRIANGLES, R.gridCount, gl.UNSIGNED_SHORT, 0, count);

    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    p = R.sky;
    gl.useProgram(p.id);
    setSkyUniforms(p, f, a);
    gl.uniform3fv(p.u('uFwd'), f.fwd);
    gl.uniform3fv(p.u('uRight'), f.right);
    gl.uniform3fv(p.u('uUp'), f.up);
    gl.uniform2fv(p.u('uTan'), f.tan);
    gl.uniform2fv(p.u('uShift'), f.shift);
    gl.uniform3fv(p.u('uDisk'), a.disk);
    gl.uniform1f(p.u('uStars'), a.stars);
    gl.bindVertexArray(R.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p = R.river;
    gl.useProgram(p.id);
    const D = f.viewDist;
    gl.uniform1f(p.u('uKind'), 0);
    gl.uniform1f(p.u('uWidth'), D < 60 ? 1.15 : 1);
    gl.uniform1f(p.u('uBias'), 0.006);
    gl.uniform1f(p.u('uMinSize'), Math.min(70, Math.max(8, Math.pow(D, 0.82) * 0.16)));
    gl.uniform3fv(p.u('uColor'), a.river);
    gl.uniform3fv(p.u('uFog'), a.fogSrgb);
    gl.uniform1f(p.u('uAlpha'), (0.6 + 0.22 * Math.min(1, D / 120)) * (1 - 0.3 * Math.min(1, D / 900)));
    gl.uniform1f(p.u('uViewDist'), D);
    gl.uniform1f(p.u('uTime'), f.time);
    drawRibbon('river', p, f);

    const drawPath = (key, { color, ghost, soft }, reveal, stage) => {
      p = R.path;
      gl.useProgram(p.id);
      gl.uniform1f(p.u('uKind'), 1);
      gl.uniform1f(p.u('uMinSize'), 0);
      gl.uniform1f(p.u('uTime'), f.time);
      gl.uniform1f(p.u('uReveal'), reveal);
      gl.uniform1f(p.u('uStage'), stage);
      gl.uniform1f(p.u('uScale'), Math.min(40, Math.max(0.8, D * 0.05)));
      gl.uniform3fv(p.u('uColor'), color);
      // Faint dashed trace where ridges hide the path (a preview is all trace).
      const solid = ghost ? 0.96 : soft ? 0.7 : 1;
      gl.depthFunc(gl.GREATER);
      gl.uniform1f(p.u('uBias'), 0.004);
      gl.uniform1f(p.u('uWidth'), 2);
      gl.uniform1f(p.u('uHalo'), 0);
      gl.uniform1f(p.u('uGhost'), 0.3);
      drawRibbon(key, p, f);
      gl.depthFunc(gl.LEQUAL);
      gl.uniform1f(p.u('uBias'), 0.009);
      gl.uniform1f(p.u('uGhost'), solid);
      // MAX, not additive: overlapping joint triangles must not stack into sparkles.
      gl.blendEquation(gl.MAX);
      gl.uniform1f(p.u('uWidth'), soft ? 11 : 16);
      gl.uniform1f(p.u('uHalo'), 1);
      if (!ghost) drawRibbon(key, p, f);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(p.u('uWidth'), ghost ? 5 : soft ? 2.4 : 3.4);
      gl.uniform1f(p.u('uHalo'), 0);
      drawRibbon(key, p, f);
    };
    // Warm threads tie closed shrines to their winter seats.
    if (cpu.threads && R.ribbons.threads && D < 420) drawPath('threads', cpu.threads, 1e9, -1);
    if (cpu.path && R.ribbons.path) drawPath('path', cpu.path, f.reveal, f.stage);

    p = R.glow;
    gl.useProgram(p.id);
    gl.uniformMatrix4fv(p.u('uViewProj'), false, f.viewProj);
    gl.uniform3fv(p.u('uCam'), f.pos);
    gl.uniform2f(p.u('uViewport'), canvas.width, canvas.height);
    gl.uniform1f(p.u('uPixel'), f.pixel);
    gl.uniform1f(p.u('uTime'), f.time);
    gl.uniform1f(p.u('uNight'), a.night);
    gl.uniform1f(p.u('uFocal'), 1 / f.tan[1]);
    gl.uniform1i(p.u('uNoise'), UNIT.noise);
    const one = (kind, data) => {
      if (!data) return;
      gl.uniform1i(p.u('uKind'), kind);
      gl.bindBuffer(gl.ARRAY_BUFFER, R.beamBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.bindVertexArray(R.beamVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 1);
    };
    const many = (kind, set) => {
      if (!set?.count) return;
      gl.uniform1i(p.u('uKind'), kind);
      gl.bindVertexArray(set.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, set.count);
    };
    if (D < 420) many(4, R.sprites.veils);
    gl.blendFunc(gl.ONE, gl.ONE);
    one(1, f.beam);
    many(0, R.sprites.lamps);
    one(2, f.walker);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (D < 420) many(3, R.sprites.dolis);
    one(3, f.doli);

    if (f.snow > 0.01) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      p = R.snow;
      gl.useProgram(p.id);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, f.viewProj);
      gl.uniform3fv(p.u('uCenter'), f.snowCenter);
      gl.uniform3fv(p.u('uCam'), f.pos);
      gl.uniform1f(p.u('uBox'), Math.min(30, D * 0.8));
      gl.uniform1f(p.u('uTime'), f.time);
      gl.uniform1f(p.u('uPixel'), f.pixel);
      gl.uniform1f(p.u('uAlpha'), f.snow);
      gl.bindVertexArray(R.emptyVao);
      gl.drawArrays(gl.POINTS, 0, 900);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return count;
  }

  /* ---------- public data setters ---------- */

  function spriteSet() {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    attribute(0, 2, 8, 0);
    const data = buffer(32, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attribute(1, 4, 32, 0, 1);
    attribute(2, 4, 32, 16, 1);
    gl.bindVertexArray(null);
    return { vao, data, count: 0 };
  }

  /** Instanced billboards: 'lamps', 'veils' or 'dolis', each {pos, phase, color, size}. */
  function setSprites(kind, list) {
    cpu.sprites[kind] = list;
    if (!R) return;
    R.sprites[kind] ||= spriteSet();
    const set = R.sprites[kind];
    const data = new Float32Array(list.length * 8);
    list.forEach((m, i) => { data.set([...m.pos, m.phase, ...m.color, m.size], i * 8); });
    gl.bindBuffer(gl.ARRAY_BUFFER, set.data);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength ? data : 32, gl.DYNAMIC_DRAW);
    set.count = list.length;
  }

  function setThreads(threads) {
    cpu.threads = threads;
    if (R) buildRibbon('threads', threads ? threads.lines : []);
  }

  function setPath(path) {
    cpu.path = path;
    if (R) buildRibbon('path', path ? path.lines : []);
  }

  function restore() {
    init();
    check();
    if (cpu.terrain) {
      uploadOverview();
      uploadMasks();
      if (cpu.atlas) uploadAtlas();
      if (cpu.patch) uploadPatch();
      if (cpu.rivers) buildRibbon('river', riverLines());
    }
    for (const [kind, list] of Object.entries(cpu.sprites)) setSprites(kind, list);
    setThreads(cpu.threads);
    setPath(cpu.path);
  }

  const onLost = (event) => {
    event.preventDefault();
    lost = true;
    bake.jobs = [];
  };
  const onBack = () => {
    lost = false;
    restore();
    onRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);
  init();

  return {
    gl,
    ready,
    get lost() { return lost; },
    setTerrain(terrain, { lake, climate }) {
      cpu.terrain = terrain;
      cpu.lake = lake;
      cpu.climate = climate;
      uploadOverview();
      uploadMasks();
    },
    setDetail(atlas, pause) {
      cpu.atlas = atlas;
      return uploadAtlas(pause);
    },
    setPatch(patch) {
      cpu.patch = patch;
      if (R && !lost) uploadPatch();
    },
    setRivers(lines) {
      cpu.rivers = lines;
      buildRibbon('river', riverLines());
    },
    setSprites,
    setThreads,
    setPath,
    planBake,
    stepBake,
    get baking() { return bake.jobs.length; },
    render,
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onBack);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
