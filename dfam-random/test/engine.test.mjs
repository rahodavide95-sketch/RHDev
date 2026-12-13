// Test del motore: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadEngine, render, onsets, highLengths, mulberry32 } from "./genexpr-sim.mjs";

const create = loadEngine(fileURLToPath(new URL("../engine.genexpr", import.meta.url)));
const SR = 48000;
const BEAT = 24000; // campioni per beat a 120 bpm e 48 kHz
const SIXTEENTH = BEAT / 4;

// La maggior parte dei test guarda gli impulsi su R e la CV su L (trigside 1).
function engine(overrides = {}, seed = 7) {
  return create({ samplerate: SR, random: mulberry32(seed), overrides: { trigside: 1, ...overrides } });
}

// Step del pattern (0-based) di ogni onset, ricavato dall'uscita out3.
function stepsAt(out, list) {
  return list.map((i) => out.step[i] - 1);
}

test("densita 100%: un impulso esatto per ogni sedicesimo", () => {
  const e = engine({ density: 100 });
  const out = render(e, [{ play: true, beats: 8 }]);
  const on = onsets(out.R);
  assert.equal(on.length, 32);
  assert.equal(on[0], 1); // la rampa parte da 0: il primo campione che avanza e' il numero 1
  // sull'inizio di ogni beat la rampa vale 0 esatto: quel colpo arriva un campione dopo
  for (let k = 1; k < on.length; k++) assert.ok(Math.abs(on[k] - k * SIXTEENTH) <= 1, `onset ${k}: ${on[k]}`);
  // impulsi da 10 ms
  assert.ok(highLengths(out.R).every((len) => len === 480));
  // livello 75% sull'uscita R, niente impulsi su L
  assert.ok(Math.abs(out.R.reduce((a, b) => Math.max(a, b), 0) - 0.75) < 1e-9);
  assert.equal(onsets(out.L.map((v) => (v > 0.74 ? v : 0))).length, 0);
});

test("pattern fisso con mutazione 0: ogni giro uguale al precedente", () => {
  const e = engine({ density: 50, plen: 16, mutate: 0 });
  const out = render(e, [{ play: true, beats: 16 }]); // 4 giri da 16 step
  const on = onsets(out.R);
  const byLoop = [[], [], [], []];
  for (const i of on) byLoop[Math.floor(i / (16 * SIXTEENTH))].push(i % (16 * SIXTEENTH));
  assert.ok(byLoop[0].length > 2 && byLoop[0].length < 15, `step attivi: ${byLoop[0].length}`);
  for (let l = 1; l < 4; l++) {
    // il primo onset del giro 0 cade al campione 1 invece che 0
    assert.deepEqual(byLoop[l].map((x) => Math.floor(x / 10)), byLoop[0].map((x) => Math.floor(x / 10)));
  }
});

test("mutazione 100%: il pattern cambia da un giro all'altro", () => {
  const e = engine({ density: 50, plen: 16, mutate: 100, anchor: 0 });
  const out = render(e, [{ play: true, beats: 16 }]);
  const on = onsets(out.R);
  const loops = [0, 1, 2, 3].map((l) =>
    on.filter((i) => Math.floor(i / (16 * SIXTEENTH)) === l).map((i) => Math.round((i % (16 * SIXTEENTH)) / SIXTEENTH))
  );
  const distinct = new Set(loops.map((x) => x.join(",")));
  assert.ok(distinct.size >= 3, `giri diversi: ${distinct.size}`);
});

test("densita: alzandola si aggiungono colpi senza togliere quelli che c'erano", () => {
  const steps = (density) => {
    const out = render(engine({ density, anchor: 0 }), [{ play: true, beats: 4 }]);
    return new Set(stepsAt(out, onsets(out.R)));
  };
  const low = steps(30);
  const high = steps(70);
  for (const s of low) assert.ok(high.has(s), `step ${s} sparito alzando la densita`);
  assert.ok(high.size > low.size);
});

