# ISyPocket × Shelled AI · 14 December 2026

**Resultado.** Pedimos a Shelled que añadiera un verificador de recibos a ISyPocket. El registro muestra el plan y los reintentos. Quedó pendiente obtener un cambio de código comprobable para esa función. El caso `HOLA` corresponde a otra prueba.

**Outcome.** We attempted to build local receipt verification with Shelled. We have a plan and run messages, but no verified patch for this feature. We have attributed no ISyPocket implementation to Shelled.

[Project brief](https://github.com/nodannybaanks/ISyPocket-Shelled/blob/9af72681b0e21c6277faa8fc007982dd125232db/SHELLED.md) · [Transcript excerpts](transcript.txt) · [Greeting QA report](HOLA.md)

## What we asked Shelled to build

We prepared a [standalone copy of the React and Vite site](https://github.com/nodannybaanks/ISyPocket-Shelled/tree/9af72681b0e21c6277faa8fc007982dd125232db) with a recorded Bubblewrap run and a Luxor result view. Both already offered receipt downloads. The requested change was a bilingual button beside each download. A user would choose a file and the browser would compare its original bytes against the SHA-256 shown on the receipt, keeping the file local.

The [test pair](https://github.com/nodannybaanks/ISyPocket-Shelled/tree/9af72681b0e21c6277faa8fc007982dd125232db/fixtures) gives reviewers a concrete acceptance check. For receipt `PKT-F73FCD09`, the original JSON contains the sum 639. A second, valid JSON file changes that sum to 638. Only the original should match. These inputs were prepared before the Shelled run.

## What happened during the attempt

| Stage | Observed in the session | What remains uncertain |
| --- | --- | --- |
| Prompt Wizard | The plan proposed creating a new React 18 and TypeScript project and fetching a Luxor receipt by execution ID. | The requested change targeted the existing components and their in-memory receipts. We have no evidence that Shelled implemented the proposed rewrite. |
| Project selection | The sidebar showed a selected four-file project alongside several imports with 34 files. | The transcript does not establish which source tree the agent read or why this project was selected. |
| Execution | A session message required stable authentication. During continuous recovery, “Cloud run was not found” recurred through attempts 1/3, 2/3 and 3/3. A separate message reported an OpenRouter rate limit. | The messages do not identify a single root cause. We could not verify a saved feature diff, passing tests or a build from this run. |

## Separate QA case · HOLA

With the single input `HOLA`, the Wizard recognized that the user had given no requirements. It still asked for a React greeting page. Shelled reported saving two files and showed a mobile preview. The interaction check timed out. The [case report](HOLA.md) records what worked, what failed and how to retest. This run demonstrates page generation only.

## How to repeat the feature check

1. Open a disposable copy of the linked project. Confirm that `SHELLED.md`, `src/components/LuxorPrimes.jsx` and `src/components/RecordedSandboxRun.jsx` are present. Record the starting revision and active project.
2. Submit request A from the [transcript](transcript.txt). Save the resulting diff and test output if available. Keep the original project intact.
3. Test both files against the recorded receipt and exercise the Luxor component with a local test receipt. Check both languages and mobile layout. Record the build result and the revision tested.

This report documents an attempt. The [Merry Shipmas rules](https://www.merryshipmas.com/rules) require build proof and a separate private note for the Shelled Power-Up. The private note is excluded from this repository.

SHA-256 of the published [transcript excerpts](transcript.txt)

`9424f4a31f0a229f8b36febcb8cbe608b759ab4aab2af88521c25a818549524a`
