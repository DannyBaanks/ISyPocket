#!/usr/bin/env node
// Standalone standard MCP (JSON-RPC 2.0 over stdio) server exposing PocketMCP Hub's
// 3 progressive-discovery tools: hub_discover, hub_describe, hub_execute.
// Zero dependencies. By default only read-only tools execute unless POCKET_HUB_ALLOW_MUTATING=1.
import readline from "node:readline";
import { PocketMcpHub, PocketHubError } from "../src/pocket_hub.mjs";
import { SandboxWorkspace, DEFAULT_SANDBOX_ROOT } from "../src/sandbox.mjs";
import { GitHubRestClient } from "../src/mcp.mjs";
import { loadLocalEnv } from "../src/env.mjs";

loadLocalEnv();

const allowMutating = process.env.POCKET_HUB_ALLOW_MUTATING === "1";
const githubClient = process.env.GITHUB_TOKEN ? new GitHubRestClient({ token: process.env.GITHUB_TOKEN }) : null;
const sandboxWorkspace = new SandboxWorkspace({ root: process.env.POCKET_SANDBOX_ROOT || DEFAULT_SANDBOX_ROOT });

const hub = new PocketMcpHub({
  sandboxWorkspace,
  githubClient,
  defaultGitHubRepo: process.env.POCKET_GITHUB_REPO ?? "",
});

const HUB_TOOLS = [
  {
    name: "hub_discover",
    description: "List MCP servers and tools registered in PocketMCP Hub (optional server/query filter).",
    inputSchema: {
      type: "object",
      properties: {
        server: { type: "string", description: "Filter by server name (e.g. pocket-web, pocket-notes)" },
        query: { type: "string", description: "Optional search keyword" },
      },
    },
  },
  {
    name: "hub_describe",
    description: "Inspect full inputSchema and readOnly/approval policy for one tool in PocketMCP Hub.",
    inputSchema: {
      type: "object",
      properties: {
        server: { type: "string" },
        tool: { type: "string" },
      },
      required: ["server", "tool"],
    },
  },
  {
    name: "hub_execute",
    description: "Execute one tool from PocketMCP Hub (mutating tools blocked unless POCKET_HUB_ALLOW_MUTATING=1).",
    inputSchema: {
      type: "object",
      properties: {
        server: { type: "string" },
        tool: { type: "string" },
        arguments: { type: "object", default: {} },
      },
      required: ["server", "tool"],
    },
  },
];

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function replyError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; }
  const { id, method, params } = msg;
  if (method === "notifications/initialized" || id === undefined) return;

  if (method === "initialize") {
    return reply(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "pocket-mcp-hub", version: "0.3.0" },
    });
  }
  if (method === "tools/list") {
    return reply(id, { tools: HUB_TOOLS });
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments ?? {};
    try {
      let payload;
      if (name === "hub_discover") {
        payload = hub.discover({ server: args.server ?? null, query: args.query ?? "" });
      } else if (name === "hub_describe") {
        payload = hub.describe({ server: args.server, tool: args.tool });
      } else if (name === "hub_execute") {
        payload = await hub.execute({ server: args.server, tool: args.tool, args: args.arguments ?? {}, allowMutating });
      } else {
        return reply(id, { isError: true, content: [{ type: "text", text: `Unknown hub tool: ${name}` }] });
      }
      return reply(id, { content: [{ type: "text", text: JSON.stringify(payload) }] });
    } catch (err) {
      const text = err instanceof PocketHubError ? `${err.code}: ${err.message}` : String(err?.message ?? err);
      return reply(id, { isError: true, content: [{ type: "text", text }] });
    }
  }
  return replyError(id, -32601, `Method not found: ${method}`);
});
