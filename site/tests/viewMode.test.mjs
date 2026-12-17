// Unit tests for simple mode helpers and the starter templates. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { isHtmlFile, lockedPreview, PREVIEW_CSP, readViewMode } from "../src/lib/viewMode.js";

test("new visitors start in simple mode", () => {
  assert.equal(readViewMode({}), "simple");
  assert.equal(readViewMode({ stored: "technical" }), "technical");
  assert.equal(readViewMode({ stored: "bogus" }), "simple");
});

test("?modo and technical links win over the saved choice", () => {
  assert.equal(readViewMode({ search: "?modo=tecnico", stored: "simple" }), "technical");
  assert.equal(readViewMode({ search: "?modo=t%C3%A9cnico" }), "technical");
  assert.equal(readViewMode({ search: "?mode=simple", stored: "technical" }), "simple");
  assert.equal(readViewMode({ hash: "#api", stored: "simple" }), "technical");
  assert.equal(readViewMode({ hash: "#plantilla-tareas", stored: "simple" }), "simple");
});

test("previews always carry the no-network policy", () => {
  const meta = `content="${PREVIEW_CSP}"`;
  assert.ok(lockedPreview("<!doctype html><html><head><title>x</title></head><body></body></html>").includes(meta));
  assert.ok(lockedPreview("<h1>no head</h1>").startsWith("<!doctype html><head><meta"));
  // A <head> written inside a script must not move the policy out of the real head.
  const tricky = lockedPreview("<!doctype html><script>const s='<head>'</script><p>x</p>");
  assert.ok(tricky.indexOf(meta) < tricky.indexOf("<script"));
  assert.ok(lockedPreview(null).includes(meta));
  assert.match(PREVIEW_CSP, /default-src 'none'/);
  assert.doesNotMatch(PREVIEW_CSP, /connect-src|https?:/);
});

test("html detection", () => {
  assert.ok(isHtmlFile("index.html"));
  assert.ok(isHtmlFile("A.HTM"));
  assert.ok(!isHtmlFile("app.js"));
});
