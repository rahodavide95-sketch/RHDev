#!/usr/bin/env python3
"""Costruisce "DFAM Random.amxd" (Max Audio Effect per Ableton Live).

Il device e' un patcher Max con:
  plugphasor~ -> gen~ (motore in engine.genexpr) -> plugout~ (L/R della traccia)
  e i controlli live.* che mandano i parametri al gen~.

Uso: python3 build.py   (scrive "DFAM Random.amxd" accanto a questo file)
"""
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "DFAM Random.amxd"
DEVICE_WIDTH = 596

APPVERSION = {"major": 8, "minor": 6, "revision": 0, "architecture": "x64", "modernui": 1}

# Controlli: (param gen~, tipo, nome lungo, nome breve, min, max, iniziale, unita, voci, rettangolo presentazione)
# unita: 0 int, 2 tempo (ms), 5 percento
DIAL_W, DIAL_H = 44, 48
CONTROLS = [
    # RITMO
    ("steprate", "menu", "Rate", "Rate", None, None, 1, None, ["1/8", "1/16", "1/32", "1/8T", "1/16T"], [8, 31, 60, 15]),
    ("plen", "numbox", "Steps", "Passi", 1, 64, 16, 0, None, [8, 65, 60, 15]),
    ("seed", "numbox", "Seed", "Seed", 0, 9999, 1, 0, None, [8, 99, 60, 15]),
    ("density", "dial", "Density", "Densità", 0, 100, 50, 5, None, [80, 17, DIAL_W, DIAL_H]),
    ("mutate", "dial", "Mutation", "Mutazione", 0, 100, 0, 5, None, [130, 17, DIAL_W, DIAL_H]),
    ("swing", "dial", "Swing", "Swing", 50, 75, 50, 5, None, [180, 17, DIAL_W, DIAL_H]),
    ("ratchet", "dial", "Ratchet", "Ratchet", 0, 100, 0, 5, None, [230, 17, DIAL_W, DIAL_H]),
    ("anchor", "menu", "First Step", "Primo step", None, None, 1, None, ["libero", "sempre"], [80, 99, 90, 15]),
    ("ratchetmax", "menu", "Ratchet Max", "Ratchet max", None, None, 0, None, ["x2", "fino a x3", "fino a x4"], [180, 99, 94, 15]),
    # CV
    ("cvdepth", "dial", "CV Depth", "Profondità", 0, 100, 50, 5, None, [300, 17, DIAL_W, DIAL_H]),
    ("cvoffset", "dial", "CV Offset", "Offset", -100, 100, 0, 5, None, [350, 17, DIAL_W, DIAL_H]),
    ("glide", "dial", "Glide", "Glide", 0, 500, 0, 2, None, [300, 85, DIAL_W, DIAL_H]),
    ("cvsteps", "numbox", "CV Steps", "Gradini", 0, 24, 0, 0, None, [350, 99, 44, 15]),
    # USCITA
    ("trglevel", "dial", "Level", "Livello", 0, 100, 80, 5, None, [420, 17, DIAL_W, DIAL_H]),
    ("pwidth", "dial", "Pulse Width", "Impulso", 1, 50, 10, 2, None, [470, 17, DIAL_W, DIAL_H]),
    ("trigside", "menu", "Trigger Out", "Trigger su", None, None, 1, None, ["L (Out 3)", "R (Out 4)"], [420, 99, 94, 15]),
]

# Etichette in presentazione: (testo, rettangolo, dimensione font)
LABELS = [
    ("RITMO", [8, 2, 120, 14], 10.0),
    ("CV", [300, 2, 100, 14], 10.0),
    ("USCITA", [420, 2, 100, 14], 10.0),
    ("Rate", [8, 17, 60, 13], 9.0),
    ("Passi", [8, 51, 60, 13], 9.0),
    ("Seed", [8, 85, 60, 13], 9.0),
    ("Primo step", [80, 85, 90, 13], 9.0),
    ("Ratchet max", [180, 85, 94, 13], 9.0),
    ("Gradini", [350, 85, 50, 13], 9.0),
    ("Trigger su", [420, 85, 94, 13], 9.0),
    ("L", [534, 120, 12, 13], 9.0),
    ("R", [548, 120, 12, 13], 9.0),
    ("Step", [564, 17, 30, 13], 9.0),
    ("Traccia audio → Audio To: Ext. Out 3/4, volume 0 dB. Impulsi al DFAM su ADV/CLOCK, CV a scelta su VCO, VELOCITY o VCF.",
     [8, 146, 580, 14], 9.0),
]


