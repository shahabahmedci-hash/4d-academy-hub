# Safe class deletion

- [x] Audit all class foreign keys, policies, triggers, and delete entry points.
- [x] Update the role-checked database function to reject only protected records and transactionally remove class-specific rows.
- [x] Align the Edit Class confirmation and blocker messages.
- [ ] Add regression coverage, run tests, and verify the deployed function and preview.