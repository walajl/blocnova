// Runs a model directory in TF.js (the app's own packages, CPU backend) on x.bin
// (float32 N x 224 x 224 x 3) and writes y_tfjs.bin (float32 N x 1024).
// usage: node parite.cjs <model dir> <x.bin> <out.bin>
const fs = require('fs');
const path = require('path');
const NM = path.join(__dirname, '..', '..', 'node_modules', '@tensorflow') + '/';
const tf = require(NM + 'tfjs-core');
require(NM + 'tfjs-backend-cpu');
const { loadGraphModel } = require(NM + 'tfjs-converter');

(async () => {
  const [dir, xin, out] = process.argv.slice(2);
  await tf.setBackend('cpu');
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'), 'utf8'));
  const specs = m.weightsManifest.flatMap((g) => g.weights);
  const bufs = m.weightsManifest.flatMap((g) => g.paths.map((p) => fs.readFileSync(path.join(dir, p))));
  const all = Buffer.concat(bufs);
  const weightData = all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
  const model = await loadGraphModel({
    load: async () => ({ modelTopology: m.modelTopology, weightSpecs: specs, weightData, format: m.format, generatedBy: m.generatedBy, convertedBy: m.convertedBy, signature: m.signature }),
  });
  const xb = fs.readFileSync(xin);
  const x = new Float32Array(xb.buffer, xb.byteOffset, xb.byteLength / 4);
  const n = x.length / (224 * 224 * 3);
  const y = model.predict(tf.tensor4d(x, [n, 224, 224, 3])).dataSync();
  fs.writeFileSync(out, Buffer.from(y.buffer, y.byteOffset, y.byteLength));
  console.log('tfjs', tf.getBackend(), n, 'x', y.length / n);
})();