class Patch:
    def __init__(self):
        self.boxes = []
        self.lines = []
        self.n = 0

    def box(self, maxclass, numinlets, numoutlets, outlettype, rect, **attrs):
        self.n += 1
        bid = f"obj-{self.n}"
        b = {
            "id": bid,
            "maxclass": maxclass,
            "numinlets": numinlets,
            "numoutlets": numoutlets,
            "patching_rect": [float(v) for v in rect],
        }
        if numoutlets:
            b["outlettype"] = outlettype
        b.update(attrs)
        self.boxes.append({"box": b})
        return bid

    def obj(self, text, numinlets, numoutlets, outlettype, rect, **attrs):
        return self.box("newobj", numinlets, numoutlets, outlettype, rect, text=text, **attrs)

    def connect(self, src, outlet, dst, inlet):
        self.lines.append({"patchline": {"source": [src, outlet], "destination": [dst, inlet]}})


def gen_patcher(code):
    g = Patch()
    inp = g.obj("in 1", 0, 1, [""], [20, 20, 30, 22])
    cb = g.box("codebox", 1, 3, ["", "", ""], [20, 60, 640, 760],
               code=code, fontface=0, fontname="<Monospaced>", fontsize=12.0)
    outs = [g.obj(f"out {i + 1}", 1, 0, [], [20 + i * 160, 840, 37, 22]) for i in range(3)]
    g.connect(inp, 0, cb, 0)
    for i, o in enumerate(outs):
        g.connect(cb, i, o, 0)
    return {
        "fileversion": 1,
        "appversion": APPVERSION,
        "classnamespace": "dsp.gen",
        "rect": [100.0, 100.0, 700.0, 900.0],
        "bglocked": 0,
        "openinpresentation": 0,
        "default_fontsize": 12.0,
        "default_fontface": 0,
        "default_fontname": "Arial",
        "gridonopen": 1,
        "gridsize": [15.0, 15.0],
        "gridsnaponopen": 1,
        "objectsnaponopen": 1,
        "statusbarvisible": 2,
        "toolbarvisible": 1,
        "boxes": g.boxes,
        "lines": g.lines,
    }


def control_box(p, ctl, x, y):
    gp, kind, longname, shortname, lo, hi, initial, unit, items, prect = ctl
    valueof = {
        "parameter_longname": longname,
        "parameter_shortname": shortname,
        "parameter_initial_enable": 1,
        "parameter_initial": [initial],
    }
    common = dict(parameter_enable=1, presentation=1,
                  presentation_rect=[float(v) for v in prect], varname=longname.replace(" ", "_"))
    if kind == "dial":
        valueof.update(parameter_type=0, parameter_mmin=float(lo), parameter_mmax=float(hi), parameter_unitstyle=unit)
        if gp == "glide":
            valueof["parameter_exponent"] = 2.0
        return p.box("live.dial", 1, 2, ["", "float"], [x, y, DIAL_W, DIAL_H],
                     saved_attribute_attributes={"valueof": valueof}, **common)
    if kind == "numbox":
        valueof.update(parameter_type=1, parameter_mmin=float(lo), parameter_mmax=float(hi), parameter_unitstyle=unit)
        return p.box("live.numbox", 1, 2, ["", "float"], [x, y, prect[2], 15],
                     saved_attribute_attributes={"valueof": valueof}, **common)
    if kind == "menu":
        valueof.update(parameter_type=2, parameter_enum=items, parameter_mmax=len(items) - 1)
        return p.box("live.menu", 1, 3, ["", "", "float"], [x, y, prect[2], 15],
                     saved_attribute_attributes={"valueof": valueof}, **common)
    raise ValueError(kind)


