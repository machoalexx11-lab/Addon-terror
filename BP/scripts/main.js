import { world, system, BlockPermutation } from "@minecraft/server";

const activos = new Set();
const FRASES = ["Te veo...", "No voltees.", "Estoy detrás de ti.", "¿Por qué tiemblas?", "Hoy no vas a dormir."];
const ANTORCHAS = new Set(["minecraft:torch", "minecraft:soul_torch", "minecraft:copper_torch"]);
const APAGADAS = "terror:antorchas";
const CUADROS = 12;
const LETREROS = ["Hola", "te veo", "¿donde estas?", "why I am so very guapo ya tu sabes"];

// Pone un letrero de pie frente al jugador con un mensaje
function dejarLetrero(p) {
  try {
    const v = p.getViewDirection(), l = Math.hypot(v.x, v.z) || 1, o = p.location;
    for (const d of [5, 4, 3]) {
      const x = Math.floor(o.x + (v.x / l) * d) + 0.5, z = Math.floor(o.z + (v.z / l) * d) + 0.5;
      const y = Math.floor(o.y);
      const suelo = p.dimension.getBlock({ x, y: y - 1, z }), a = p.dimension.getBlock({ x, y, z });
      if (suelo && !suelo.isAir && !suelo.isLiquid && a?.isAir) {
        const dir = Math.floor(Math.random() * 16);
        a.setPermutation(BlockPermutation.resolve("minecraft:standing_sign", { ground_sign_direction: dir }));
        const texto = LETREROS[Math.floor(Math.random() * LETREROS.length)];
        a.getComponent("minecraft:sign")?.setText(texto, "Front");
        return;
      }
    }
  } catch {}
}

function puntoDetras(p) {
  const v = p.getViewDirection();
  const l = Math.hypot(v.x, v.z) || 1;
  for (const d of [12, 9, 6]) {
    const x = p.location.x - (v.x / l) * d, z = p.location.z - (v.z / l) * d;
    for (let dy = 4; dy >= -4; dy--) {
      const y = Math.floor(p.location.y) + dy;
      try {
        const suelo = p.dimension.getBlock({ x, y: y - 1, z });
        const a = p.dimension.getBlock({ x, y, z });
        const b = p.dimension.getBlock({ x, y: y + 1, z });
        if (suelo && !suelo.isAir && !suelo.isLiquid && a?.isAir && b?.isAir) return { x, y, z };
      } catch {}
    }
  }
  return undefined;
}

function loMira(p, s) {
  const o = p.getHeadLocation(), a = s.location, v = p.getViewDirection();
  const x = a.x - o.x, y = a.y + 1.8 - o.y, z = a.z - o.z;
  const d = Math.hypot(x, y, z) || 1;
  if (d > 40 || (v.x * x + v.y * y + v.z * z) / d < 0.85) return false;
  return !p.dimension.getBlockFromRay(o, { x: x / d, y: y / d, z: z / d }, { maxDistance: d, includeLiquidBlocks: false, includePassableBlocks: false });
}

function hablar(p) {
  const i = Math.floor(Math.random() * FRASES.length);
  p.playSound("terror.voz" + (i + 1), { volume: 1 });
  p.sendMessage("§4§o" + FRASES[i]);
}

function pasos(p) {
  [6, 5, 4, 3, 2].forEach((d, i) => system.runTimeout(() => {
    try {
      const v = p.getViewDirection(), l = Math.hypot(v.x, v.z) || 1, o = p.location;
      p.playSound("mob.irongolem.walk", { location: { x: o.x - (v.x / l) * d, y: o.y, z: o.z - (v.z / l) * d }, volume: 1, pitch: 0.6 });
    } catch {}
  }, i * 12));
}

function leerApagadas() {
  try { return JSON.parse(world.getDynamicProperty(APAGADAS) ?? "[]"); } catch { return []; }
}

function apagarAntorchas(p) {
  const o = p.location, halladas = [];
  for (let dx = -7; dx <= 7; dx++)
    for (let dy = -3; dy <= 3; dy++)
      for (let dz = -7; dz <= 7; dz++) {
        try {
          const b = p.dimension.getBlock({ x: o.x + dx, y: o.y + dy, z: o.z + dz });
          if (b && ANTORCHAS.has(b.typeId)) halladas.push({ b, d: Math.hypot(dx, dy, dz) });
        } catch {}
      }
  halladas.sort((a, c) => c.d - a.d).slice(-6).forEach(({ b }, i) => system.runTimeout(() => {
    try {
      if (!ANTORCHAS.has(b.typeId)) return;
      const lista = leerApagadas();
      lista.push({ d: b.dimension.id, p: b.location, t: b.typeId, s: b.permutation.getAllStates(), en: Date.now() + 25000 });
      b.setType("minecraft:air");
      world.setDynamicProperty(APAGADAS, JSON.stringify(lista));
      p.playSound("random.fizz", { location: b.location, volume: 0.6 });
    } catch {}
  }, i * 8));
}

