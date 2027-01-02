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

const esPuerta = (b) => !!b && b.typeId.endsWith("_door");
const parteBaja = (b) => (b.permutation.getState("upper_block_bit") ? b.below() : b);
const abierta = (b) => !!b.permutation.getState("open_bit");
const azar = (l) => l[Math.floor(Math.random() * l.length)];

function puertasCerca(p, r = 8) {
  const o = p.location, halladas = [];
  for (let dx = -r; dx <= r; dx++)
    for (let dy = -2; dy <= 3; dy++)
      for (let dz = -r; dz <= r; dz++) {
        try {
          const b = p.dimension.getBlock({ x: o.x + dx, y: o.y + dy, z: o.z + dz });
          if (esPuerta(b) && !b.permutation.getState("upper_block_bit") && !abierta(b)) halladas.push(b);
        } catch {}
      }
  return halladas;
}

function golpear(p, donde) {
  [0, 9, 18].forEach((t) => system.runTimeout(() => {
    try { p.playSound("mob.zombie.wood", { location: donde, volume: 1.5, pitch: 0.7 }); } catch {}
  }, t));
}

function mensajeFalso(p) {
  p.sendMessage("§eStalker se unió a la partida");
}

function abrirPuerta(p) {
  const lista = puertasCerca(p);
  if (!lista.length) return;
  const b = azar(lista);
  for (const parte of [b, b.above()]) {
    if (esPuerta(parte)) parte.setPermutation(parte.permutation.withState("open_bit", true));
  }
  p.playSound("random.door_open", { location: b.location, volume: 1, pitch: 0.7 });
}

// Busca la cara de la puerta (primero la del lado del jugador) y pega los arañazos
function marcarPuerta(p, b) {
  const c = { x: b.x + 0.5, y: b.y + 1.1, z: b.z + 0.5 }, j = p.location;
  const lados = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .sort((m, n) => (n[0] * (j.x - c.x) + n[1] * (j.z - c.z)) - (m[0] * (j.x - c.x) + m[1] * (j.z - c.z)));
  for (const [nx, nz] of lados) {
    const tirar = (d) => {
      const h = p.dimension.getBlockFromRay(
        { x: c.x + nx * 1.2 + nz * d, y: c.y, z: c.z + nz * 1.2 + nx * d },
        { x: -nx, y: 0, z: -nz },
        { maxDistance: 2.2, includePassableBlocks: true });
      if (!h || h.block.x !== b.x || h.block.z !== b.z || !esPuerta(h.block)) return undefined;
      return nx ? h.block.x + h.faceLocation.x : h.block.z + h.faceLocation.z;
    };
    try {
      const plano = tirar(0), a = tirar(0.3), z = tirar(-0.3);
      // Descarta el canto delgado de la puerta
      if (plano === undefined || a === undefined || z === undefined) continue;
      if (Math.abs(a - plano) > 0.01 || Math.abs(z - plano) > 0.01) continue;
      const lugar = nx ? { x: plano + nx * 0.02, y: c.y, z: c.z } : { x: c.x, y: c.y, z: plano + nz * 0.02 };
      const viejas = p.dimension.getEntities({ type: "terror:marca", location: lugar, maxDistance: 0.4 });
      viejas.forEach((m) => m.remove());
      const m = p.dimension.spawnEntity("terror:marca", lugar);
      m.setProperty("terror:cara", nx ? 1 : 0);
      m.setDynamicProperty("terror:puerta", JSON.stringify({ p: b.location, fin: Date.now() + 600000 }));
      return;
    } catch {}
  }
}

function golpearPuerta(p) {
  const lista = puertasCerca(p);
  if (!lista.length) return false;
  const b = azar(lista);
  golpear(p, b.location);
  system.runTimeout(() => {
    try { if (esPuerta(b) && !abierta(parteBaja(b))) marcarPuerta(p, b); } catch {}
  }, 18);
  return true;
}

