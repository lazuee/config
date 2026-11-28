import { defineRule } from "@oxlint/plugins";
import type { Context, ESTree, FixFn } from "@oxlint/plugins";

const pascalCasePattern = /^[A-Z][A-Za-z0-9]*$/u;

export const interfacePascalCase = defineRule({
  meta: {
    fixable: "code" as const,
    messages: {
      interface: "Unexpected interface name {{name}}. Use {{newName}} instead",
      exported:
        "Unexpected interface name {{name}}. Use {{newName}} instead. It is exported, so rename its usages in every file manually; no autofix is available",
      pascalCase: "Interface name {{name}} must use PascalCase",
    },
    type: "suggestion" as const,
  },
  create(context: Context) {
    return {
      TSInterfaceDeclaration(node: ESTree.TSInterfaceDeclaration) {
        const { name } = node.id;
        if (pascalCasePattern.test(name)) {
          return;
        }

        const newName = toPascalCase(name);
        const renameable = newName !== name && pascalCasePattern.test(newName);
        const exported = renameable && isExported(node);
        const fixable = renameable && !exported;

        let messageId = "pascalCase";
        if (fixable) {
          messageId = "interface";
        } else if (exported) {
          messageId = "exported";
        }

        context.report({
          data: { name, newName },
          fix: fixable ? renameFix(context, node, newName) : undefined,
          messageId,
          node: node.id,
        });
      },
    };
  },
});

export function toPascalCase(name: string) {
  return name
    .replaceAll(/(?<lower>[a-z0-9])(?<upper>[A-Z])/gu, "$<lower> $<upper>")
    .split(/[\s_-]+/u)
    .filter(([first]) => typeof first !== "undefined")
    .map(([first = "", ...rest]) => first.toUpperCase() + rest.join(""))
    .join("");
}

/**
 * Renames the declaration and every in-file reference resolved to it, so the
 * fix never leaves a dangling use behind (merged declarations rename all
 * their defs). Returns `undefined` when the scope lookup cannot be trusted.
 */
function renameFix(
  { sourceCode }: Context,
  node: ESTree.TSInterfaceDeclaration,
  newName: string,
): FixFn | undefined {
  if (isExported(node)) return undefined;

  try {
    const [variable] = sourceCode.getDeclaredVariables(node);

    return variable
      ? (fixer) => [
          ...variable.defs.map(({ name }) => fixer.replaceText(name, newName)),
          ...variable.references.map(({ identifier }) => fixer.replaceText(identifier, newName)),
        ]
      : undefined;
  } // oxlint-disable-next-line slopstopper/handle-or-rethrow -- a miss is an expected outcome, not a failure to report
  catch {
    return undefined;
  }
}

/** Exported interfaces may be referenced cross-file, which a per-file fix cannot cover */
function isExported({ parent }: ESTree.TSInterfaceDeclaration) {
  return parent?.type === "ExportNamedDeclaration";
}
