// Code, tests, and scripts are written in TypeScript so the type check covers them.
// Fails on any JavaScript or Python file under src/, test/, or scripts/, and on any import that leaves the repository.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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

// Clash reimplements what it borrows from other engines, so no import may reach outside the repository.
function specifiers(source: ts.SourceFile): { text: string; node: ts.Node }[] {
  const found: { text: string; node: ts.Node }[] = [];
  function visit(node: ts.Node) {
    const literal =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier
        ? node.moduleSpecifier
        : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
          ? node.arguments[0]
          : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)
            ? node.argument.literal
            : undefined;
    if (literal && ts.isStringLiteralLike(literal)) found.push({ text: literal.text, node: literal });
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}
const root = resolve('.');
const escapes: string[] = [];
for (const file of ROOTS.flatMap(files).filter(file => /\.tsx?$/.test(file))) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const { text, node } of specifiers(source)) {
    const target = text.startsWith('.') ? resolve(dirname(file), text) : text;
    const outside =
      text.startsWith('/') ||
      text.startsWith('file:') ||
      (text.startsWith('.') && relative(root, target).startsWith('..'));
    if (outside) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      escapes.push(`${file}:${line + 1}: ${text}: imports must stay inside the Clash repository`);
    }
  }
}
if (escapes.length) {
  console.error(escapes.join('\n'));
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
const teamSides = new Set(['homeTeamId', 'awayTeamId']);
function teamSide(node: ts.Expression): string | undefined {
  const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
  return ts.isPropertyAccessExpression(inner) && teamSides.has(inner.name.text) ? inner.name.text : undefined;
}
function handWrittenTeamFlip(node: ts.Node): boolean {
  if (!ts.isConditionalExpression(node) || !ts.isBinaryExpression(node.condition)) return false;
  const [compared, whenTrue, whenFalse] = [node.condition.right, node.whenTrue, node.whenFalse].map(teamSide);
  return compared !== undefined && whenTrue !== undefined && whenFalse !== undefined && whenTrue !== whenFalse;
}
const flips: string[] = [];
for (const file of [...files('src'), ...files('test')].filter(file => /\.tsx?$/.test(file))) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  function visit(node: ts.Node) {
    if (handWrittenTeamFlip(node)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      flips.push(`${file}:${line + 1}: use opposingTeamOf from src/rulebook/shared.ts for the Game's other Team`);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (flips.length) {
  console.error(flips.join('\n'));
  process.exit(1);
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
console.log(
  'sources ok: TypeScript files, imports inside the repository, no hand-written other-Team flips, and named boolean options in production functions',
);
