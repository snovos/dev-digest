# test-async-and-timers

Async code needs tests that wait for the outcome, not for a guessed delay.

- A promise that is started but never awaited or returned lets the test finish before the
  work does. Flag it and name the call.
- A rejection that is not asserted (no `rejects`, no `try`/`catch` with an assertion) hides
  the error path. Ask for the rejection to be checked.
- Real-timer waits (`setTimeout` with a fixed delay, `sleep(100)`) make tests slow and
  flaky. Ask for fake timers and an explicit advance, or for a wait on a condition.
- In React tests, state updates after an async action must be awaited through the
  user-facing query (`findBy*`, `waitFor`), not a fixed delay.
- Report the specific call that is not awaited or the specific delay that is guessed.
