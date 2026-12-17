// The starter templates stay within the public sandbox limits. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import {
  APP_CHANGES, STARTER_TEMPLATES, TEMPLATE_PATHS, applyChanges, changePrompt, downloadName, templateFromPath, templatePrompt,
} from "../src/data/starterTemplates.js";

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

test("every example shares one style built on CSS variables", () => {
  for (const t of STARTER_TEMPLATES) {
    for (const lang of ["es", "en"]) {
      const html = t.example(lang);
      assert.match(html, /:root\{--accent:#1f7a5a;/, `${t.id} ${lang}`);
      assert.match(html, /var\(--accent\)/, `${t.id} ${lang}`);
      assert.equal(html.split("#1f7a5a").length - 1, 1, `${t.id} ${lang}: the accent is only set once, in :root`);
    }
    assert.match(templatePrompt(t, "es"), /--accent/);
    assert.match(templatePrompt(t, "en"), /--accent/);
  }
});

test("app changes add a style block in order and stay small", () => {
  assert.deepEqual(APP_CHANGES.map((c) => c.id), ["azul", "oscuro", "grande"]);
  const base = STARTER_TEMPLATES[0].example("es");
  assert.equal(applyChanges(base, []), base);
  const changed = applyChanges(base, ["oscuro", "azul"]);
  assert.match(changed, /<style data-change>:root\{--bg:#121614;[^<]*\}:root\{--accent:#2563eb\}<\/style><\/head>/);
  assert.equal(applyChanges(base, ["nope"]), base);
  for (const c of APP_CHANGES) {
    assert.doesNotMatch(c.css, /[<>@]|url\(/, c.id);
    for (const lang of ["es", "en"]) {
      const prompt = changePrompt(c, lang);
      assert.ok(prompt.length <= MAX_PROMPT_CHARS, `${c.id} ${lang}`);
      assert.match(prompt, /index\.html/);
      assert.ok(c.label[lang] && c.plain[lang], `${c.id} ${lang}`);
    }
  }
});

test("download names are plain file names", () => {
  assert.equal(downloadName("Una página para mi negocio"), "una-pagina-para-mi-negocio.html");
  assert.equal(downloadName("¡Estás invitado!"), "estas-invitado.html");
  assert.equal(downloadName("../../etc"), "etc.html");
  assert.equal(downloadName(""), "mi-app.html");
});
