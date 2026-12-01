# test-react-queries

Client component tests should query what a user sees, the way the user would find it.

- Prefer `getByRole`, then `getByLabelText`, then `getByText`. Flag `getByTestId` or
  class-name selectors when a role or text would do.
- Flag tests that inspect component internals (state values, hook call counts, class
  names) instead of rendered output and user actions.
- A control with no accessible name cannot be found by role. Flag the missing label
  as the cause, rather than working around it with a test id.
- Use `userEvent` or `fireEvent` for the action under test, then assert the visible result.
- Mock data hooks at the hook module, not `fetch`, when the component is the subject. Make
  sure the mocked return shape matches the real hook.
