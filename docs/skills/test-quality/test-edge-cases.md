# test-edge-cases

Check that tests cover the inputs that break real code.

- Boundaries: empty list, one item, zero, the size limit, and one past the limit.
- Empty and missing values: empty string, empty array, `null`, `undefined`. An empty array
  is truthy, so a test that treats it as "not found" must say so.
- Duplicates and ordering: the same item twice, and whether a result that should be
  ordered actually is.
- Unicode and special characters in names and bodies when the code parses or matches text.
- Concurrency for write paths: a double submit, or a late response that arrives after the
  user moved to another item.
- Only report a missing edge case when the changed code can actually receive that input.
