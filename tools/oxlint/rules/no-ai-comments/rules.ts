import { defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

interface Comment extends ESTree.Comment {
  /** Offsets oxlint always fills in, but `ESTree.Comment` does not declare */
  readonly range: [number, number];
}

interface Options {
  /** Keep JSDoc block comments (`/** ... *\/`), on by default */
  readonly allowJSDoc?: boolean;
  /** Keep tool/type directives (eslint-disable, oxlint-disable, @ts-*, biome-ignore), on by default */
  readonly allowDirectives?: boolean;
  /** Extra regex sources; a comment whose text matches any is allowed */
  readonly allow?: readonly string[];
}

// Intentional, human-authored markers worth keeping. Directives live in
// `DIRECTIVE` instead, so `allowDirectives: false` can drop just those
const DEFAULT_ALLOW = [
  "\\bSAFETY\\s*:",
  "\\bTODO\\s*[:(]",
  "\\bFIXME\\s*[:(]",
  "\\bHACK\\s*:",
  "\\bNOTE\\s*:",
  "\\bWARNING\\s*:",
];

/**
 * Anchored, so a directive only counts where it starts the comment: `// see
 * eslint-disable in the docs` is prose, `// eslint-disable-next-line` is not
 */
const DIRECTIVE =
  /^\s*(?:@ts-\w|@(?:type|typedef|satisfies|license|preserve|jsxImportSource|jsx|vite-ignore|__PURE__|copyright)\b|#__(?:PURE|NO_SIDE_EFFECTS)__|(?:eslint|oxlint|biome)-(?:disable|enable)|biome-ignore|tslint:|(?:prettier|deno-lint|deno-fmt)-ignore|SPDX-License-Identifier|(?:istanbul|c8|v8|node|jest|vitest)\s+ignore|webpack[A-Z])/u;

/** Block comments whose body is a list of globals, not prose */
const BLOCK_DIRECTIVE = /^\s*(?:globals?|exported)(?:\s|$)/u;

/** Reject non-directive, non-JSDoc comments so agents stop narrating code */
export const noAiCommentsRule = defineRule({
  meta: {
    type: "suggestion",
    fixable: "code",
    docs: {
      description:
        "Disallow inline explanatory comments; keep only directives, JSDoc, and allow-listed markers (SAFETY/TODO/FIXME/etc).",
    },
    messages: {
      slopComment:
        "Remove this comment. Code should be self-documenting; keep only directives, JSDoc, or allow-listed markers (SAFETY:, TODO:, FIXME:, NOTE:).",
    },
    schema: [
      {
        type: "object",
        properties: {
          allowJSDoc: { type: "boolean" },
          allowDirectives: { type: "boolean" },
          allow: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allowJSDoc: true, allowDirectives: true, allow: [] }],
  },
  createOnce(context) {
    return {
      Program() {
        // SAFETY: the schema above types every field, and options are
        // merged onto `defaultOptions`
        const {
          allow,
          allowDirectives = true,
          allowJSDoc = true,
        } = (context.options?.[0] ?? {}) as Options;
        const sources = [...DEFAULT_ALLOW];
        if (allow) sources.push(...allow);

        const patterns = sources.map((source) => new RegExp(source, "u"));

        const isAllowed = (comment: Comment): boolean => {
          if (isJSDoc(comment)) return allowJSDoc;
          const isDirective = DIRECTIVE.test(comment.value) || BLOCK_DIRECTIVE.test(comment.value);

          return (
            (allowDirectives && isDirective) ||
            patterns.some((pattern) => pattern.test(comment.value))
          );
        };

        const { sourceCode } = context;

        for (const entry of sourceCode.getAllComments()) {
          // A shebang is lexed as a comment but belongs to the file
          if (entry.type === "Shebang") continue;

          // SAFETY: oxlint fills in a range for every comment it hands back
          const comment = entry as Comment;
          if (!comment.range || comment.value.trim() === "") continue;
          if (isAllowed(comment)) continue;

          context.report({
            loc: { start: comment.loc.start },
            messageId: "slopComment",
            fix: (fixer) => [fixer.removeRange(removalRange(sourceCode, comment))],
          });
        }
      },
    };
  },
});

function isJSDoc(comment: ESTree.Comment) {
  return comment.type === "Block" && comment.value.startsWith("*");
}

/**
 * Deleting a comment also deletes whatever only it occupied: a lone comment
 * takes its line, a trailing one the indentation before it
 */
function removalRange(sourceCode: SourceCode, comment: Comment): [number, number] {
  const [start, end] = comment.range;
  if (isTrailing(sourceCode, comment)) return [start - indentBefore(sourceCode.text, start), end];

  // A comment with code after it on the same line keeps that line
  const breakLength = loneLineBreakLength(sourceCode.text, end);
  if (breakLength === 0) return [start, end];

  const lineStart = sourceCode.lineStartIndices[comment.loc.start.line - 1] ?? 0;

  return [lineStart, end + breakLength];
}

/** Whether the comment shares its line with code */
function isTrailing({ lineStartIndices, text }: SourceCode, { loc, range }: Comment) {
  const lineStart = lineStartIndices[loc.start.line - 1] ?? 0;

  return text.slice(lineStart, range[0]).trim() !== "";
}

/** Length of the indentation and line break that follow `index`, when only those do */
function loneLineBreakLength(text: string, index: number): number {
  const cursor = indentBefore(text, index) + index;
  if (text.startsWith("\r\n", cursor)) return cursor + 2 - index;

  return text[cursor] === "\n" ? cursor + 1 - index : 0;
}

/** How many spaces or tabs sit immediately before `index` */
function indentBefore(text: string, index: number) {
  let cursor = index;
  while (cursor > 0 && (text[cursor - 1] === " " || text[cursor - 1] === "\t")) --cursor;

  return index - cursor;
}