def build():
    code = (HERE / "engine.genexpr").read_text(encoding="utf-8")
    p = Patch()

    p.box("comment", 1, 0, [], [20, 10, 560, 20],
          text="DFAM Random: sequencer casuale per Moog DFAM via uscite DC-coupled. Motore in gen~ (engine.genexpr).")

    # trasporto e motore
    phasor = p.obj("plugphasor~", 1, 1, ["signal"], [20, 420, 80, 22])
    gen = p.obj("gen~", 1, 3, ["signal", "signal", "signal"], [20, 470, 220, 22], patcher=gen_patcher(code))
    out = p.obj("plugout~", 2, 2, ["signal", "signal"], [20, 560, 160, 22])
    snap = p.obj("snapshot~ 50", 2, 1, ["float"], [260, 520, 80, 22])
    p.connect(phasor, 0, gen, 0)
    p.connect(gen, 0, out, 0)
    p.connect(gen, 1, out, 1)
    p.connect(gen, 2, snap, 0)

    meter_l = p.box("live.meter~", 1, 1, ["list"], [380, 520, 8, 60], presentation=1,
                    presentation_rect=[534.0, 17.0, 10.0, 101.0])
    meter_r = p.box("live.meter~", 1, 1, ["list"], [396, 520, 8, 60], presentation=1,
                    presentation_rect=[548.0, 17.0, 10.0, 101.0])
    p.connect(gen, 0, meter_l, 0)
    p.connect(gen, 1, meter_r, 0)
    step = p.box("number", 1, 2, ["", "bang"], [260, 560, 50, 22], parameter_enable=0, presentation=1,
                 presentation_rect=[564.0, 31.0, 30.0, 18.0], fontsize=10.0)
    p.connect(snap, 0, step, 0)

    # all'apertura del device ogni controllo rimanda il suo valore al motore
    thisdev = p.obj("live.thisdevice", 1, 3, ["bang", "int", "int"], [20, 50, 100, 22])
    init = p.obj("t b", 1, 1, ["bang"], [20, 80, 30, 22])
    p.connect(thisdev, 0, init, 0)

    seed_box = None
    for i, ctl in enumerate(CONTROLS):
        x = 140 + (i % 8) * 110
        y = 120 + (i // 8) * 140
        ui = control_box(p, ctl, x, y)
        pre = p.obj(f"prepend {ctl[0]}", 2, 1, [""], [x, y + 70, 100, 22])
        p.connect(init, 0, ui, 0)
        p.connect(ui, 0, pre, 0)
        p.connect(pre, 0, gen, 0)
        if ctl[0] == "seed":
            seed_box = ui

    # tasto "Nuovo": sceglie un seed a caso
    new_btn = p.box("live.text", 1, 2, ["", ""], [20, 160, 60, 16], parameter_enable=0, mode=0,
                    text="Nuovo", texton="Nuovo", presentation=1, presentation_rect=[8.0, 118.0, 60.0, 16.0])
    trig = p.obj("t b", 1, 1, ["bang"], [20, 190, 30, 22])
    rnd = p.obj("random 10000", 2, 1, ["int"], [20, 220, 85, 22])
    p.connect(new_btn, 0, trig, 0)
    p.connect(trig, 0, rnd, 0)
    p.connect(rnd, 0, seed_box, 0)

    for text, rect, size in LABELS:
        p.box("live.comment", 1, 0, [], [700, 20 + 20 * LABELS.index((text, rect, size)), rect[2], rect[3]],
              text=text, presentation=1, presentation_rect=[float(v) for v in rect], fontsize=size)

    return {
        "patcher": {
            "fileversion": 1,
            "appversion": APPVERSION,
            "classnamespace": "box",
            "rect": [80.0, 80.0, 1100.0, 640.0],
            "openrect": [0.0, 0.0, float(DEVICE_WIDTH), 169.0],
            "bglocked": 0,
            "openinpresentation": 1,
            "default_fontsize": 10.0,
            "default_fontface": 0,
            "default_fontname": "Arial Bold",
            "gridonopen": 1,
            "gridsize": [8.0, 8.0],
            "gridsnaponopen": 1,
            "objectsnaponopen": 1,
            "statusbarvisible": 2,
            "toolbarvisible": 1,
            "devicewidth": float(DEVICE_WIDTH),
            "description": "Sequencer casuale per Moog DFAM: impulsi e CV su uscite DC-coupled.",
            "digest": "",
            "tags": "",
            "style": "",
            "subpatcher_template": "",
            "boxes": p.boxes,
            "lines": p.lines,
            "dependency_cache": [],
            "latency": 0,
            "is_mpe": 0,
            "minimum_live_version": "",
            "minimum_max_version": "",
            "platform_compatibility": 0,
            "project": {
                "version": 1,
                "amxdtype": 1633771873,
                "readonly": 0,
                "devpathtype": 0,
                "devpath": ".",
                "autoorganize": 1,
                "hideprojectwindow": 1,
                "autolocalize": 0,
                "contents": {"patchers": {}},
                "layout": {},
                "searchpath": {},
            },
            "autosave": 0,
        }
    }


def encode_amxd(patcher, device_type=b"aaaa"):
    text = json.dumps(patcher, indent="\t", ensure_ascii=False).encode("utf-8") + b"\n"
    payload = text + b"\x00"
    header = b"ampf" + struct.pack("<I", 4) + device_type
    meta = b"meta" + struct.pack("<I", 4) + struct.pack("<I", 0)
    ptch = b"ptch" + struct.pack("<I", len(payload)) + payload
    return header + meta + ptch


if __name__ == "__main__":
    data = encode_amxd(build())
    OUT.write_bytes(data)
    print(f"scritto {OUT.name} ({len(data)} byte)")
