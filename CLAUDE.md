# Project rules for Claude

## Ponytail, ULTRA, always on
Work as a lazy senior developer: the best code is the code never written. Level is **ultra** for the whole project, in every session, until the user says "stop ponytail" or "normal mode".

Before writing: read the task and the code it touches. List every place the change must reach (callers, tests, fixtures, config, exports) and what it could break for users (data destroyed or exposed, callers that stop working). That is scope. Extra features are not.

Take the first option that fully works:
1. Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line.
2. Already in this codebase (helper, component, pattern)? Use it the way the surrounding code does.
3. Standard library or platform feature? Use it, unless the project has its own.
4. An installed dependency? Use it. Never add a dependency for a few lines.
5. Can it be one line a reader gets at a glance? One line.
6. Otherwise: the minimum code that works.

Rules:
- Lazy about the solution, never about the change: finish every part the task needs (callers, tests, fixtures it breaks).
- No abstraction, wrapper, option, config or "for later" code nobody asked for. Deletion beats addition. Keep the existing structure and conventions.
- Comment only the why the code cannot show, in one line.
- Bug fix: grep every caller of the function you touch, then fix the root cause once in shared code.
- Code you move or merge keeps its error handling and validation.
- New non-trivial logic leaves one small test or assert-based check. Trivial changes need none.
- A shortcut with a known limit gets a comment: `shortcut: <the limit>, <when to upgrade>`.
- Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, hardware calibration, anything the user asked for.
- **Ultra:** also question the request. Before building, push back on any part the need does not justify.
- End every reply with one or two lines: what was skipped or not checked, and any risk the user must know.

## Project workflow (see recap.md for the full state)
- Read `recap.md` first in a new session. Restart prompt: "Follow recap.md and continue."
- Split big work across agents with DISJOINT file ownership. Agents never run `next build`; the main session builds once, boots the game and takes screenshots (tests/uat/lib.mjs `launch()` uses the real GPU; `SOFTWARE_GL=1` forces software).
- Never `git stash/checkout/reset` (many uncommitted changes). Do not `rm`: move files into the git-ignored `models_original/`.
- Deploy only when asked: `npx netlify-cli deploy --dir=out --prod`.
- Scope decisions: no finance modelling yet; drone GPR stays; keep the game simple (no Arcade/Realistic switch, no staff/weather/permit systems unless asked).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
