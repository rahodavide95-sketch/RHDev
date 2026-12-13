// Controlli strutturali sul file .amxd generato da build.py: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const bytes = readFileSync(here("../DFAM Random.amxd"));
const engineCode = readFileSync(here("../engine.genexpr"), "utf8");

function decode(buf) {
  const tag = (o) => buf.toString("latin1", o, o + 4);
  assert.equal(tag(0), "ampf");
  assert.equal(buf.readUInt32LE(4), 4);
  const type = tag(8);
  const chunks = {};
  for (let o = 12; o < buf.length; ) {
    const t = tag(o);
    const len = buf.readUInt32LE(o + 4);
    chunks[t] = buf.subarray(o + 8, o + 8 + len);
    o += 8 + len;
  }
  return { type, chunks };
}

const { type, chunks } = decode(bytes);
const json = chunks.ptch.toString("utf8").replace(/\0+$/, "");
const patcher = JSON.parse(json).patcher;
const boxes = (p) => new Map(p.boxes.map(({ box }) => [box.id, box]));
const main = boxes(patcher);
const genBox = [...main.values()].find((b) => b.text === "gen~");

test("contenitore: Max Audio Effect con chunk meta e ptch", () => {
  assert.equal(type, "aaaa");
  assert.equal(chunks.meta.length, 4);
  assert.equal(chunks.ptch.at(-1), 0, "il patch termina con un byte nullo");
  assert.equal(patcher.project.amxdtype, Buffer.from("aaaa").readUInt32BE(0));
  assert.equal(patcher.openinpresentation, 1);
});

function checkLines(p, name) {
  const map = boxes(p);
  assert.equal(map.size, p.boxes.length, `${name}: id duplicati`);
  for (const { patchline } of p.lines) {
    const [src, outlet] = patchline.source;
    const [dst, inlet] = patchline.destination;
    assert.ok(map.has(src), `${name}: sorgente ${src} mancante`);
    assert.ok(map.has(dst), `${name}: destinazione ${dst} mancante`);
    assert.ok(outlet < map.get(src).numoutlets, `${name}: ${src} non ha l'uscita ${outlet}`);
    assert.ok(inlet < map.get(dst).numinlets, `${name}: ${dst} non ha l'ingresso ${inlet}`);
  }
}

test("tutti i collegamenti puntano a oggetti, uscite e ingressi esistenti", () => {
  checkLines(patcher, "device");
  checkLines(genBox.patcher, "gen~");
});

test("il gen~ contiene esattamente engine.genexpr", () => {
  const code = genBox.patcher.boxes.find(({ box }) => box.maxclass === "codebox").box.code;
  assert.equal(code, engineCode);
  assert.equal(genBox.patcher.classnamespace, "dsp.gen");
});

test("ogni parametro mandato al gen~ esiste nel motore", () => {
  const params = new Set([...engineCode.matchAll(/^Param\s+(\w+)\(/gm)].map((m) => m[1]));
  const sent = [...main.values()].filter((b) => b.text?.startsWith("prepend ")).map((b) => b.text.split(" ")[1]);
  assert.equal(sent.length, params.size, "ogni Param ha il suo controllo");
  for (const s of sent) assert.ok(params.has(s), `parametro ${s} sconosciuto al motore`);
  for (const p of params) assert.ok(sent.includes(p), `Param ${p} senza controllo`);
});

test("valori iniziali dei controlli uguali ai default del motore", () => {
  const defaults = Object.fromEntries(
    [...engineCode.matchAll(/^Param\s+(\w+)\(([^)]*)\)/gm)].map((m) => [m[1], Number(m[2])])
  );
  const target = new Map();
  for (const { patchline } of patcher.lines) {
    const dst = main.get(patchline.destination[0]);
    if (dst.text?.startsWith("prepend ")) target.set(patchline.source[0], dst.text.split(" ")[1]);
  }
  for (const [id, param] of target) {
    const v = main.get(id).saved_attribute_attributes.valueof;
    assert.equal(v.parameter_initial[0], defaults[param], `${param}: iniziale ${v.parameter_initial[0]}`);
  }
});

test("nomi dei parametri unici (Live li usa per automazioni e mappature)", () => {
  const longs = [];
  const shorts = [];
  for (const b of main.values()) {
    if (!b.parameter_enable) continue;
    const v = b.saved_attribute_attributes.valueof;
    longs.push(v.parameter_longname);
    shorts.push(v.parameter_shortname);
    if (v.parameter_type !== 2) {
      assert.ok(v.parameter_mmin <= v.parameter_initial[0] && v.parameter_initial[0] <= v.parameter_mmax);
    } else {
      assert.ok(v.parameter_initial[0] < v.parameter_enum.length);
    }
  }
  assert.equal(new Set(longs).size, longs.length);
  assert.equal(new Set(shorts).size, shorts.length);
  assert.equal(longs.length, 16);
});

test("interfaccia dentro l'area del device e senza sovrapposizioni", () => {
  const rects = [...main.values()].filter((b) => b.presentation === 1).map((b) => [b.id, b.presentation_rect]);
  for (const [id, [x, y, w, h]] of rects) {
    assert.ok(x >= 0 && y >= 0 && x + w <= patcher.devicewidth && y + h <= 169, `${id} fuori dall'area`);
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const [a, ra] = rects[i];
      const [b, rb] = rects[j];
      const overlap =
        ra[0] < rb[0] + rb[2] && rb[0] < ra[0] + ra[2] && ra[1] < rb[1] + rb[3] && rb[1] < ra[1] + ra[3];
      assert.ok(!overlap, `${main.get(a).maxclass} ${a} si sovrappone a ${main.get(b).maxclass} ${b}`);
    }
  }
});
