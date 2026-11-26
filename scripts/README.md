# Load the initial Teams

Install the DuckDB Python dependency from `test/requirements.txt`, then run `npm run seed:teams` from the project directory. The command loads the 32 Teams into `database/nonstop.duckdb`.

To use another existing DuckDB database, run `npm run seed:teams -- /path/to/database.duckdb`. The database must already contain the Clash schema.

Repeating the command leaves matching Teams unchanged. If an existing Team conflicts with the supplied ID, short name, or Team name, the command reports the conflict and rolls back the load.