test("primo step sempre: con densita 0 suona solo lo step 1", () => {
  const out = render(engine({ density: 0, anchor: 1 }), [{ play: true, beats: 8 }]);
  const on = onsets(out.R);
  assert.equal(on.length, 2);
  assert.deepEqual(stepsAt(out, on), [0, 0]);
  const none = render(engine({ density: 0, anchor: 0 }), [{ play: true, beats: 8 }]);
  assert.equal(onsets(none.R).length, 0);
});

test("swing 66%: gli step dispari arrivano in ritardo", () => {
  const out = render(engine({ density: 100, swing: 66 }), [{ play: true, beats: 4 }]);
  const on = onsets(out.R);
  const s = (66 - 50) / 50;
  const expectedOdd = Math.ceil((1 + s) * SIXTEENTH - 1e-9);
  for (const i of on.slice(1)) {
    const inPair = i % (2 * SIXTEENTH);
    assert.ok(inPair <= 1 || Math.abs(inPair - expectedOdd) <= 1, `onset fuori griglia: ${inPair}`);
  }
  assert.equal(on.filter((i) => Math.abs((i % (2 * SIXTEENTH)) - expectedOdd) <= 1).length, 8);
});

test("ratchet x2 al 100%: due colpi per step, a meta step", () => {
  const out = render(engine({ density: 100, ratchet: 100, ratchetmax: 0 }), [{ play: true, beats: 2 }]);
  const on = onsets(out.R);
  assert.equal(on.length, 16);
  for (let k = 1; k < on.length; k++) assert.ok(Math.abs(on[k] - k * (SIXTEENTH / 2)) <= 1);
});

test("ratchet x4 veloci: l'impulso si accorcia e resta un buco tra i colpi", () => {
  // 1/32 a 180 bpm: step di 2000 campioni, colpi ogni 500
  const out = render(engine({ density: 100, ratchet: 100, ratchetmax: 2, steprate: 2 }), [
    { play: true, beats: 4, bpm: 180 },
  ]);
  const on = onsets(out.R);
  const lens = highLengths(out.R);
  assert.equal(lens.length, on.length);
  assert.ok(on.length > 32 * 2, `colpi: ${on.length}`);
  for (let k = 1; k < on.length; k++) {
    const gap = on[k] - on[k - 1];
    assert.ok(gap >= 499, `colpi troppo vicini: ${gap}`);
    assert.ok(lens[k - 1] < gap, `impulsi attaccati: ${lens[k - 1]} campioni con colpi a ${gap}`);
    // dopo il primo beat il device conosce il tempo e accorcia gli impulsi
    if (on[k] > 16000) assert.ok(lens[k - 1] <= gap / 2 + 1, `impulso di ${lens[k - 1]} campioni con colpi a ${gap}`);
  }
  assert.ok(lens.some((len) => len <= 251), "nessun colpo x4 accorciato");
});

test("terzine 1/8T: un colpo ogni 8000 campioni", () => {
  const out = render(engine({ density: 100, steprate: 3 }), [{ play: true, beats: 2 }]);
  const on = onsets(out.R);
  assert.equal(on.length, 6);
  for (let k = 1; k < on.length; k++) assert.ok(Math.abs(on[k] - k * 8000) <= 1);
});

test("stop: nessun impulso a trasporto fermo, e alla ripartenza riparte dallo step 1", () => {
  for (const stopAt of [0.3, 0.75, 0.9, 0.99, 0.995]) {
    const e = engine({ density: 100 });
    const segs = [
      { play: true, beats: 2 + stopAt },
      { play: false, seconds: 1 },
      { play: true, beats: 1 },
    ];
    const out = render(e, segs);
    const on = onsets(out.R);
    const stopSample = Math.round((2 + stopAt) * BEAT);
    const restart = stopSample + SR;
    const during = on.filter((i) => i >= stopSample && i < restart);
    assert.deepEqual(during, [], `impulsi a trasporto fermo (stop a ${stopAt})`);
    const after = on.filter((i) => i >= restart);
    assert.ok(after[0] === restart + 1 || after[0] === restart + 2, `ripartenza a ${after[0] - restart}`);
    assert.equal(out.step[after[0]], 1);
    assert.equal(out.step[stopSample + 5000], 0, "a trasporto fermo lo step mostrato torna a 0");
  }
});

