import { defineConfig } from "oxlint";

export const slopStopperConfig = defineConfig({
  overrides: [
    {
      files: ["scripts/**"],
      /** `--check` and `--fix` share one CLI signature: four scalars by position reads fine there */
      rules: { "slopstopper/no-positional-scalars": "off" },
    },
  ],
  rules: {
    /** ── slopstopper ──────────────────────────────────────────────────── */
    "slopstopper/destructure-on-sight": "error",
    "slopstopper/handle-or-rethrow": "error",
    "slopstopper/merge-exclusive-branches": "error",
    "slopstopper/needless-type-intersection": "error",
    "slopstopper/no-alias-object-type": "error",
    "slopstopper/no-array-filter-map": "error",
    "slopstopper/no-conditional-spread": "error",
    "slopstopper/no-defaulted-query-key": "error",
    "slopstopper/no-equality-chain": "error",
    "slopstopper/no-flat-map-nullish-fallback": "error",
    "slopstopper/no-inferrable-return-type": "error",
    "slopstopper/no-multiple-optional-parameters": "error",
    "slopstopper/no-mutate-callback-cache-update": "error",
    "slopstopper/no-negated-group": "error",
    "slopstopper/no-negated-quantifier-callback": "error",
    "slopstopper/no-non-boolean-logical": "error",
    "slopstopper/no-plain-template-literal": "error",
    "slopstopper/no-positional-scalars": "error",
    "slopstopper/no-private-modifier": "error",
    "slopstopper/no-reduce-accumulator-copy": "error",
    "slopstopper/no-render-scoped-table-schema": "error",
    "slopstopper/no-standalone-mutate-async": "error",
    "slopstopper/no-temporary-access": "error",
    "slopstopper/no-untyped-empty-initializer": "error",
    "slopstopper/prefer-class-over-factory": "error",
    "slopstopper/prefer-de-morgan": "error",
    "slopstopper/prefer-early-return": "error",
    "slopstopper/prefer-prefix-increment": "error",
    "slopstopper/prefer-query-key-context": "error",
    "slopstopper/prefer-switch": "error",
    "slopstopper/prefer-table-atoms": "error",
    "slopstopper/prefer-typeof-undefined": "error",
    "slopstopper/prefer-while-true": "error",
    "slopstopper/require-exclusive-indeterminate": "error",
    "slopstopper/require-table-state-pairs": "error",
    "slopstopper/stepdown-order": "error",

    /**
     * Also in anti-slop, which is the newer upstream of the two and whose
     * copies carry the extra type evidence work. Turning them off keeps one
     * report and one fixer per problem
     */
    "slopstopper/no-known-value-widening": "off",
    "slopstopper/no-unknown-returns": "off",
    "slopstopper/no-unknown-type-aliases": "off",
    "slopstopper/no-unsafe-dictionary-type": "off",

    /**
     * Core rules that contradict slopstopper outright:
     *
     * stepdown-order requires a helper below its caller, which is by
     * definition a use before the declaration
     *
     * prefer-prefix-increment writes `++x`, which no-plusplus bans unless it
     * is configured to allow them for loop headers only, and the rule also
     * covers plain statement counters
     *
     * prefer-typeof-undefined wants `typeof x === "undefined"` where unicorn
     * rewrites that same guard back to `x === undefined`
     *
     * Extending this preset after core turns them off by default
     */
    "no-plusplus": "off",
    "no-use-before-define": "off",
    "unicorn/no-typeof-undefined": "off",
    "anti-slop/no-runtime-typeof": ["error", { allowInTypeGuards: true }],

    /**
     * The one rule the two cannot both have: no-runtime-typeof exempts `typeof`
     * only inside a type predicate, which is exactly what no-type-predicates
     * strips. Keeping the annotations errs on readable, type-checked guards
     */
    "slopstopper/no-type-predicates": "off",
  },
});

export default slopStopperConfig;
