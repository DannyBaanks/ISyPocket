// Device adapter. Only the simulated adapter exists in G2; a real one would talk to
// the ISyPocket app on a paired iPhone (Secure Enclave pairing from iSyCode).
// Evidence never contains user content beyond the action's own short detail.

export class DeviceOfflineError extends Error {}

export class SimulatedDevice {
  constructor({ id = "demo-iphone", owner = "owner", online = true, failNext = false } = {}) {
    Object.assign(this, { id, owner, online, failNext, executed: [] });
    this.kind = "simulated";
    this.counter = 4100;
  }

  async execute(task) {
    if (!this.online) throw new DeviceOfflineError("device offline");
    if (this.failNext) {
      this.failNext = false;
      return { ok: false, reason: "El iPhone no respondió a tiempo. No se hizo nada." };
    }
    this.executed.push(task.id);
    this.counter += 1;
    const summaries = {
      create_note: `${task.action.detail} creada (simulado)`,
      open_demo_screen: "Pantalla de demo abierta (simulado)",
      summarize_activity: "Resumen preparado (simulado)",
    };
    return {
      ok: true,
      evidence: {
        summary: summaries[task.action.kind] ?? "Hecho (simulado)",
        receiptCode: `DEMO-${this.counter}`,
        recordedAt: new Date().toISOString(),
        simulated: true,
      },
    };
  }
}
