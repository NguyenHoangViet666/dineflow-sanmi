# Hướng dẫn phát triển: DineFlow / SANMI

## Sources of truth
- `docs/requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx`
- `docs/requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx`

## Scope
- Single restaurant SANMI; dine-in table service; Korean, Chinese and Japanese menu.
- P0 priorities: waiter tablet, guest reservation Web and Android, staff operations Web, and shared API.
- A customer does not directly send orders to kitchen. The waiter sends order batches.
- One active dining session per table; many order batches per session; one bill per payable session.
- Each employee has one business role; backend enforces role/object authorization.
- Do not implement P1/P2 features as if P0 requires them.

## Current state
The API uses MySQL/InnoDB for reservations, employee authentication, reception
check-in and walk-ins, and assigned sessions on the waiter tablet. See
`docs/week-03/README.md` for the runtime boundary and the later P0 contracts.
Week 4 adds MySQL menu configuration, order batches, per-station tickets, approvals, billing, manual payment recording and cleaning. See docs/week-04 for the service flow.
Week 5 adds guest form recovery, employee session checks and password changes, and tablet drafts scoped to the API, employee and dining session. See docs/week-05 for the state flows, API changes and test evidence.

Week 6 validates cross-channel reservations through check-in, two order batches, KDS, payment and cleaning in one MySQL schema. See docs/week-06 and npm run test:week6.

Week 7 adds a role-scoped waiter snapshot, per-station ticket events and foreground refresh. See docs/week-07 and npm run test:week7.

## Development rules
- Preserve BRD/SRS identifiers when creating work items or tests.
- Apply MySQL migrations and keep database credentials in environment variables.
- Serialize occupancy writes by locking the schedule row in the same InnoDB transaction. Keep unique active-session and replay-key constraints as database safeguards.
- Run integration tests against a dedicated MySQL test server or test account. Keep week 3 evidence labeled with the engine used for each run. Use the explicit migration command to import prior SQLite data.
- Backend commits authoritative business state before realtime notification.
- Design idempotency and concurrency control for order, reservation, and payment flows.
- Before changes: inspect the existing source and identify impact on tests and diagrams.
- Verify each vertical slice with tests and update docs when contracts change.
