import { resolve } from 'node:path';
import { init, effect, target } from 'vgpu/node';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { prepareShader } from '@vgpu/wgsl/prepare';

const shaderPath = resolve('src/shaders/crystalField.wgsl');
const resolved = await resolveShader({ entry: shaderPath, validate: 'require', minify: true });
const shader = prepareShader(resolved.wgsl);

const width = 128;
const height = 128;
const gpu = await init();

try {
  const colorTarget = target(gpu, { size: [width, height], format: 'rgba8unorm' });
  const passEffect = effect(gpu, shader, {
    set: {
      params: {
        time: 1.5,
        pulse: 0.35,
        resolution: [width, height]
      }
    }
  });

  passEffect.draw(colorTarget);
  const pixels = await colorTarget.color.read({ mipLevel: 0, region: 'all' });

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let maxLuma = 0;
  const totalPixels = width * height;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma > maxLuma) maxLuma = luma;
  }

  const avgR = sumR / totalPixels;
  const avgG = sumG / totalPixels;
  const avgB = sumB / totalPixels;

  if (maxLuma < 20 || avgG <= 0 || avgB <= 0) {
    throw new Error(
      `Unexpected WGSL render output (avg=${avgR.toFixed(1)},${avgG.toFixed(1)},${avgB.toFixed(1)}, maxLuma=${maxLuma.toFixed(1)})`
    );
  }

  console.log(
    JSON.stringify({
      ok: true,
      shader: 'src/shaders/crystalField.wgsl',
      size: [width, height],
      avgRgb: [Number(avgR.toFixed(1)), Number(avgG.toFixed(1)), Number(avgB.toFixed(1))],
      maxLuma: Number(maxLuma.toFixed(1)),
      exports: resolved.functionExports.map((fn) => fn.name)
    })
  );
} finally {
  gpu.dispose();
}
