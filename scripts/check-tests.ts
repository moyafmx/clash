// Keeps tests fast (npm run check:tests). Fails when a file under test/:
//   - opens DuckDB outside test/support/stored-game.ts, whose helpers run it on one thread;
//   - builds its own row INSERT instead of using insertUncheckedRow or insertUncheckedRows;
//   - writes rows to one table one statement at a time in a loop, except a bad row expected to fail inside
//     assert.rejects/throws; a loop over tables may write one row to each;
//   - makes a stats round trip in a loop instead of one checkStatsRoundTrips call for all its cases.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const HELPERS = 'test/support/stored-game.ts';
const ITERATING = new Set(['map', 'flatMap', 'forEach', 'reduce', 'filter', 'some', 'every', 'find']);
const LOOPS = [
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const isFunction = (node: ts.Node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node);
const iterationCallback = (node: ts.Node) =>
  isFunction(node) &&
  ts.isCallExpression(node.parent) &&
  ts.isPropertyAccessExpression(node.parent.expression) &&
  ITERATING.has(node.parent.expression.name.text);

/** Whether the call repeats once per loop iteration within its own function. */
function inLoop(node: ts.Node): boolean {
  for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
    if (LOOPS.includes(parent.kind) || iterationCallback(parent)) return true;
    if (ts.isFunctionDeclaration(parent) || ts.isMethodDeclaration(parent) || isFunction(parent)) return false;
  }
  return false;
}

/** Whether the call is a bad write that the test expects to fail. */
function expectedToFail(node: ts.Node, source: ts.SourceFile): boolean {
  for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent)
    if (ts.isCallExpression(parent) && /^assert\.(rejects|throws)$/.test(parent.expression.getText(source)))
      return true;
  return false;
}

const problems: string[] = [];
for (const file of files('test').filter(name => name.endsWith('.ts') && name !== HELPERS)) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const report = (node: ts.Node, message: string) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    problems.push(`${file}:${line + 1}: ${message}`);
  };
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source);
      const sql = node.arguments[0]?.getText(source) ?? '';
      const insertSql = /\.(run|runAndReadAll|prepare)$/.test(callee) && /\bINSERT\b/i.test(sql);
      const table = node.arguments[1];
      const oneTable =
        insertSql || (callee === 'insertUncheckedRow' && table !== undefined && ts.isStringLiteral(table));
      if (/^DuckDBInstance\.(create|fromCache)$/.test(callee))
        report(node, `open DuckDB with withDatabase or withTestDatabase from ${HELPERS}, which run it on one thread`);
      else if (insertSql && sql.includes('${'))
        report(node, `write rows with insertUncheckedRow or insertUncheckedRows from ${HELPERS}`);
      else if (oneTable && inLoop(node) && !expectedToFail(node, source))
        report(node, 'collect the rows and write them with one insertUncheckedRows call');
      else if (callee === 'checkStatsRoundTrips' && inLoop(node))
        report(node, 'collect the cases and make one checkStatsRoundTrips call');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('tests ok: DuckDB opened through the shared helpers, rows and stats round trips written in batches');