function golpearPared(p) {
  const o = p.getHeadLocation(), giro = Math.random() * Math.PI * 2;
  for (let i = 0; i < 8; i++) {
    const g = giro + (i * Math.PI) / 4;
    const h = p.dimension.getBlockFromRay(o, { x: Math.cos(g), y: 0, z: Math.sin(g) }, { maxDistance: 10 });
    if (h) return golpear(p, h.block.location);
  }
}

// Las marcas se ocultan con la puerta abierta y se borran a los 10 minutos
system.runInterval(() => {
  for (const id of ["overworld", "nether", "the_end"]) {
    for (const m of world.getDimension(id).getEntities({ type: "terror:marca" })) {
      try {
        const dato = JSON.parse(m.getDynamicProperty("terror:puerta") ?? "null");
        if (!dato || Date.now() > dato.fin) { m.remove(); continue; }
        const b = m.dimension.getBlock(dato.p);
        if (!b) continue;
        if (!esPuerta(b)) { m.remove(); continue; }
        m.setProperty("terror:oculta", abierta(b));
      } catch {}
    }
  }
}, 10);

system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    try {
      const r = Math.random(), extra = enCueva(p) || esNoche() ? 1.5 : 1;
      if (r < 0.08 * extra) golpearPuerta(p);
      else if (r < 0.14 * extra) abrirPuerta(p);
      else if (r < 0.22 * extra) golpearPared(p);
      else if (r < 0.25 * extra) mensajeFalso(p);
    } catch {}
  }
}, 400);

// Pruebas: /scriptevent terror:ya | susto | grito | antorchas | unio | puerta | golpe | pared
system.afterEvents.scriptEventReceive.subscribe((e) => {
  const p = e.sourceEntity;
  if (!p) return;
  if (e.id === "terror:ya") acechar(p);
  if (e.id === "terror:susto") susto(p);
  if (e.id === "terror:grito") gritoLejano(p);
  if (e.id === "terror:antorchas") apagarAntorchas(p);
  if (e.id === "terror:unio") mensajeFalso(p);
  if (e.id === "terror:puerta") abrirPuerta(p);
  if (e.id === "terror:golpe") golpearPuerta(p);
  if (e.id === "terror:pared") golpearPared(p);
});

// ---------- El Acechador: nunca dejes de mirar ----------
const ACECHADOR = "terror:acechador";
const vivos = new Set();
const PASABLES = new Set(["minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:snow_layer", "minecraft:deadbush"]);
const libre = (b) => !!b && (b.isAir || PASABLES.has(b.typeId));

// Busca suelo a cierta distancia y ángulo respecto a la mirada
function sitio(p, dist, giroMin, giroMax) {
  const v = p.getViewDirection(), base = Math.atan2(v.z, v.x), o = p.location;
  for (let i = 0; i < 16; i++) {
    const g = base + (Math.random() < 0.5 ? -1 : 1) * (giroMin + Math.random() * (giroMax - giroMin)) * Math.PI / 180;
    const x = Math.floor(o.x + Math.cos(g) * dist) + 0.5, z = Math.floor(o.z + Math.sin(g) * dist) + 0.5;
    for (let dy = 6; dy >= -6; dy--) {
      const y = Math.floor(o.y) + dy;
      try {
        const suelo = p.dimension.getBlock({ x, y: y - 1, z });
        if (!suelo || libre(suelo) || suelo.isLiquid || suelo.typeId.includes("leaves")) continue;
        if ([0, 1, 2].every((h) => libre(p.dimension.getBlock({ x, y: y + h, z })))) return { x, y, z };
      } catch {}
    }
  }
  return undefined;
}

function seVe(p, a) {
  const o = p.getHeadLocation(), v = p.getViewDirection();
  return [1.7, 0.9].some((alto) => {
    const x = a.x - o.x, y = a.y + alto - o.y, z = a.z - o.z;
    const d = Math.hypot(x, y, z) || 1;
    if (d > 48 || (v.x * x + v.y * y + v.z * z) / d < 0.6) return false;
    return !p.dimension.getBlockFromRay(o, { x: x / d, y: y / d, z: z / d }, { maxDistance: d, includeLiquidBlocks: false, includePassableBlocks: false });
  });
}

