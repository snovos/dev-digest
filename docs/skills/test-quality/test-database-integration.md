# test-database-integration

Database tests must prove the real queries work against Postgres.

- A test that touches the database must be named `*.it.test.ts` and use the Postgres
  helper, not a mocked database. Flag a database test that mocks the query builder.
- Each test must leave the database as it found it, or use a fresh workspace. Flag rows
  created in one test that a later test reads.
- Assert the state the change writes: the row, the version number, the link order, the
  cascade on delete. A test that only checks the HTTP status does not show the write.
- Cross-tenant checks: when the change reads or writes by id, a test should show that an
  id from another workspace is refused.
- Uniqueness and constraint paths (duplicate names, foreign keys) need a test that gets the
  constraint error, not only the success path.
