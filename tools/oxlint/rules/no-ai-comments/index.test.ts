import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { ensurePluginBundle, oxBinary } from "../test-helpers";

/** The subset of oxlint's `--format=json` report these fixtures assert on */
interface Diagnostic {
  code: string;
  labels: { span: { line: number } }[];
  message: string;
}

interface Fixture {
  readonly fix?: boolean;
  readonly options?: Options;
}

interface Options {
  readonly allow?: string[];
  readonly allowDirectives?: boolean;
  readonly allowJSDoc?: boolean;
}

/**
 * End-to-end coverage through the real `oxlint` CLI: a fix is only applied by
 * the plugin host, so `RuleTester` cannot exercise it under Bun
 */
describe("no-ai-comments", () => {
  const pluginBundle = ensurePluginBundle();

  test("reports a comment that narrates the code", () => {
    const { lines } = lintFixture("// increment the counter\nlet count = 0;\ncount += 1;\n");

    expect(lines).toEqual([1]);
  });

  test("removes a standalone comment with its whole line", () => {
    const { fixed } = lintFixture("// slop\nconst a = 1;\n", { fix: true });

    expect(fixed).toBe("const a = 1;\n");
  });

  test("removes an indented comment and keeps the code indentation", () => {
    const { fixed } = lintFixture("function run() {\n  // slop\n  return 1;\n}\n", { fix: true });

    expect(fixed).toBe("function run() {\n  return 1;\n}\n");
  });

  test("removes a trailing comment and the space before it", () => {
    const { fixed } = lintFixture("const a = 1; // slop\n", { fix: true });

    expect(fixed).toBe("const a = 1;\n");
  });

  test("removes a block comment without leaving a blank line behind", () => {
    const { fixed } = lintFixture("const a = 1;\n/* slop */\nconst b = 2;\n", { fix: true });

    expect(fixed).toBe("const a = 1;\nconst b = 2;\n");
  });

  test("fixes every comment in one pass", () => {
    const { fixed } = lintFixture("// one\nconst a = 1; // two\n/* three */\nconst b = 2;\n", {
      fix: true,
    });

    expect(fixed).toBe("const a = 1;\nconst b = 2;\n");
  });

  test("keeps a shebang", () => {
    const { lines } = lintFixture("#!/usr/bin/env node\nconst a = 1;\n");

    expect(lines).toEqual([]);
  });

  test("keeps JSDoc blocks", () => {
    const { lines } = lintFixture(
      "/** Adds one. */\nfunction add(a: number) {\n  return a + 1;\n}\n",
    );

    expect(lines).toEqual([]);
  });

  test("reports JSDoc when allowJSDoc is off", () => {
    const { lines } = lintFixture(
      "/** Adds one. */\nfunction add(a: number) {\n  return a + 1;\n}\n",
      { options: { allowJSDoc: false } },
    );

    expect(lines).toEqual([1]);
  });

  test("reports directives when allowDirectives is off", () => {
    const { lines } = lintFixture("// oxlint-disable-next-line\nconst a = 1;\n", {
      options: { allowDirectives: false },
    });

    expect(lines).toEqual([1]);
  });

  test("still keeps allow-listed markers when allowDirectives is off", () => {
    const { lines } = lintFixture("// SAFETY: the cast is unchecked\nconst a = 1 as never;\n", {
      options: { allowDirectives: false },
    });

    expect(lines).toEqual([]);
  });

  test("keeps allow-listed markers", () => {
    const source = [
      "// SAFETY: external value",
      "// TODO: drop the shim",
      "// FIXME(nobody): wrong sign",
      "// HACK: vendor quirk",
      "// NOTE: once per run",
      "// WARNING: mutates the input",
      "/* @license MIT */",
      "/* @copyright 2026 */",
      "const a = 1;",
    ].join("\n");

    const { lines } = lintFixture(`${source}\n`);

    expect(lines).toEqual([]);
  });

  test("keeps every directive form", () => {
    const source = [
      "// @ts-expect-error narrower than the lib",
      "// @ts-ignore",
      "/* @ts-nocheck */",
      "// eslint-disable-next-line no-console",
      "// eslint-enable",
      "// oxlint-disable-next-line",
      "// biome-ignore lint/suspicious/noExplicitAny: vendor type",
      "// prettier-ignore",
      "// c8 ignore next",
      "// istanbul ignore if",
      "// SPDX-License-Identifier: MIT",
      "/* globals window */",
      "/* exported thing */",
      "const a = 1;",
    ].join("\n");

    const { lines } = lintFixture(`${source}\n`);

    expect(lines).toEqual([]);
  });

  test("reports prose that only names a directive", () => {
    const { lines } = lintFixture("// see eslint-disable in the docs\nconst a = 1;\n");

    expect(lines).toEqual([1]);
  });

  test("allows extra patterns from the allow option", () => {
    const { lines } = lintFixture("// @@ generated: keep\nconst a = 1;\n// slop\n", {
      options: { allow: ["^\\s*@@"] },
    });

    expect(lines).toEqual([3]);
  });

  test("ignores an empty comment", () => {
    const { lines } = lintFixture("//\nconst a = 1;\n");

    expect(lines).toEqual([]);
  });

  test("reports both comments of two adjacent lines", () => {
    const { lines } = lintFixture("// one\n// two\nconst a = 1;\n");

    expect(lines).toEqual([1, 2]);
  });

  test("reports each comment at its own line, not the block start", () => {
    const { lines } = lintFixture("const a = 1;\n\nconst b = 2; // slop\n");

    expect(lines).toEqual([3]);
  });

  test("keeps the blank line separating groups but removes the comment", () => {
    const { fixed } = lintFixture("const a = 1;\n\n// slop\n\nconst b = 2;\n", { fix: true });

    expect(fixed).toBe("const a = 1;\n\n\nconst b = 2;\n");
  });

  function lintFixture(source: string, { fix = false, options }: Fixture = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "no-ai-comments-cli-"));

    fs.writeFileSync(
      path.join(root, ".oxlintrc.json"),
      JSON.stringify({
        jsPlugins: [pluginBundle],
        rules: { "lazuee/no-ai-comments": options ? ["error", options] : "error" },
      }),
    );
    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(path.join(root, "src/thing.ts"), source);

    const args = [oxBinary, "--config", ".oxlintrc.json", "--format=json"];
    if (fix) args.push("--fix");
    args.push(".");

    const { stdout } = Bun.spawnSync(args, { cwd: root });
    // SAFETY: `--format=json` makes oxlint emit its own report shape, so the
    // parsed value has exactly the `diagnostics` field read below
    const { diagnostics } = JSON.parse(stdout.toString()) as { diagnostics: Diagnostic[] };
    const fixed = fs.readFileSync(path.join(root, "src/thing.ts"), "utf-8");

    fs.rmSync(root, { force: true, recursive: true });

    return {
      lines: diagnostics
        .filter(({ code }) => code.includes("no-ai-comments"))
        .map(({ labels }) => labels[0]?.span.line ?? 0)
        .toSorted((a, b) => a - b),
      fixed,
    };
  }
});
