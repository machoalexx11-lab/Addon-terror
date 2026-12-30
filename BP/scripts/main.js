import { world, system, BlockPermutation } from "@minecraft/server";

const activos = new Set();
const espera = new Map();
const FRASES = ["Te veo...", "No voltees.", "Estoy detrás de ti.", "¿Por qué tiemblas?", "Hoy no vas a dormir."];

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

const azar = (n) => Math.random() * n;

function detras(p, d) {
  const v = p.getViewDirection();
  const l = Math.hypot(v.x, v.z) || 1;
  return { x: p.location.x - (v.x / l) * d, y: p.location.y, z: p.location.z - (v.z / l) * d };
}

function loMira(p, s) {
  const a = p.getHeadLocation(), b = s.getHeadLocation(), v = p.getViewDirection();
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  const d = Math.hypot(x, y, z) || 1;
  if ((x * v.x + y * v.y + z * v.z) / d < 0.9) return false;
  return !p.dimension.getBlockFromRay(a, { x: x / d, y: y / d, z: z / d }, { maxDistance: d });
}

function pasos(p) {
  for (let i = 0; i < 5; i++) {
    system.runTimeout(() => {
      try { p.playSound("step.stone", { location: detras(p, 6 - i), volume: 1, pitch: 0.7 }); } catch {}
    }, i * 9);
  }
}

// Antorchas apagadas: se guardan en el mundo para no perderlas
const leer = () => JSON.parse(world.getDynamicProperty("terror:antorchas") ?? "[]");
const guardar = (l) => world.setDynamicProperty("terror:antorchas", JSON.stringify(l));

function apagarAntorchas(p) {
  const lista = leer(), o = p.location;
  let n = 0;
  for (let x = -6; x <= 6 && n < 8; x++)
    for (let y = -2; y <= 4 && n < 8; y++)
      for (let z = -6; z <= 6 && n < 8; z++) {
        try {
          const b = p.dimension.getBlock({ x: o.x + x, y: o.y + y, z: o.z + z });
          if (b?.typeId !== "minecraft:torch") continue;
          lista.push({ d: p.dimension.id, l: b.location, s: b.permutation.getAllStates(), t: Date.now() + 15000 });
          b.setType("minecraft:air");
          n++;
        } catch {}
      }
  if (n) { guardar(lista); p.playSound("random.fizz"); }
}

system.runInterval(() => {
  const lista = leer();
  if (!lista.length) return;
  const quedan = lista.filter((a) => {
    if (Date.now() < a.t) return true;
    try {
      const b = world.getDimension(a.d).getBlock(a.l);
      if (!b) return true;
      if (b.isAir) b.setPermutation(BlockPermutation.resolve("minecraft:torch", a.s));
      return false;
    } catch { return true; }
  });
  if (quedan.length !== lista.length) guardar(quedan);
}, 20);

function susto(p, s) {
  const v = p.getViewDirection(), h = p.getHeadLocation();
  const l = Math.hypot(v.x, v.z) || 1;
  s.teleport({ x: p.location.x + (v.x / l) * 1.1, y: h.y - 2, z: p.location.z + (v.z / l) * 1.1 }, { facingLocation: h });
  s.triggerEvent("terror:quieto");
  p.playSound("terror.grito", { volume: 1, pitch: 1.2 });
  p.addEffect("blindness", 15, { showParticles: false });
  try { p.runCommand("camerashake add @s 2 1.2 rotational"); } catch {}
}

function acechar(p) {
  if (activos.has(p.id)) return;
  if ((espera.get(p.id) ?? 0) > system.currentTick) return;
  const punto = puntoDetras(p);
  if (!punto) return;
  const s = p.dimension.spawnEntity("terror:stalker", punto);
  activos.add(p.id);
  let t = 0, golpe = 0, atrapado = 0;
  const id = system.runInterval(() => {
    const fin = () => {
      system.clearRun(id);
      activos.delete(p.id);
      espera.set(p.id, system.currentTick + 1200);
      try { s.remove(); } catch {}
    };
    try {
      t += 2;
      if (atrapado) { if (t >= atrapado) fin(); return; }
      if (t > 10 && t <= 200 && loMira(p, s)) { fin(); return; }
      if (t === 40 || t === 140) pasos(p);
      if (t === 120) apagarAntorchas(p);
      if (t === 20 || t === 100) {
        p.playSound(t === 20 ? "terror.respiracion" : "terror.voz");
        p.sendMessage("§4§o" + FRASES[Math.floor(Math.random() * FRASES.length)]);
      }
      if (t === 160) p.onScreenDisplay.setTitle("§4Te sientes observado", { fadeInDuration: 10, stayDuration: 40, fadeOutDuration: 10 });
      if (t === 200) {
        p.playSound("terror.grito");
        p.playSound("terror.latido");
        p.playSound("terror.voz");
        p.addEffect("darkness", 200, { showParticles: false });
        s.triggerEvent("terror:perseguir");
      }
      if (t > 200 && golpe <= t) {
        const a = s.location, b = p.location;
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 2) {
          p.applyDamage(8, { cause: "override" });
          golpe = t + 40;
          susto(p, s);
          atrapado = t + 30;
        }
      }
      if (t >= 400) fin();
    } catch { fin(); }
  }, 2);
}

// Más apariciones de noche y en cuevas
system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    let prob = 0.1;
    try {
      const h = world.getTimeOfDay();
      if (h > 13000 && h < 23000) prob = 0.3;
      if (p.location.y < 60 && p.dimension.getBlockFromRay(p.getHeadLocation(), { x: 0, y: 1, z: 0 }, { maxDistance: 40 })) prob = 0.4;
      if (Math.random() < prob / 2) {
        p.playSound("terror.grito", { location: { x: p.location.x + azar(60) - 30, y: p.location.y, z: p.location.z + azar(60) - 30 }, volume: 3, pitch: 0.5 });
      }
    } catch {}
    if (Math.random() < prob) acechar(p);
  }
}, 600);

// Prueba: /scriptevent terror:ya
system.afterEvents.scriptEventReceive.subscribe((e) => {
  if (e.id === "terror:ya" && e.sourceEntity) {
    espera.delete(e.sourceEntity.id);
    acechar(e.sourceEntity);
  }
});