// Vuelve a encender las antorchas (también tras salir y entrar al mundo)
system.runInterval(() => {
  const lista = leerApagadas();
  if (!lista.length) return;
  const resto = lista.filter((a) => {
    if (Date.now() < a.en) return true;
    try {
      const b = world.getDimension(a.d).getBlock(a.p);
      if (!b) return true;
      if (b.isAir) b.setPermutation(BlockPermutation.resolve(a.t, a.s));
      return false;
    } catch { return true; }
  });
  if (resto.length !== lista.length) world.setDynamicProperty(APAGADAS, JSON.stringify(resto));
}, 40);

function susto(p) {
  const titulo = (texto) => p.onScreenDisplay.setTitle(texto, { fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 0 });
  p.playSound("terror.susto");
  try { p.runCommand("camerashake add @s 0.6 2 rotational"); } catch {}
  let i = 0;
  const id = system.runInterval(() => {
    try {
      if (i < CUADROS) titulo("stk_" + i);
      else if (i >= CUADROS + 3) { titulo(" "); system.clearRun(id); }
      i++;
    } catch { system.clearRun(id); }
  }, 3);
}

function acechar(p) {
  if (activos.has(p.id)) return;
  const punto = puntoDetras(p);
  if (!punto) return;
  const s = p.dimension.spawnEntity("terror:stalker", punto);
  activos.add(p.id);
  let t = 0, golpe = 0, visto = 0, asustado = false;
  const id = system.runInterval(() => {
    const fin = () => {
      system.clearRun(id);
      activos.delete(p.id);
      try { s.remove(); } catch {}
    };
    try {
      t += 2;
      // Antes de perseguir: si lo miras, desaparece
      if (t < 200) {
        visto = loMira(p, s) ? visto + 2 : 0;
        if (visto >= 8) return fin();
      }
      if (t === 100) {
        p.playSound("terror.respiracion", { volume: 0.6 });
        hablar(p);
      }
      if (t === 4) p.playSound("terror.vozlejana", { location: s.location, volume: 2 });
      if (t === 50 || t === 140) pasos(p);
      if (t === 30 || t === 110) dejarLetrero(p);
      if (t === 120) apagarAntorchas(p);
      if (t === 160) p.onScreenDisplay.setTitle("§4Te sientes observado", { fadeInDuration: 10, stayDuration: 40, fadeOutDuration: 10 });
      if (t === 200) {
        p.playSound("terror.grito");
        p.playSound("terror.latido");
        p.addEffect("darkness", 200, { showParticles: false });
        s.triggerEvent("terror:perseguir");
      }
      if (t > 200 && golpe <= t) {
        const a = s.location, b = p.location;
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 2) {
          if (!asustado) { asustado = true; susto(p); system.runTimeout(() => { try { p.playSound("terror.voz1"); } catch {} }, 40); }
          p.applyDamage(8, { cause: "override" });
          golpe = t + 40;
        }
      }
      if (t >= 400) fin();
    } catch { fin(); }
  }, 2);
}

function enCueva(p) {
  try {
    return p.dimension.id === "minecraft:overworld" && p.location.y < 55 &&
      !!p.dimension.getBlockFromRay(p.getHeadLocation(), { x: 0, y: 1, z: 0 }, { maxDistance: 64 });
  } catch { return false; }
}

const esNoche = () => { const h = world.getTimeOfDay(); return h >= 13000 && h < 23000; };

// Aparece de día y de noche; más seguido de noche y en cuevas
system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    const prob = enCueva(p) ? 0.45 : esNoche() ? 0.35 : 0.15;
    if (Math.random() < prob) acechar(p);
  }
}, 600);

function gritoLejano(p) {
  const g = Math.random() * Math.PI * 2, o = p.location;
  p.playSound("terror.lejano", { location: { x: o.x + Math.cos(g) * 20, y: o.y, z: o.z + Math.sin(g) * 20 }, volume: 3, pitch: 0.85 + Math.random() * 0.25 });
}

system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    if (Math.random() < (enCueva(p) || esNoche() ? 0.3 : 0.08)) gritoLejano(p);
  }
}, 500);

// Pruebas: /scriptevent terror:ya | terror:susto | terror:grito | terror:antorchas
system.afterEvents.scriptEventReceive.subscribe((e) => {
  const p = e.sourceEntity;
  if (!p) return;
  if (e.id === "terror:ya") acechar(p);
  if (e.id === "terror:susto") susto(p);
  if (e.id === "terror:grito") gritoLejano(p);
  if (e.id === "terror:antorchas") apagarAntorchas(p);
});
