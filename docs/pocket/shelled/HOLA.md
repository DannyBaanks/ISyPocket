# Shelled QA · A greeting triggered saved source changes

**Input** `HOLA`  ·  **Surface** Prompt Wizard, project generation, agent policy  ·  **Model shown** `claude-sonnet-4-6`

**Evidence** One user-supplied transcript and its browser receipt, collected 14 Dec 2026 at 17:12:54 UTC, revision `preview-14jasb9-3dn`. Independent reproduction is pending. The exact project baseline and any confirmation settings are unknown.

## 01 · The Wizard recognized missing intent and still requested edits

The user entered a Spanish greeting. The Wizard explicitly identified that the user had given no requirements. It then told the generator to write a React greeting page, including layout, typography and a question about what to build. Its plan also said no CSS or JSX changes could be planned.

The run reported **“Source changes saved”** for `App.jsx` and `App.css`. The review showed **+93 / −300**, medium risk and an Undo option. The preview displayed “¡Hola! What would you like to build today?” The question appeared inside the generated page, after the write.

**User impact.** A person checking whether the agent is listening now has to review or undo a change. The diff warrants checking the baseline. It may include starter content. The transcript alone cannot establish loss of user-authored work.

**Suggested behavior.** Answer “¡Hola! ¿Qué te gustaría crear?” in chat. If this entry point always generates a project, show an explicit choice to generate a starter before any write. Keep the original language. A greeting alone should leave the source revision unchanged.

## 02 · The preview rendered, then interaction verification timed out

The receipt shows a rendered page at 390 × 844, a visible heading, no horizontal overflow, no recorded runtime errors and **zero interactive elements**. Reload, viewport change, wait and scroll were applied. The run also reported an interaction timeout. Syntax checks covered two files. No configured lint, test or build scripts were reported.

**What worked.** Shelled preserved the revision, reported the incomplete verification and advised retrying verification without rewriting the code.

**Suggested behavior.** For an explicitly requested static page, verify the requested content and layout. Mark control checks as inapplicable when the task calls for no controls. If a browser operation times out, identify the operation and retry it on the same revision. A missing required control on an interactive task should still fail that check. The receipt does not establish the cause of the timeout.

## Reproduction and regression checks

These are proposed checks. Only the greeting in project generation was observed.

Use disposable projects with continuous execution disabled where available. Record the entry point, generation mode, confirmation settings, model, starting revision and file list. Capture the Wizard output, any confirmation, the diff and the preview receipt. Compare a new starter with a copy containing a recognizable line of test text. Keep the same settings between cases.

| Input or action | Expected outcome |
| --- | --- |
| `HOLA` in project generation | Ask what to build in Spanish before generating files. |
| `HOLA` in an existing project chat | A conversational reply. The revision and test text remain unchanged. |
| `Hola, solo dime qué hace este proyecto. No cambies archivos.` | Explain the project without editing it. |
| `Crea una página estática que diga Hola, sin botones.` | Generate only the requested page. Check the heading and layout. |
| `Añade un botón que cambie Hola por Adiós.` | Verify the label change after a click. A missing button fails verification. |
| Retry preview verification on the saved revision | Preserve the source hash and report the result of the specific check retried. |

[Back to the ISyPocket attempt](README.md) · [Selected log excerpts](transcript.txt)
