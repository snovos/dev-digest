# test-assertion-strength

An assertion must check the result the code produces, not only that the code ran.

- Flag assertions that pass for the wrong reason: `toBeTruthy()` or `not.toBeNull()` on a
  value that has a known shape, `toHaveBeenCalled()` with no check on its arguments, or a
  check on `length` only when the contents matter.
- A test on a changed function should assert the value or the side effect the change is
  about. Name the assertion that would fail if the change were reverted.
- Prefer exact matches for ids, statuses, and error codes over substring or regex matches.
- Snapshot tests that cover a whole component are weak evidence. Ask for an assertion on
  the text or role that changed.
- A test with no assertion at all is a finding, even if it runs without error.
