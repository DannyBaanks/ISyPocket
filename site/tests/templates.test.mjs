// The starter templates stay within the public sandbox limits. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { STARTER_TEMPLATES, TEMPLATE_PATHS, templateFromPath, templatePrompt } from "../src/data/starterTemplates.js";

const MAX_PROMPT_CHARS = 1200; // pocket-server/src/public_sandbox.mjs

test("four templates with both languages", () => {
  assert.equal(STARTER_TEMPLATES.length, 4);
  for (const t of STARTER_TEMPLATES) {
    for (const lang of ["es", "en"]) {
      assert.ok(t.title[lang] && t.pitch[lang] && t.ask[lang], `${t.id} ${lang}`);
    }
    assert.equal(templateFromPath(`plantilla-${t.id}`), t);
  }
  assert.deepEqual(TEMPLATE_PATHS, STARTER_TEMPLATES.map((t) => `plantilla-${t.id}`));
  assert.equal(templateFromPath("sandbox-luxor"), null);
});

test("prompts fit the server limit and ask for one file only", () => {
  for (const t of STARTER_TEMPLATES) {
    for (const lang of ["es", "en"]) {
      const prompt = templatePrompt(t, lang);
      assert.ok(prompt.length <= MAX_PROMPT_CHARS, `${t.id} ${lang}: ${prompt.length}`);
      assert.match(prompt, /index\.html/);
    }
  }
});

test("examples are self-contained: no network, no external assets", () => {
  for (const t of STARTER_TEMPLATES) {
    for (const lang of ["es", "en"]) {
      const html = t.example(lang);
      assert.ok(html.length < 32 * 1024, `${t.id} ${lang} size`);
      assert.doesNotMatch(html, /https?:\/\//i, `${t.id} ${lang} has a URL`);
      assert.doesNotMatch(html, /\bfetch\(|XMLHttpRequest|<link\b/i, `${t.id} ${lang}`);
    }
  }
});