test("partenza a meta battuta: il primo colpo arriva sul sedicesimo successivo ed e' lo step 1", () => {
  const out = render(engine({ density: 0, anchor: 1 }), [{ play: true, beats: 5, startBeat: 2.37 }]);
  const on = onsets(out.R);
  assert.equal(on[0], Math.round((2.5 - 2.37) * BEAT));
  assert.equal(out.step[on[0]], 1);
  assert.equal(on[1] - on[0], 16 * SIXTEENTH);
});

test("seed: stesso seed stesso pattern, seed diverso pattern diverso", () => {
  const pat = (seed, rnd) => {
    const out = render(engine({ density: 50, seed, anchor: 0 }, rnd), [{ play: true, beats: 4 }]);
    return stepsAt(out, onsets(out.R)).join(",");
  };
  assert.equal(pat(42, 1), pat(42, 99));
  const others = new Set([1, 2, 3, 4, 5].map((s) => pat(s, 1)));
  assert.ok(others.size >= 4);
});

test("cambiare il seed mentre suona rigenera il pattern", () => {
  const e = engine({ density: 50, seed: 1, anchor: 0 });
  const out = render(e, [{ play: true, beats: 8 }], {
    onSample: (n, eng) => {
      if (n === 4 * BEAT) eng.P.seed = 2;
    },
  });
  const on = onsets(out.R);
  const first = on.filter((i) => i < 4 * BEAT).map((i) => Math.round(i / SIXTEENTH) % 16);
  const second = on.filter((i) => i >= 4 * BEAT).map((i) => Math.round(i / SIXTEENTH) % 16);
  assert.notDeepEqual(first, second);
});

test("CV: cambia solo sugli step che suonano, a gradini se richiesto", () => {
  const e = engine({ density: 60, cvsteps: 4, cvdepth: 100, cvoffset: 0, anchor: 0 });
  const out = render(e, [{ play: true, beats: 8 }]);
  const on = new Set(onsets(out.R));
  const levels = new Set();
  for (let i = 1; i < out.L.length; i++) {
    if (out.L[i] !== out.L[i - 1]) assert.ok(on.has(i), `CV cambiata al campione ${i} senza colpo`);
    levels.add(Number(out.L[i].toFixed(6)));
  }
  for (const v of levels) {
    assert.ok([0, 0.333333, 0.666667, 1].includes(v), `livello CV inatteso ${v}`);
  }
  assert.ok(levels.size >= 3);
});

test("CV con profondita e offset resta tra -1 e 1", () => {
  // dal primo colpo in poi (prima la CV e' ancora a 0)
  const out = render(engine({ density: 100, cvdepth: 100, cvoffset: 60 }), [{ play: true, beats: 4 }]);
  assert.ok(out.L.slice(1).every((v) => v >= 0.6 - 1e-9 && v <= 1));
  assert.ok(out.L.slice(1).some((v) => v === 1), "la CV dovrebbe arrivare al massimo");
  const neg = render(engine({ density: 100, cvdepth: 50, cvoffset: -100 }), [{ play: true, beats: 4 }]);
  assert.ok(neg.L.slice(1).every((v) => v >= -1 && v <= -0.5 + 1e-9));
});

test("glide: la CV scivola invece di saltare", () => {
  const out = render(engine({ density: 100, cvdepth: 100, glide: 50 }), [{ play: true, beats: 2 }]);
  let maxJump = 0;
  for (let i = 1; i < out.L.length; i++) maxJump = Math.max(maxJump, Math.abs(out.L[i] - out.L[i - 1]));
  assert.ok(maxJump < 0.01, `salto massimo ${maxJump}`);
});

