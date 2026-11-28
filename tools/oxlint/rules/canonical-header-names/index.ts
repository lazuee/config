import { defineRule } from "@oxlint/plugins";
import type { Context, ESTree, Fixer } from "@oxlint/plugins";

const headerWordCasing = new Map([
  ["ct", "CT"],
  ["dpop", "DPoP"],
  ["etag", "ETag"],
  ["te", "TE"],
  ["www", "WWW"],
  ["x", "X"],
  ["xss", "XSS"],
]);

const headerNamePattern = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u;
const headerMethods = new Set(["append", "delete", "get", "has", "set"]);

export const canonicalHeaderNames = defineRule({
  meta: {
    type: "suggestion",
    fixable: "code",
  },
  create(context: Context) {
    return {
      CallExpression({ arguments: [headerName], callee }: ESTree.CallExpression) {
        if (!isStaticMemberExpression(callee)) return;
        if (!headerMethods.has(callee.property.name)) return;
        if (!isLikelyHeadersReceiver(callee.object)) return;
        if (!headerName || !isStringLiteral(headerName)) return;

        reportHeaderName(context, headerName, headerName.value);
      },
      NewExpression(node: ESTree.NewExpression) {
        if (!isNewHeadersExpression(node)) {
          return;
        }

        const [headersInit] = node.arguments;
        if (headersInit?.type !== "ObjectExpression") {
          return;
        }

        checkHeadersInitObject(context, headersInit);
      },
      ObjectExpression(node: ESTree.ObjectExpression) {
        if (!isHeadersInitPropertyValue(node)) {
          return;
        }

        checkHeadersInitObject(context, node);
      },
    };
  },
});

function isLikelyHeadersReceiver(node: ESTree.Expression): boolean {
  if (isIdentifierReference(node)) return isHeadersIdentifierName(node.name);

  return isStaticMemberExpression(node)
    ? node.property.name === "headers"
    : isNewHeadersExpression(node);
}

function isHeadersIdentifierName(name: string) {
  return name === "headers" || name.endsWith("Headers");
}

function isStaticMemberExpression(node: ESTree.Expression): node is ESTree.StaticMemberExpression {
  return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier";
}

function isNewHeadersExpression(node: ESTree.Expression) {
  return (
    node.type === "NewExpression" &&
    isIdentifierReference(node.callee) &&
    node.callee.name === "Headers"
  );
}

function isIdentifierReference(node: ESTree.Expression) {
  return node.type === "Identifier";
}

function checkHeadersInitObject(context: Context, { properties }: ESTree.ObjectExpression) {
  for (const property of properties) {
    if (property.type !== "Property" || !isHeaderPropertyKey(property.key)) continue;

    const headerName = property.computed ? null : getStaticPropertyName(property.key);
    if (headerName === null) continue;

    reportHeaderName(context, property.key, headerName);
  }
}

function isHeaderPropertyKey(
  node: ESTree.PropertyKey,
): node is ESTree.IdentifierName | ESTree.StringLiteral {
  return node.type === "Identifier" || (node.type === "Literal" && typeof node.value === "string");
}

function reportHeaderName(
  context: Context,
  node: ESTree.IdentifierName | ESTree.StringLiteral,
  name: string,
) {
  if (!headerNamePattern.test(name)) {
    return;
  }

  const canonicalName = canonicalHeaderName(name);
  if (name === canonicalName) {
    return;
  }

  context.report({
    node,
    message: `Use canonical HTTP header name '${canonicalName}'.`,
    fix(fixer: Fixer) {
      return fixer.replaceText(node, getHeaderPropertyKeyFixText(node, canonicalName));
    },
  });
}

function canonicalHeaderName(name: string) {
  return name
    .toLowerCase()
    .split("-")
    .map((word) => headerWordCasing.get(word) ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join("-");
}

function getHeaderPropertyKeyFixText(
  node: ESTree.IdentifierName | ESTree.StringLiteral,
  canonicalName: string,
) {
  return node.type === "Literal" ? quoteLike(node.raw, canonicalName) : canonicalName;
}

function quoteLike(raw: string | null, value: string) {
  const quote = raw?.startsWith('"') ? '"' : "'";
  const escaped = value.replaceAll("\\", "\\\\").replaceAll(quote, `\\${quote}`);

  return `${quote}${escaped}${quote}`;
}

function isHeadersInitPropertyValue({ parent }: ESTree.ObjectExpression) {
  return (
    parent.type === "Property" &&
    !parent.computed &&
    getStaticPropertyName(parent.key) === "headers"
  );
}

function getStaticPropertyName(key: ESTree.PropertyKey): string | null {
  switch (key.type) {
    case "Identifier": {
      return key.name;
    }
    case "Literal": {
      return isStringLiteral(key) ? key.value : null;
    }
    default: {
      return null;
    }
  }
}

function isStringLiteral(node: ESTree.Argument): node is ESTree.StringLiteral {
  return node.type === "Literal" && typeof node.value === "string";
}
