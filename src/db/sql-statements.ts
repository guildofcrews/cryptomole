/**
 * Split a SQL file into statements for drivers that run one command at a time.
 * Line comments (`--`) are removed. The Mach migrations do not put semicolons
 * inside strings or dollar-quoted bodies.
 */
export function splitSqlStatements(sqlText: string): string[] {
  const withoutComments = sqlText
    .split("\n")
    .map((line) => {
      const commentAt = line.indexOf("--");
      return commentAt === -1 ? line : line.slice(0, commentAt);
    })
    .join("\n");

  return withoutComments
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}
