// Code, tests, and scripts are written in TypeScript so the type check covers them.
// Fails on any JavaScript or Python file under src/, test/, or scripts/.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const ROOTS = ['src', 'test', 'scripts'];
const OTHER_LANGUAGE = /\.(js|mjs|cjs|py)$/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const offenders = ROOTS.flatMap(files).filter(file => OTHER_LANGUAGE.test(file));
if (offenders.length) {
  console.error(offenders.map(file => `${file}: write code, tests, and scripts in TypeScript (.ts)`).join('\n'));
  process.exit(1);
}

function booleanType(type: ts.TypeNode | undefined): boolean {
  if (!type) return false;
  if (type.kind === ts.SyntaxKind.BooleanKeyword) return true;
  if (ts.isParenthesizedTypeNode(type)) return booleanType(type.type);
  if (ts.isUnionTypeNode(type)) return type.types.some(booleanType);
  return (
    ts.isLiteralTypeNode(type) &&
    (type.literal.kind === ts.SyntaxKind.TrueKeyword || type.literal.kind === ts.SyntaxKind.FalseKeyword)
  );
}
function ownedFunction(node: ts.Node): boolean {
  if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)) return true;
  return (
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    (ts.isVariableDeclaration(node.parent) ||
      ts.isPropertyAssignment(node.parent) ||
      ts.isPropertyDeclaration(node.parent))
  );
}
const flags: string[] = [];
for (const file of files('src').filter(file => /\.tsx?$/.test(file))) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  function visit(node: ts.Node) {
    if (
      ts.isParameter(node) &&
      ts.isIdentifier(node.name) &&
      ownedFunction(node.parent) &&
      (booleanType(node.type) ||
        node.initializer?.kind === ts.SyntaxKind.TrueKeyword ||
        node.initializer?.kind === ts.SyntaxKind.FalseKeyword)
    ) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      flags.push(`${file}:${line + 1}: ${node.name.text}: use named options instead of a positional boolean parameter`);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (flags.length) {
  console.error(flags.join('\n'));
  process.exit(1);
}
console.log('sources ok: TypeScript files and named boolean options in production functions');
