import { alertMix, limit, spacing } from './mixer';
// node --import tsx src/audio/render-check.ts [--pcm-only | dev-audio URL]
import { chromium } from '@playwright/test';
import { write, perform, rate } from './music';
import { worlds } from './worlds';
import { effects, sound, weapons } from './synth';

function benchmark() {
  const runs = [];
  for (let k = 0; k < 4; k++) {
    const start = performance.now();
    for (let i = 0; i < 180; i++) {
      const track = (['march','neon','drone'] as const)[i%3]!;
      const scene = (['menu','battle','boss'] as const)[Math.floor(i/3)%3]!;
      perform(write(track,scene,i,.8,1+5*(i%10))).work(() => true);
    }
    if (k) runs.push((performance.now()-start)/180);
  }
  console.log('Warm ms/bar', runs, 'mean', runs.reduce((a,b) => a+b)/runs.length);
}

// Compare time-frequency energy in 1024-sample Hann windows. Bin 7 starts
// at 152 Hz. Group into thirds of an octave and retain the onset pattern.
const N = 1024, windowGain = Float64Array.from({length:N}, (_,i) => .5-.5*Math.cos(2*Math.PI*i/N));
const re = new Float64Array(N), im = new Float64Array(N);
function fingerprint(data: Float32Array, frames: number) {
  const bins = new Float64Array(frames*32);
  let high = 0, total = 0;
  for (let start = -N/2; start < data.length; start += N/2) {
    im.fill(0);
    for (let i = 0, j = 0; i < N; i++) {
      re[j] = (data[start+i] ?? 0)*windowGain[i]!;
      let bit = N/2;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j ^= bit;
    }
    for (let width = 1; width < N; width *= 2) {
      for (let k = 0; k < width; k++) {
        const c = Math.cos(Math.PI*k/width), s = -Math.sin(Math.PI*k/width);
        for (let a = k; a < N; a += 2*width) {
          const b = a+width, x = c*re[b]!-s*im[b]!, y = s*re[b]!+c*im[b]!;
          re[b] = re[a]!-x; im[b] = im[a]!-y;
          re[a]! += x; im[a]! += y;
        }
      }
    }
    const frame = Math.min(frames-1, Math.floor((start+N/2)*frames/data.length));
    for (let i = 1; i < N/2; i++) {
      const energy = re[i]!**2 + im[i]!**2;
      bins[32*frame+Math.floor(3*Math.log2(i))]! += energy;
      total += energy;
      if (i >= 7) high += energy;
    }
  }
  return { vector: bins.map(Math.sqrt), phone: Math.round(100*high/total) };
}

function measure(name: string, data: Float32Array, frames: number) {
  let peak = 0, energy = 0;
  for (const x of data) { peak = Math.max(peak,Math.abs(x)); energy += x*x; }
  const rmsDB = 10*Math.log10(energy/data.length);
  if (!(peak < .98 && rmsDB > -75)) throw Error('Bad PCM ' + name);
  return { name, peak: +peak.toFixed(3), rmsDB: +rmsDB.toFixed(1), ...fingerprint(data,frames) };
}

function compare(rows: ReturnType<typeof measure>[]) {
  const dot = (a: Float64Array, b: Float64Array) => a.reduce((v,x,i) => v+x*b[i]!,0);
  console.table(rows.map(({vector:a,...stats}) => {
    let similarity = -1, nearest = '';
    for (const {vector:b,name} of rows) if (a !== b) {
      const cosine = dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
      if (cosine > similarity) { similarity = cosine; nearest = name; }
    }
    if (!(stats.phone >= 10 && similarity < .98)) throw Error('Check separation/phone ' + stats.name);
    return { ...stats, nearest, similarity: +similarity.toFixed(3) };
  }));
}

// Dry, full-slider stress estimate. Repeat as fast as the cooldown and the
// two voices of a sound allow, at the gain of a crowded frame. Include
// attack/release of the two ducking buses but omit room and pitch jitter.
function stress(key: 'boss-mark'|'boss-warning'|'threat') {
  const bar = perform(write('neon','boss',0,1,11));
  bar.work(() => true);
  const music = bar.channels[0], combat = new Float32Array(music.length);
  for (const k of ['arc-coil','seeker-missiles','siege-rocket','small','medium','large','hit','death','power-hit'] as const) {
    const data = sound(k);
    const step = Math.ceil(Math.max((spacing[k] ?? .055)*rate, data.length/2));
    for (let t = 0; t < combat.length; t += step) {
      for (let j = 0; j < data.length && t+j < combat.length; j++) combat[t+j]! += 1.48*data[j]!;
    }
  }
  const signal = sound(key), start = Math.round(.5*rate);
  let cue = 0, backing = 0, peak = 0, raw = 0;
  for (let i = 0; i < combat.length; i++) {
    const j = i-start, t = j/rate;
    const dip = (target: number, attack: number, hold: number, release: number) => t < 0 ? 1 :
      1-(1-target)*(1-Math.exp(-t/attack))*Math.exp(-Math.max(0,t-hold*signal.length/rate)/release);
    const bed = music[i]!*dip(alertMix.music,.012,.75,.17) + combat[i]!*dip(alertMix.combat,alertMix.attack,.86,.095);
    const value = bed+(signal[j] ?? 0);
    raw = Math.max(raw,Math.abs(value));
    peak = Math.max(peak,Math.abs(limit(value)));
    if (j >= 0 && j < signal.length) { cue += signal[j]!**2; backing += bed**2; }
  }
  const margin = 10*Math.log10(cue/backing);
  console.log(key, 'dry peak', raw.toFixed(3), 'limited',peak.toFixed(3),'cue over backing dB',margin.toFixed(1));
  if (!(peak < .98 && margin > 0)) throw Error('Masked alert '+key);
}

benchmark();
stress('boss-mark');
stress('boss-warning');
stress('threat');
const cues = effects.map(k => measure(k,sound(k),16));
console.log('Effects', cues.length, 'max peak', Math.max(...cues.map(c => c.peak)));
compare(cues.filter(c => weapons.some(k => k === c.name)));
console.table(cues.filter(c => /boss|chest|crate|threat|whistle/.test(c.name)).map(c => ({
  name: c.name, peak:c.peak, rmsDB:c.rmsDB, phone:c.phone,
})));
compare(worlds.map(({name},i) => {
  const stage = i*5+1, bars = 16;
  const length = Math.ceil(rate*(bars*write('march','battle',0,.5,stage).length+1.2));
  const left = new Float32Array(length), right = new Float32Array(length);
  for (let b = 0; b < bars; b++) {
    const bar = perform(write('march','battle',b,.5,stage));
    bar.work(() => true);
    const start = Math.round(b*bar.seconds*rate);
    for (let j = 0; j < bar.channels[0].length; j++) {
      left[start+j]! += bar.channels[0][j]!;
      right[start+j]! += bar.channels[1][j]!;
    }
  }
  const stereo = new Float32Array(length*2);
  stereo.set(left); stereo.set(right,length);
  return measure(name,stereo,bars*16);
}));

if (process.argv[2] !== '--pcm-only') {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', console.error);
    await page.goto(process.argv[2] ?? 'http://localhost:5178/prismwatch-15/dev-audio.html');
    const rows = await page.evaluate<{name: string; pass: boolean}[]>('window.renderCheck()');
    console.table(rows);
    if (!rows.length || rows.some(r => !r.pass)) throw Error('Audio render failed');
  } finally {
    await browser.close();
  }
}
