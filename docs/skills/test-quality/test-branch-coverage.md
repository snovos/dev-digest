# test-branch-coverage

Every new branch in the changed production code needs a test that drives it.

- For each new `if`, `else`, `switch` arm, ternary, early `return`, and `catch`, name the
  test that takes that path. If none exists, report the branch and the input that would
  reach it.
- Error paths count. A thrown error, a rejected promise, or a 404, 409, or 422 response
  needs an assertion on the response or the error, not only on the happy path.
- A test that asserts only the success case of a function with a failure branch does not
  cover the change.
- Prefer one test per branch, named after the behavior it checks.
