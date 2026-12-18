// Portable WGSL shader module for Arbol de Bry :)
// Pure exported functions can be consumed by Three.js TSL via vgpu/three (tslExports),
// and fs_main runs directly in vgpu/node for headless GPU verification.

struct Params {
  time: f32,
  pulse: f32,
  resolution: vec2f,
}

@group(0) @binding(0) var<uniform> params: Params;

fn hash21(p_in: vec2f) -> f32 {
  var p = fract(p_in * vec2f(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

export fn amethystSparkle(uv: vec2f, timeSeconds: f32) -> f32 {
  let grid = uv * 28.0;
  let cell = floor(grid);
  let local = fract(grid) - 0.5;
  let rnd = hash21(cell);
  let dotMask = smoothstep(0.28, 0.02, length(local));
  let twinkle = 0.35 + 0.65 * (sin(timeSeconds * (2.2 + rnd * 4.0) + rnd * 36.0) * 0.5 + 0.5);
  return select(0.0, dotMask * twinkle, rnd > 0.86);
}

export fn sanctuaryPalette(uv: vec2f, timeSeconds: f32, pulse: f32) -> vec3f {
  let deepPlum = vec3f(0.05, 0.02, 0.12);
  let amethyst = vec3f(0.49, 0.24, 0.78);
  let emerald = vec3f(0.08, 0.78, 0.36);

  let skyGrad = mix(amethyst * 0.45, deepPlum, smoothstep(0.15, 0.95, uv.y));
  let grassBand = (1.0 - smoothstep(0.0, 0.34, uv.y)) * (0.65 + 0.35 * sin(uv.x * 16.0 + timeSeconds * 1.4));
  let sparkle = amethystSparkle(uv, timeSeconds);

  var col = skyGrad + emerald * grassBand * (0.65 + pulse * 0.5);
  col += mix(vec3f(1.0, 0.92, 1.0), vec3f(1.0, 0.88, 0.62), fract(uv.x * 13.7)) * sparkle * 1.4;
  return col;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let col = sanctuaryPalette(uv, params.time, params.pulse);
  return vec4f(col, 1.0);
}
