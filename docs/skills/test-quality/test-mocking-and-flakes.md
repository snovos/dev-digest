# test-mocking-and-flakes

Tests must fail when the behavior under test breaks, and must pass reliably.

- Over-mocking: if the mock replaces the logic the test is about, the test cannot fail
  for that logic. Mock the boundary (network, clock, external service), not the unit.
- A mock must return the same shape as the real contract. Flag a mock whose fields differ
  from the schema the code validates against.
- Database tests (`*.it.test.ts`) must use the real database, not a mocked one.
- Flakiness sources to flag: real timers where fake timers are needed, waits without a
  condition, assumptions about the order of a `Set`, `Map`, or query result, generated ids
  or dates compared as exact values, and shared state left by an earlier test (mocks not
  reset, rows not cleaned up).
- Name the mechanism. "Could be slow" is not a finding; "waits 50 ms on a real timer" is.
