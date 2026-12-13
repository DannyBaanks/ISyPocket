// Shapes server state into the JSON the SwiftUI app decodes (PocketSnapshot in
// Sources/Pocket/PocketModels.swift). Keep the two in step.
import { CATALOG } from "./planner.mjs";
import { STATUS } from "./tasks.mjs";

const iso = (ms) => new Date(ms).toISOString();

// The app has no "queued" state: a queued task shows as running with a note.
const APP_STATUS = {
  [STATUS.awaiting]: "awaiting_approval",
  [STATUS.running]: "running",
  [STATUS.queued]: "running",
  [STATUS.completed]: "completed",
  [STATUS.denied]: "denied",
  [STATUS.failed]: "failed",
};

export function appSnapshot(service, { userId, ownerName = "Daniel", numberLabel = "Número de demo" }) {
  const tasks = [...service.tasks.values()].filter((t) => t.ownerId === userId);
  const now = service.now();
  const expired = (task) => task.status === STATUS.awaiting && task.approval?.expiresAt <= now;
  const deviceIds = new Set(tasks.map((t) => t.deviceId));
  for (const id of service.identities.values()) if (id.userId === userId) deviceIds.add(id.deviceId);
  const ownedDevices = [...deviceIds].map((id) => service.devices.get(id)).filter((d) => d && d.owner === userId);
  const pocketHub = ownedDevices.find((d) => d.pocketHub)?.pocketHub ?? null;

  return {
    ownerName,
    pocketNumberLabel: numberLabel,
    tasks: tasks.map((t) => ({
      id: t.id,
      request: t.request,
      channel: t.channel === "app" ? "app" : "iMessage",
      status: expired(t) ? "denied" : APP_STATUS[t.status] ?? "unknown",
      action: t.action ? { kind: t.action.kind, detail: t.action.detail } : null,
      deviceID: t.deviceId,
      createdAt: iso(t.createdAt),
      updatedAt: iso(t.steps.at(-1)?.at ?? t.createdAt),
      evidence: t.evidence ? { simulated: t.evidence.simulated, summary: t.evidence.summary, recordedAt: t.evidence.recordedAt, receiptCode: t.evidence.receiptCode } : null,
      queued: t.status === STATUS.queued,
      note: expired(t) ? "El permiso venció." : t.reason,
    })),
    devices: ownedDevices.map((d) => ({
      id: d.id,
      name: d.name ?? "iPhone de demo",
      model: d.model ?? "Simulado",
      connection: d.kind === "simulated" ? "simulated" : d.online ? "connected" : "offline",
      lastSeen: d.online ? iso(service.now()) : null,
      allowedActions: Object.keys(CATALOG),
    })),
    approvals: tasks.filter((t) => t.status === STATUS.awaiting && t.approval && !t.approval.used && !expired(t)).map((t) => ({
      taskID: t.id,
      requestedBy: t.channel === "app" ? "Tú, desde la app" : "Tú, por iMessage",
      expiresAt: iso(t.approval.expiresAt),
      approvalID: t.approval.id,
    })),
    hub: pocketHub ? pocketHub.summary() : null,
    heartbeat: pocketHub?.heartbeat ? pocketHub.heartbeat.status() : null,
    subagents: pocketHub?.subagents ? pocketHub.subagents.status() : null,
    consoles: pocketHub?.consoles ? pocketHub.consoles.statusSync() : null,
    messaging: service.sender?.constructor?.name === "LinqSender" ? "live" : "simulated",
    plannerName: service.planner?.providerName ?? null,
    planner: service.planner?.constructor?.name === "NebiusPlanner" ? "live" : "simulated",
    isDemoData: !(service.sender?.constructor?.name === "LinqSender" || [...service.devices.values()].some((d) => d.kind !== "simulated")),
  };
}
