import { world, system } from "@minecraft/server";

const activos = new Set();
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

function acechar(p) {
  if (activos.has(p.id)) return;
  const punto = puntoDetras(p);
  if (!punto) return;
  const s = p.dimension.spawnEntity("terror:stalker", punto);
  activos.add(p.id);
  let t = 0, golpe = 0;
  const id = system.runInterval(() => {
    const fin = () => {
      system.clearRun(id);
      activos.delete(p.id);
      try { s.remove(); } catch {}
    };
    try {
      t += 2;
      if (t === 20 || t === 100) {
        p.playSound("terror.respiracion");
        p.sendMessage("§4§o" + FRASES[Math.floor(Math.random() * FRASES.length)]);
      }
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
          p.applyDamage(8, { cause: "override" });
          golpe = t + 40;
        }
      }
      if (t >= 400) fin();
    } catch { fin(); }
  }, 2);
}

// Aparece solo de noche o bajo tierra, cada cierto tiempo al azar
system.runInterval(() => {
  const hora = world.getTimeOfDay();
  for (const p of world.getAllPlayers()) {
    const oscuro = (hora > 13000 && hora < 23000) || p.location.y < 50;
    if (oscuro && Math.random() < 0.15) acechar(p);
  }
}, 600);

// Prueba: /scriptevent terror:ya
system.afterEvents.scriptEventReceive.subscribe((e) => {
  if (e.id === "terror:ya" && e.sourceEntity) acechar(e.sourceEntity);
});
