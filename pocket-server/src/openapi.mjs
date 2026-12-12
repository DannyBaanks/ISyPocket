// OpenAPI 3.1.0 generator for ChatGPT.com Custom GPT Actions (or any OpenAPI client).
// Exposes ISyPocket's PocketMCP Hub, Heartbeat, Sub-Agents, and Console Orchestrator
// behind the exact same Bearer auth + RSA-2048 / human approval gate as iMessage.

export function buildOpenApiSpec({ serverUrl = "http://127.0.0.1:8795" } = {}) {
  return {
    openapi: "3.1.0",
    info: {
      title: "ISyPocket — PocketMCP Hub & Agent Orchestrator API",
      version: "0.4.0",
      description:
        "Connect ChatGPT.com to your local ISyPocket server: inspect PocketMCP Hub tools, run read-only queries, schedule Heartbeat jobs, dispatch background sub-agents, and orchestrate local coding consoles (agy, claude, codex, opencode) protected by RSA-2048 human approval.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        BearerAuth: { type: "http", scheme: "bearer" },
      },
      schemas: {
        RequestBody: {
          type: "object",
          required: ["text"],
          properties: {
            text: {
              type: "string",
              description:
                "Natural language request (e.g. 'Abre consola de claude para auditar pocket_hub.mjs', 'Lanza sub-agente researcher para revisar openai/codex', 'Cada 5 min revisa salud del equipo'). Mutating actions enter the RSA/human approval queue unless YOLO is active.",
            },
          },
        },
        HubExecuteBody: {
          type: "object",
          required: ["server", "tool"],
          properties: {
            server: { type: "string", description: "PocketMCP Hub server name (e.g. pocket-system, pocket-web, pocket-consoles)" },
            tool: { type: "string", description: "Read-only tool name (mutating tools return 403 and must go via POST /api/requests)" },
            args: { type: "object", additionalProperties: true },
          },
        },
      },
    },
    security: [{ BearerAuth: [] }],
    paths: {
      "/api/hub": {
        get: {
          operationId: "discoverPocketHub",
          summary: "List all connected MCP servers and tools in PocketMCP Hub",
          responses: { "200": { description: "PocketMCP Hub catalog" } },
        },
      },
      "/api/hub/execute": {
        post: {
          operationId: "executeReadOnlyHubTool",
          summary: "Execute a read-only PocketMCP Hub tool immediately",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/HubExecuteBody" } } },
          },
          responses: {
            "200": { description: "Tool execution result with HUB-* receipt" },
            "403": { description: "Mutating tool requires approval via /api/requests" },
          },
        },
      },
      "/api/requests": {
        post: {
          operationId: "submitPocketRequest",
          summary: "Submit a task (console spawn, sub-agent, heartbeat job, or hub action) through ISyPocket's approval gate",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { $ref: "#/components/schemas/RequestBody" } } },
          },
          responses: { "200": { description: "Task created (awaiting_approval or completed with receipt)" } },
        },
      },
      "/api/tasks": {
        get: {
          operationId: "listPocketTasks",
          summary: "List recent ISyPocket tasks, pending approvals, and verifiable receipts",
          responses: { "200": { description: "Tasks list" } },
        },
      },
      "/api/heartbeat": {
        get: {
          operationId: "getHeartbeatStatus",
          summary: "Inspect active scheduled Heartbeat jobs and recent executions",
          responses: { "200": { description: "Heartbeat scheduler status" } },
        },
      },
      "/api/subagents": {
        get: {
          operationId: "listSubagents",
          summary: "List running and completed background sub-agents",
          responses: { "200": { description: "Sub-agents status" } },
        },
      },
      "/api/consoles": {
        get: {
          operationId: "listConsoles",
          summary: "List locally available coding CLIs (agy, claude, codex, opencode) and active ISyPocket consoles",
          responses: { "200": { description: "Console orchestrator status" } },
        },
      },
      "/api/consoles/{id}/capture": {
        get: {
          operationId: "captureConsoleOutput",
          summary: "Capture recent terminal output from an ISyPocket-managed console (read-only)",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" }, description: "Console ID (e.g. CON-1)" },
            { name: "lines", in: "query", required: false, schema: { type: "integer", default: 40 } },
          ],
          responses: { "200": { description: "Captured terminal output" } },
        },
      },
    },
  };
}