function aparecerAcechador(p, directo = false) {
  if (activos.has(p.id)) return;
  const punto = directo ? sitio(p, 12, 0, 30) : sitio(p, 24, 35, 70) ?? sitio(p, 16, 35, 140);
  if (!punto) return;
  const s = p.dimension.spawnEntity(ACECHADOR, punto);
  s.setDynamicProperty("terror:temporal", true);
  activos.add(p.id);
  vivos.add(s.id);
  p.playSound("terror.pasos", { location: punto, volume: 3 });
  let t = 0, mirado = 0, oculto = 0, golpe = 0, caza = 0, visto = false;

  const fin = (crujir = true) => {
    system.clearRun(id);
    activos.delete(p.id);
    try {
      vivos.delete(s.id);
      if (crujir) p.playSound("terror.crujido", { location: s.location, volume: 3 });
      s.remove();
    } catch {}
  };

  const cazar = () => {
    caza = t || 1;
    s.triggerEvent("terror:cazar");
    p.playSound("terror.chillido", { location: s.location, volume: 3 });
    p.playSound("terror.latido");
    p.addEffect("darkness", 200, { showParticles: false });
  };

  const id = system.runInterval(() => {
    try {
      t += 2;
      const a = s.location, b = p.location;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (p.dimension.id !== s.dimension.id || d > 64) return fin(false);

      if (caza) {
        if (d < 2.2 && t >= golpe) {
          p.applyDamage(8, { cause: "override" });
          p.playSound("terror.chillido", { volume: 0.7, pitch: 1.3 });
          golpe = t + 40;
        }
        if (t - caza >= 300) fin();
        return;
      }

      if (t % 10 === 0) s.teleport(a, { facingLocation: b });
      if (t % 100 === 40) p.playSound("terror.aliento", { location: a, volume: 3 });
      if (d < 6) return cazar();

      if (seVe(p, a)) {
        // Mientras lo miras no se mueve; si aguantas, se va
        oculto = 0;
        mirado += 2;
        if (!visto) { visto = true; p.onScreenDisplay.setActionBar("§8Nunca dejes de mirar..."); }
        if (mirado >= 120) return fin();
      } else {
        mirado = 0;
        oculto += 2;
        // Si apartas la vista, se acerca por detrás
        if (visto && oculto >= 50) {
          oculto = 0;
          if (d <= 11) return cazar();
          const nuevo = sitio(p, Math.max(8, d * 0.55), 100, 180);
          if (nuevo) {
            s.teleport(nuevo, { facingLocation: b });
            p.playSound("terror.pasos", { location: nuevo, volume: 3 });
          }
        }
      }
      if ((!visto && t >= 400) || t >= 1200) fin(false);
    } catch { fin(false); }
  }, 2);

  if (directo) cazar();
}

system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    try {
      if (Math.random() < (enCueva(p) || esNoche() ? 0.3 : 0.1)) aparecerAcechador(p);
    } catch {}
  }
}, 700);

// Borra los que quedaron huérfanos al salir del mundo
system.runInterval(() => {
  for (const id of ["overworld", "nether", "the_end"]) {
    for (const s of world.getDimension(id).getEntities({ type: ACECHADOR })) {
      try { if (s.getDynamicProperty("terror:temporal") && !vivos.has(s.id)) s.remove(); } catch {}
    }
  }
}, 100);

// Pruebas: /scriptevent terror:acechador | caza
system.afterEvents.scriptEventReceive.subscribe((e) => {
  const p = e.sourceEntity;
  if (!p) return;
  if (e.id === "terror:acechador") aparecerAcechador(p);
  if (e.id === "terror:caza") aparecerAcechador(p, true);
});
