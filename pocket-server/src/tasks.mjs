// Task service: the only place that decides whether something may run.
// Rules (see PLAN.md, G2):
//  - each Linq event is handled once (dedupe by event_id)
//  - the sender must be a linked identity; the device must belong to that identity
//  - one action from a closed catalogue, planned once
//  - nothing runs without a one-time human approval that has not expired
//  - "completed" requires evidence; anything else is failed/unknown
//  - per-sender rate limit
import { randomUUID } from "node:crypto";
import { CATALOG } from "./planner.mjs";
import { DeviceOfflineError } from "./device.mjs";

export const STATUS = Object.freeze({
  awaiting: "awaiting_approval",
  running: "running",
  queued: "queued_offline",
  completed: "completed",
  denied: "denied",
  failed: "failed",
});

export class TaskError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export class TaskService {
  constructor({ identities, devices, planner, sender, now = () => Date.now(), approvalTtlMs = 5 * 60_000, rateLimit = { max: 5, windowMs: 60_000 }, maxEvents = 5000, autoApproveReads = false }) {
    Object.assign(this, { identities, devices, planner, sender, now, approvalTtlMs, rateLimit, maxEvents, autoApproveReads });
    this.tasks = new Map();
    this.seenEvents = new Map(); // eventId -> result
    this.recent = new Map(); // sender -> [timestamps]
    this.log = []; // audit, no message text
  }

