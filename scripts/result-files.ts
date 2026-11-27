// Which saved test-result files belong to runs older than the newest `keep` runs.
// A run is the pair of files sharing one date-and-time stamp; other files are never selected.
const RESULT_FILE = /^(\d{4}-\d{2}-\d{2}_\d{6})(\.xml|_coverage\.txt)$/;

export function staleResultFiles(names: string[], keep: number): string[] {
  const files = names.flatMap(name => {
    const run = RESULT_FILE.exec(name)?.[1];
    return run ? [{ name, run }] : [];
  });
  // Run stamps sort chronologically, so the newest runs are the last ones.
  const runs = [...new Set(files.map(file => file.run))].sort();
  const stale = new Set(runs.slice(0, Math.max(0, runs.length - keep)));
  return files.filter(file => stale.has(file.run)).map(file => file.name);
}
