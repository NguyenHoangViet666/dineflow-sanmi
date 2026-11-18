# Hướng dẫn phát triển: DineFlow / SANMI

## Sources of truth
- `docs/requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx`
- `docs/requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx`

## Scope
- Single restaurant SANMI; dine-in table service; Korean, Chinese and Japanese menu.
- P0 priorities: waiter tablet, guest reservation web, staff operations web, shared API.
- A customer does not directly send orders to kitchen. The waiter sends order batches.
- One active dining session per table; many order batches per session; one bill per payable session.
- Each employee has one business role; backend enforces role/object authorization.
- Do not implement P1/P2 features as if P0 requires them.

## Current state
This repository is a *week-1 skeleton only*. There is no database, authentication,
reservation engine, order persistence, KDS routing, billing, or payment processing.
Do not present UI placeholders as completed functions.

## Development rules
- Preserve BRD/SRS identifiers when creating work items or tests.
- Apply database migrations; never store secrets in the repository.
- Backend commits authoritative business state before realtime notification.
- Design idempotency and concurrency control for order, reservation, and payment flows.
- Before changes: inspect the existing source and identify impact on tests and diagrams.
- Verify each vertical slice with tests and update docs when contracts change.