  async #notify(chatId, text) {
    if (chatId) await this.sender.send(chatId, text); // app-originated requests have no chat
  }

  /** A request typed in the app's composer. Same rules as iMessage; sender = the owner's linked handle. */
  async submitFromApp({ userId, text }) {
    const entry = [...this.identities.entries()].find(([, id]) => id.userId === userId);
    if (!entry) throw new TaskError("not_linked", "User has no linked identity");
    const trimmed = String(text ?? "").trim().slice(0, 500);
    if (!trimmed) throw new TaskError("empty", "Empty request");
    return this.handleInbound({ eventId: `app-${randomUUID()}`, chatId: null, sender: entry[0], text: trimmed, channel: "app" });
  }

  audit(type, fields = {}) {
    this.log.push({ at: new Date(this.now()).toISOString(), type, ...fields });
  }

  /** Handle a parsed inbound message. Idempotent per eventId. */
  async handleInbound(msg) {
    if (!msg?.eventId) throw new TaskError("bad_event", "Event without id");
    if (this.seenEvents.has(msg.eventId)) {
      this.audit("duplicate_event", { eventId: msg.eventId });
      return { duplicate: true, ...this.seenEvents.get(msg.eventId) };
    }
    const result = await this.#handleNew(msg);
    this.seenEvents.set(msg.eventId, result);
    if (this.seenEvents.size > this.maxEvents) this.seenEvents.delete(this.seenEvents.keys().next().value);
    return result;
  }

  async #handleNew(msg) {
    const identity = this.identities.get(msg.sender);
    if (!identity) {
      // No reply: answering unknown numbers would spend sandbox contacts and invite spam.
      this.audit("unlinked_sender", { eventId: msg.eventId });
      return { outcome: "unlinked" };
    }
    if (!this.#allow(msg.sender)) {
      this.audit("rate_limited", { userId: identity.userId });
      await this.#notify(msg.chatId, "Vas muy rápido. Espera un minuto y vuelve a escribir.");
      return { outcome: "rate_limited" };
    }

    const device = this.devices.get(identity.deviceId);
    if (!device || device.owner !== identity.userId) {
      this.audit("device_not_owned", { userId: identity.userId });
      await this.#notify(msg.chatId, "No encuentro un iPhone tuyo vinculado.");
      return { outcome: "no_device" };
    }

    let action;
    try {
      action = await this.planner.plan(msg.text);
    } catch (err) {
      this.audit("planner_error", { userId: identity.userId, error: String(err.message).slice(0, 80) });
      await this.#notify(msg.chatId, "No pude entender el pedido ahora mismo. No se hizo nada.");
      return { outcome: "planner_error" };
    }

    const task = {
      id: randomUUID(),
      ownerId: identity.userId,
      deviceId: device.id,
      chatId: msg.chatId,
      channel: msg.channel ?? "iMessage",
      request: msg.text.slice(0, 200),
      createdAt: this.now(),
      steps: [{ at: this.now(), status: "received" }],
      action: null,
      approval: null,
      evidence: null,
      status: STATUS.denied,
      reason: null,
    };
    this.tasks.set(task.id, task);

    if (!action || !CATALOG[action.kind]) {
      task.reason = "Ese pedido no está entre las acciones permitidas.";
      this.#step(task, STATUS.denied);
      this.audit("out_of_catalog", { taskId: task.id });
      await this.#notify(msg.chatId, "Todavía no puedo hacer eso. Puedo revisar tu GitHub (repos/issues/crear issue), buscar en tu memoria, ver proyectos, revisar el disco, crear notas o resumir tu actividad.");
      return { outcome: "denied", taskId: task.id };
    }

    task.action = action;
    if (this.autoApproveReads && CATALOG[action.kind]?.readOnly === true) {
      this.audit("auto_approved_read", { taskId: task.id, kind: action.kind });
      const done = await this.#run(task);
      return { outcome: done.status, taskId: task.id, autoApproved: true };
    }
    task.approval = { id: randomUUID(), expiresAt: this.now() + this.approvalTtlMs, used: false };
    this.#step(task, STATUS.awaiting);
    this.audit("awaiting_approval", { taskId: task.id, kind: action.kind });
    await this.#notify(msg.chatId, `Quieres: ${CATALOG[action.kind].title}. Apruébalo en ISyPocket en los próximos ${Math.round(this.approvalTtlMs / 60000)} min.`);
    return { outcome: "awaiting_approval", taskId: task.id, approvalId: task.approval.id };
  }

  /** Human decision from the app. approve=true runs the action once. */
  async decide({ taskId, approvalId, userId, approve }) {
    const task = this.tasks.get(taskId);
    if (!task || task.ownerId !== userId) throw new TaskError("not_found", "Task not found");
    if (task.status !== STATUS.awaiting || !task.approval) throw new TaskError("not_pending", "Task is not waiting for approval");
    if (task.approval.used) throw new TaskError("approval_used", "Approval already used");
    if (task.approval.id !== approvalId) throw new TaskError("bad_approval", "Approval does not match");
    task.approval.used = true;

    if (this.now() > task.approval.expiresAt) {
      task.reason = "El permiso venció antes de que lo aprobaras.";
      this.#step(task, STATUS.denied);
      this.audit("approval_expired", { taskId });
      return this.view(task);
    }
    if (!approve) {
      task.reason = "Lo denegaste.";
      this.#step(task, STATUS.denied);
      this.audit("human_denied", { taskId });
      await this.#notify(task.chatId, "Listo, no hice nada.");
      return this.view(task);
    }
    this.audit("human_approved", { taskId });
    return this.#run(task);
  }

  async #run(task) {
    const device = this.devices.get(task.deviceId);
    if (!device || device.owner !== task.ownerId) {
      task.reason = "El iPhone ya no está vinculado.";
      this.#step(task, STATUS.failed);
      return this.view(task);
    }
    this.#step(task, STATUS.running);
    let result;
    try {
      result = await device.execute(task);
    } catch (err) {
      if (err instanceof DeviceOfflineError) {
        task.reason = "El iPhone no está conectado. Lo intento cuando vuelva.";
        this.#step(task, STATUS.queued);
        this.audit("device_offline", { taskId: task.id });
        return this.view(task);
      }
      result = { ok: false, reason: "Error inesperado del iPhone." };
    }
    if (result?.ok && result.evidence?.receiptCode) {
      task.evidence = result.evidence;
      task.reason = null;
      this.#step(task, STATUS.completed);
      this.audit("completed", { taskId: task.id, receipt: result.evidence.receiptCode });
      await this.#notify(task.chatId, `Hecho: ${result.evidence.summary}. Recibo ${result.evidence.receiptCode}.`);
    } else {
      task.reason = result?.reason ?? "No hubo prueba de que se hiciera.";
      this.#step(task, STATUS.failed);
      this.audit("failed", { taskId: task.id });
      await this.#notify(task.chatId, "No se pudo completar. No se hizo nada.");
    }
    return this.view(task);
  }

  /** Retry tasks that were approved while the device was offline. */
  async retryQueued() {
    const out = [];
    for (const task of this.tasks.values()) {
      if (task.status === STATUS.queued) out.push(await this.#run(task));
    }
    return out;
  }

  #allow(sender) {
    const t = this.now();
    const list = (this.recent.get(sender) ?? []).filter((x) => t - x < this.rateLimit.windowMs);
    if (list.length >= this.rateLimit.max) { this.recent.set(sender, list); return false; }
    list.push(t);
    this.recent.set(sender, list);
    return true;
  }

  #step(task, status) {
    task.status = status;
    task.steps.push({ at: this.now(), status });
  }

  /** Public shape for the app; never includes chat ids or approval ids of others. */
  view(task) {
    return {
      id: task.id,
      request: task.request,
      status: task.status,
      action: task.action,
      approval: task.approval && task.status === STATUS.awaiting ? { id: task.approval.id, expiresAt: new Date(task.approval.expiresAt).toISOString() } : null,
      evidence: task.evidence,
      reason: task.reason,
      steps: task.steps.map((s) => ({ at: new Date(s.at).toISOString(), status: s.status })),
    };
  }

  snapshot(userId) {
    return [...this.tasks.values()].filter((t) => t.ownerId === userId).sort((a, b) => b.createdAt - a.createdAt).map((t) => this.view(t));
  }
}
