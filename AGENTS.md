# Project guidance

- Read [Commit readiness](#commit-readiness) before reviewing a commit or calling it ready.
- Read [Cross-platform changes](#cross-platform-changes) before scoping, planning, implementing, or reviewing a change, and when reporting checks.

## Commit readiness

Before calling a commit ready, rely on clear prior approvals, bring unresolved trade-offs to the user, and reopen decisions challenged by live testing.

Before calling a commit ready to push, check that prose (e.g., docs, comments, and UI copy) stands alone. Cut wording that only says what changed or stayed the same. Until the check passes, call it a draft. Quick mocks can defer the check until ready to land.

## Cross-platform changes

Changes apply to all supported targets by default. If the affected code is split by target, assume the split was unintended and unify the behavior and frontend/backend responsibilities before making the change. Keep the wiring each platform requires.

For a split, always offer to start from its original prep work. If that’s out of scope, also offer the earliest reasonable starting point. Proceed when the request implies cleanup, and ask in plain text otherwise. If any target blocks the change, stop both the cleanup and the requested work. Explain why and report any cleanup already done.

When reporting checks, use “verified” without qualification only if you checked all supported targets.
