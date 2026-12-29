// Writes fixtures/basic-pitch.json: what the unmodified package outputs, on its own CPU backend, for a SYNTHETIC sound.
// Slow (about a minute). Run: node tools/make-basic-pitch-fixture.cjs
const fs = require('node:fs');
const path = require('node:path');
const tf = require('@tensorflow/tfjs');
const { BasicPitch, noteFramesToTime, outputToNotesPoly } = require('@spotify/basic-pitch');

(async () => {
  const { syntheticPlucks } = await import('../packages/core/test/synthetic.ts');
  const plucks = [{ midi: 40, onset: 0.5 }, { midi: 52, onset: 1.2 }, { midi: 59, onset: 1.9 }, { midi: 64, onset: 2.6 }, { midi: 76, onset: 3.3 }];
  const audio = syntheticPlucks(plucks, 4.5, 22050);
  const folder = path.join(path.dirname(require.resolve('@spotify/basic-pitch/package.json')), 'model');
  const json = JSON.parse(fs.readFileSync(`${folder}/model.json`, 'utf8'));
  const weights = new Uint8Array(fs.readFileSync(`${folder}/group1-shard1of1.bin`)).buffer;
  await tf.setBackend('cpu');
  const model = tf.loadGraphModel(tf.io.fromMemory({ modelTopology: json.modelTopology, weightSpecs: json.weightsManifest[0].weights, weightData: weights }));
  const frames = [];
  const onsets = [];
  await new BasicPitch(model).evaluateModel(audio, (f, o) => { frames.push(...f); onsets.push(...o); }, () => {});
  const sparse = rows => rows.flatMap((row, t) => row.flatMap((v, p) => (v > 0.3 ? [[t, p, Number(v.toFixed(4))]] : [])));
  const notes = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 11)).map(n => [Number(n.startTimeSeconds.toFixed(5)), n.pitchMidi]);
  fs.writeFileSync(path.join(__dirname, '../fixtures/basic-pitch.json'), JSON.stringify({ plucks, seconds: 4.5, rows: frames.length, frames: sparse(frames), onsets: sparse(onsets), notes }));
  console.log(frames.length, 'rows', notes);
})();
