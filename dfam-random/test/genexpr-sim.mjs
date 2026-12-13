// Esegue engine.genexpr in Node, campione per campione, per controllarne la logica.
// Traduce il sottoinsieme di GenExpr usato dal motore (Param, History, Data,
// funzioni, if/else, for, ternari) in JavaScript. Non verifica la sintassi di Max:
// quella si vede solo aprendo il device in Live.
import { readFileSync } from "node:fs";

const RESERVED = new Set(["in1", "out1", "out2", "out3", "return", "if", "else", "for"]);

function assignedNames(code) {
  const names = new Set();
  const re = /(?<![A-Za-z0-9_.])([A-Za-z_]\w*)\s*(?:\+=|-=|\*=|\/=|=(?!=))/g;
  for (const m of code.matchAll(re)) names.add(m[1]);
  return names;
}

export function loadEngine(path) {
  const src = readFileSync(path, "utf8").replace(/\/\/[^\n]*/g, "");
  const params = {};
  const histories = {};
  const datas = {};
  const functions = [];
  let body = src;

  body = body.replace(/^\s*Param\s+(\w+)\(([^)]*)\)\s*;/gm, (_, n, v) => {
    params[n] = Number(v);
    return "";
  });
  body = body.replace(/^\s*History\s+(\w+)\(([^)]*)\)\s*;/gm, (_, n, v) => {
    histories[n] = Number(v);
    return "";
  });
  body = body.replace(/^\s*Data\s+(\w+)\(([^)]*)\)\s*;/gm, (_, n, v) => {
    datas[n] = Number(v);
    return "";
  });
  body = body.replace(/^(\w+)\(([^)]*)\)\s*\{([\s\S]*?)^\}/gm, (_, n, args, fbody) => {
    const argList = args.split(",").map((a) => a.trim());
    const locals = [...assignedNames(fbody)].filter((x) => !argList.includes(x));
    functions.push(
      `function ${n}(${argList.join(", ")}) {\n${locals.length ? `let ${locals.join(", ")};` : ""}\n${fbody}\n}`
    );
    return "";
  });

  const skip = new Set([...Object.keys(params), ...Object.keys(histories), ...RESERVED]);
  const locals = [...assignedNames(body)].filter((x) => !skip.has(x));

  const js = `
"use strict";
const sin = Math.sin, floor = Math.floor, exp = Math.exp, min = Math.min, max = Math.max, abs = Math.abs;
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
const mstosamps = (ms) => ms * samplerate / 1000;
const peek = (d, i) => { i = Math.floor(i); return i >= 0 && i < d.length ? d[i] : 0; };
const poke = (d, v, i) => { i = Math.floor(i); if (i >= 0 && i < d.length) d[i] = v; };
${functions.join("\n")}
${Object.entries(histories).map(([n, v]) => `let ${n} = ${v};`).join("\n")}
${Object.entries(datas).map(([n, v]) => `const ${n} = new Float64Array(${v});`).join("\n")}
return function process(in1) {
  const { ${Object.keys(params).join(", ")} } = P;
  let out1 = 0, out2 = 0, out3 = 0;
  let ${locals.join(", ")};
  ${body}
  return [Number(out1), Number(out2), Number(out3)];
};`;

  return function create({ samplerate = 48000, random = Math.random, overrides = {} } = {}) {
    const P = { ...params, ...overrides };
    const noise = () => random() * 2 - 1;
    const process = new Function("P", "samplerate", "noise", js)(P, samplerate, noise);
    return { P, process };
  };
}

// Generatore pseudo-casuale riproducibile per i test.
export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Simula plugphasor~: rampa 0..1 per beat mentre Live suona, 0 a trasporto fermo.
// segments: [{ play: true, beats: 8, startBeat: 0, bpm: 120 }, { play: false, seconds: 1 }]
// stair: se > 1, la fase si aggiorna solo ogni "stair" campioni (rampa a blocchi).
export function render(engine, segments, { samplerate = 48000, onSample, stair = 1 } = {}) {
  const out = { L: [], R: [], step: [] };
  let n = 0;
  for (const seg of segments) {
    if (seg.play) {
      const bpm = seg.bpm ?? 120;
      const sampsPerBeat = (samplerate * 60) / bpm;
      const total = Math.round(seg.beats * sampsPerBeat);
      const startSamp = (seg.startBeat ?? 0) * sampsPerBeat;
      for (let i = 0; i < total; i++) {
        const held = stair > 1 ? i - ((n + i - i) % stair) : i;
        const pos = (startSamp + Math.max(held, 0)) / sampsPerBeat;
        const ph = pos - Math.floor(pos);
        push(ph);
      }
    } else {
      const total = Math.round((seg.seconds ?? 1) * samplerate);
      for (let i = 0; i < total; i++) push(0);
    }
  }
  return out;

  function push(ph) {
    if (onSample) onSample(n, engine);
    const [l, r, s] = engine.process(ph);
    out.L.push(l);
    out.R.push(r);
    out.step.push(s);
    n++;
  }
}

export function onsets(signal, threshold = 0.05) {
  const result = [];
  let prev = 0;
  for (let i = 0; i < signal.length; i++) {
    if (signal[i] > threshold && prev <= threshold) result.push(i);
    prev = signal[i];
  }
  return result;
}

export function highLengths(signal, threshold = 0.05) {
  const result = [];
  let len = 0;
  for (const v of signal) {
    if (v > threshold) len++;
    else if (len) {
      result.push(len);
      len = 0;
    }
  }
  if (len) result.push(len);
  return result;
}
