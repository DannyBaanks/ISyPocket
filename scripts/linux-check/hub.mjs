import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PocketMcpHub } from "../../pocket-server/src/pocket_hub.mjs";
import { McpDevice } from "../../pocket-server/src/mcp.mjs";
import { MockPlanner } from "../../pocket-server/src/planner.mjs";
import { RecordingSender } from "../../pocket-server/src/linq.mjs";
import { TaskService } from "../../pocket-server/src/tasks.mjs";
import { createPocketServer } from "../../pocket-server/src/server.mjs";

const [binary, directory] = process.argv.slice(2);
const notesFile = join(directory, "notes.json");
const pocketHub = new PocketMcpHub({
  notesFile,
  remindersFile: join(directory, "reminders.json"),
  loadExternalConfig: false,
});
const device = new McpDevice({ id: "hub", owner: "tester", pocketHub });
const service = new TaskService({
  identities: new Map([["+15550000001", { userId: "tester", deviceId: device.id }]]),
  devices: new Map([[device.id, device]]),
  planner: new MockPlanner(),
  sender: new RecordingSender(),
});
const appToken = randomUUID();
const server = createPocketServer({ service, appToken, ownerId: "tester", trackUser: null });
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
try {
  const { stdout } = await promisify(execFile)(binary, [], {
    env: {
      ...process.env,
      ISYPOCKET_SERVER: `http://127.0.0.1:${server.address().port}`,
      ISYPOCKET_TOKEN: appToken,
      POCKET_CHECK_HUB: "1",
    },
  });
  process.stdout.write(stdout);
  const notes = JSON.parse(readFileSync(notesFile, "utf8"));
  assert.deepEqual(notes.map(note => note.text), ["Café de prueba"]);
  console.log("ok   one approved note on disk");
} finally {
  server.close();
}
