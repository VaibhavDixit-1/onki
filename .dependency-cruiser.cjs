/**
 * Enforces the layers in AGENTS.md (inner → outer):
 *   core         — pure, no I/O, no framework
 *   application  — use cases; depends on core and its own ports only
 *   adapters     — Obsidian, AnkiConnect; concrete I/O
 */
module.exports = {
  forbidden: [
    {
      name: "core-no-application",
      severity: "error",
      comment: "core/ must not depend on application/",
      from: { path: "^src/core" },
      to: { path: "^src/application" },
    },
    {
      name: "core-no-adapters",
      severity: "error",
      comment: "core/ must not depend on adapters/",
      from: { path: "^src/core" },
      to: { path: "^src/adapters" },
    },
    {
      name: "core-no-render-preview",
      severity: "error",
      comment: "core/ must not depend on render-preview/",
      from: { path: "^src/core" },
      to: { path: "^src/render-preview" },
    },
    {
      name: "core-no-obsidian",
      severity: "error",
      comment: "core/ must stay framework-free (no obsidian import)",
      from: { path: "^src/core" },
      to: { path: "^obsidian$" },
    },
    {
      name: "application-no-adapters",
      severity: "error",
      comment: "application/ must not depend on adapters/",
      from: { path: "^src/application" },
      to: { path: "^src/adapters" },
    },
    {
      name: "application-no-render-preview",
      severity: "error",
      comment: "application/ must not depend on render-preview/",
      from: { path: "^src/application" },
      to: { path: "^src/render-preview" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    exclude: {
      path: ["node_modules", "\\.test\\.ts$"],
    },
  },
};
