# Real model evaluation record · Zhipu GLM-4-Flash · 2026-12-21

This is the first real-model evaluation of Youju Agent, run in the user's Edge browser against the local app. The model was **Zhipu `glm-4-flash`**, using the user's own API key. The key is not included in this repository or in either exported run file.

## Setup

- **Golden dataset:** the built-in synthetic weekly content-operation table — 12 weeks, 768 rows.
- **Tasks:** the same 8 golden tasks used by the rule baseline: four ask tasks, suggest, review, plan, and report-standfirst.
- **Provider / model:** `Zhipu GLM` / `glm-4-flash`.
- **App path:** assistant settings in Edge → `#/eval` → `运行模型评测`.
- **Local bridge:** `scripts/local-server.mjs` forwards `/zhipu-api/chat/completions` to the official Zhipu endpoint on the same origin. Zhipu does not send browser CORS headers for this endpoint, so a direct browser call is blocked. The key stays in the browser and is only sent to the official Zhipu endpoint through this local bridge.

## Run 1 — real failure preserved

- **Exported run:** `2026-12-21-zhipu-glm-4-flash-run1-7-of-8.json`
- **Run ID:** `mxxalrqg-wy8c1`
- **Started (UTC):** `2026-12-21T13:10:22.888Z` (21:10 Shanghai)
- **Result:** **7/8 passed**, 0 fallbacks, **30,727 ms**.
- **Channel:** every task answered on `model`; no case fell back to rules.
- **Tools:** 7/8 · **Schema:** 8/8 · **Grounded facts:** 2/2

### The failing case

`ask-overview` — “这张表覆盖了什么数据？”

- **Expected tools (original rubric):** `get_dataset_summary`, `get_period_totals`
- **Actual tools:** `get_dataset_summary` only
- **Passed checks:** `schema`, `facts`
- **Failed check:** `tools`
- **Model answer preview:**
  > 这张表覆盖了从2026年9月21日到2026年12月13日的12周数据，共768行，包括4种内容类型、4个渠道和4个话题。

### Root cause and fix

The answer was correct and grounded. `get_dataset_summary` already returns the date range, row count, weeks and dimension values (see its description and implementation in `src/lib/tools.ts`). Requiring `get_period_totals` as well was an over-strict rubric, not a model failure.

- Changed `EVAL_CASES.ask-overview.expectTools` from `['get_dataset_summary', 'get_period_totals']` to `['get_dataset_summary']` in `src/lib/eval-lab.ts`.
- Kept the original **7/8** run and this record unchanged; the rubric change is visible in git history and explained here.

### Other defect found while making the run real

Before the bridge existed, a browser run against Zhipu was blocked by CORS. All 8 tasks fell back to rule mode with `fallbackReason: 'error'`, but the old scoring counted them as **8/8 model passes**. That was a false pass.

- Added a `channel` check for the model channel: if the requested model channel did not answer (fallback reason or actual channel is rule), the case fails with an explicit model-channel explanation.
- Replaced the old static preview process on port 8788 with `scripts/local-server.mjs`, which serves the app and the same-origin Zhipu bridge. `vite.config.ts` has the equivalent `/zhipu-api` proxy for dev and Vite preview.
- The blocked, all-fallback diagnostic run was a separate automated browser check; it is not part of the user’s saved Edge history or the two exported runs below.

## Run 2 — after correcting the rubric

- **Exported run:** `2026-12-21-zhipu-glm-4-flash-run2-8-of-8.json`
- **Run ID:** `mxxaskty-y8zk7`
- **Started (UTC):** `2026-12-21T13:15:40.534Z` (21:15 Shanghai)
- **Result:** **8/8 passed**, 0 fallbacks, **30,500 ms**.
- **Tools:** 8/8 · **Schema:** 8/8 · **Grounded facts:** 2/2 · **Change check:** 1/1
- Every one of the 8 cases reports `channel: "model"` and no fallback.

Both run chips remain in the Edge app history: `Model · glm-4-flash 8/8` and `Model · glm-4-flash 7/8`. Use **导出本次记录** to export the active run JSON.

## What this does and does not prove

It proves that the selected free Zhipu model can complete these eight small, fixed, synthetic-data tasks in this browser workflow, with the tool-calling and structured-output contract checked separately.

It does **not** prove general model quality, production reliability, or a gain over other models. It is a single small run, in Chinese only, on one fixed synthetic dataset. The original failure was a rubric problem; there were no genuine failed answers in the second run. Repeated runs may vary. Token usage was not captured in the run export. User research and formal task tests still have not run.