test("uscite scambiate: impulsi su L e CV su R", () => {
  const out = render(engine({ density: 100, trigside: 0 }), [{ play: true, beats: 1 }]);
  assert.equal(onsets(out.L).length, 4);
  assert.ok(highLengths(out.L).every((len) => len === 480));
});

test("tempo diverso e lunga durata: nessun colpo perso dopo 10 minuti", () => {
  const out = render(engine({ density: 100 }), [{ play: true, beats: 1400, bpm: 140 }]);
  assert.equal(onsets(out.R).length, 1400 * 4);
});

test("lunghezza 5 su 1/16: il pattern si ripete ogni 5 step (poliritmo)", () => {
  const out = render(engine({ density: 50, plen: 5, anchor: 1 }), [{ play: true, beats: 10 }]);
  const steps = out.step.filter((s, i) => i % SIXTEENTH === 100);
  for (let i = 5; i < steps.length; i++) assert.equal(steps[i], steps[i - 5]);
  assert.deepEqual(steps.slice(0, 5), [1, 2, 3, 4, 5]);
});

test("uscita mono (L+R): impulsi uguali sui due canali, livello pieno sull'uscita mono di Live", () => {
  const e = create({ samplerate: SR, random: mulberry32(7), overrides: { density: 100 } }); // trigside di partenza: 2
  assert.equal(e.P.trigside, 2);
  const out = render(e, [{ play: true, beats: 2 }]);
  assert.deepEqual(out.L, out.R);
  // Live somma L e R e abbassa di 6 dB quando una traccia stereo va su un'uscita mono
  const mono = out.L.map((v, i) => (v + out.R[i]) * 0.5);
  assert.equal(onsets(mono).length, 8);
  assert.ok(Math.abs(mono.reduce((a, b) => Math.max(a, b), 0) - 0.75) < 1e-9);
  assert.ok(mono.every((v) => v === 0 || Math.abs(v - 0.75) < 1e-9), "nella modalita mono non passa la CV");
});

// Se plugphasor~ dentro Live avanzasse a blocchi (per esempio ogni 64 campioni) invece che a ogni campione,
// il device deve funzionare lo stesso.
for (const stair of [64, 512]) {
  test(`rampa a blocchi di ${stair} campioni: suona a tempo`, () => {
    const out = render(engine({ density: 100 }), [{ play: true, beats: 8 }], { stair });
    const on = onsets(out.R);
    assert.equal(on.length, 32);
    for (let k = 1; k < on.length; k++) {
      const late = on[k] - k * SIXTEENTH;
      assert.ok(late >= 0 && late <= stair + 1, `onset ${k} in ritardo di ${late}`);
    }
    assert.ok(highLengths(out.R).every((len) => len === 480));
  });

  test(`rampa a blocchi di ${stair} campioni: stop e ripartenza`, () => {
    const segs = [{ play: true, beats: 2.6 }, { play: false, seconds: 1 }, { play: true, beats: 1 }];
    const out = render(engine({ density: 100 }), segs, { stair });
    const on = onsets(out.R);
    const stopSample = Math.round(2.6 * BEAT);
    const restart = stopSample + SR;
    assert.deepEqual(on.filter((i) => i >= stopSample && i < restart), []);
    const after = on.filter((i) => i >= restart);
    assert.ok(after[0] - restart <= 2 * stair + 2, `ripartenza in ritardo di ${after[0] - restart}`);
    assert.equal(after.length, 4);
  });
}

test("rampa a blocchi con ratchet x4 veloci: nessun colpo perso", () => {
  const out = render(engine({ density: 100, ratchet: 100, ratchetmax: 2, steprate: 2 }), [
    { play: true, beats: 4, bpm: 180 },
  ], { stair: 64 });
  const on = onsets(out.R);
  const lens = highLengths(out.R);
  assert.equal(lens.length, on.length);
  for (let k = 1; k < on.length; k++) assert.ok(on[k] - on[k - 1] >= 400, `colpi a ${on[k] - on[k - 1]}`);
  assert.ok(on.length >= 32 * 2);
});
