import { chatStatus } from "../server/chat-status.js";

// Vercel Serverless Proxy -> ISyPocket Public Bubblewrap Sandbox status
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const { status, data } = await chatStatus(process.env);
  return res.status(status).json(data);
}
