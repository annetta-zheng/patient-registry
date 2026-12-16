/**
 * Architecture rules, checked by `npm run arch` as part of `npm run check`.
 * ESLint adds the one rule imports cannot show: SQL strings stay in the
 * repository layer (see eslint.config.js).
 *
 * The repository layer is server/src/db (connection, transactions,
 * migrations) plus every *Repository.ts file.
 */
const REPOSITORY_LAYER = "^server/src/(db/|.+Repository\\.ts$)";
/** Where the app is wired together, so it may create the database connection. */
const COMPOSITION_ROOTS = "^server/src/(index|app)\\.ts$|^server/src/seed/run\\.ts$";
const TESTS = "(^|/)test/|\\.test\\.tsx?$";

/**
 * The server's three layers for each resource: routes (HTTP only), a service
 * (the business rules) and a repository (persistence only).
 */
const ROUTES = "^server/src/.+Routes\\.ts$";
const SERVICES = "^server/src/.+Service\\.ts$";
const REPOSITORIES = "^server/src/.+Repository\\.ts$";
/** The one place that mounts the routes. */
const APP = "^server/src/app\\.ts$";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "db-client-only-in-repository-layer",
      comment:
        "Only the repository layer may import the PostgreSQL client (pg). Tests may, to " +
        "create the test database and prove its constraints.",
      severity: "error",
      from: { pathNot: [REPOSITORY_LAYER, TESTS] },
      to: { dependencyTypes: ["npm", "npm-dev"], path: "^node_modules/(pg|pg-pool)/" },
    },
    {
      name: "db-layer-only-from-repositories-and-wiring",
      comment:
        "Routes, HTTP helpers and seed logic reach the database through a repository, " +
        "never through server/src/db directly. Type-only imports are fine.",
      severity: "error",
      from: { path: "^server/", pathNot: [REPOSITORY_LAYER, COMPOSITION_ROOTS, TESTS] },
      to: { path: "^server/src/db/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "routes-not-to-repository",
      comment:
        "Routes reach patients through the service, which applies the business rules. " +
        "They may not import a repository, not even for its type.",
      severity: "error",
      from: { path: ROUTES },
      to: { path: REPOSITORIES },
    },
    {
      name: "service-only-to-repository-and-shared",
      comment:
        "A service holds the business rules: it may use its repository and the shared " +
        "package, and nothing else (no HTTP, no database client, no other server code).",
      severity: "error",
      from: { path: SERVICES },
      to: { pathNot: [REPOSITORIES, "^shared/"] },
    },
    {
      name: "nothing-imports-routes",
      comment:
        "Routes are the outside edge of the server. Only app.ts mounts them; anything " +
        "else that needs their logic should find it in a service or a plain module.",
      severity: "error",
      from: { pathNot: APP },
      to: { path: ROUTES },
    },
    {
      name: "client-not-to-server",
      comment: "The web app talks to the server over HTTP only.",
      severity: "error",
      from: { path: "^client/" },
      to: { path: "^server/" },
    },
    {
      name: "shared-not-to-client-or-server",
      comment: "shared is used by both sides, so it depends on neither.",
      severity: "error",
      from: { path: "^shared/" },
      to: { path: "^(client|server)/" },
    },
    {
      name: "no-circular",
      comment: "Circular imports make load order matter and modules hard to change alone.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      comment: "An import that cannot be resolved would hide a broken rule above.",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(dist|coverage)/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.depcruise.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".tsx", ".js", ".json"],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
