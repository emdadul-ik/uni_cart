# Remaining security and production-readiness work

This document records work that must be completed before treating UniCart as production-ready. The current security branch is not deployed.

## Already included in this branch

- Firestore authorization and data-shape validation for users, products, orders, tasks, applications, deliveries, reviews, reports and notifications.
- Admin approval for seller, task-provider and delivery-partner roles.
- Buyer cart isolation and a callable trusted checkout transaction that revalidates prices, reserves/decrements stock, and creates orders atomically.
- Client order creation is blocked by Firestore Rules; only the trusted Cloud Function can create new orders.
- Seller product forms now require an explicit stock quantity; availability is derived from stock. Cancelled new orders restore stock only once through a trusted trigger.
- Private delivery contact and exact address details stored separately from partner-visible request summaries.
- Firebase Storage uploads for new product and profile images, with file-type/size and owner-folder checks. Product image uploads additionally require an active, admin-approved seller via Firebase Auth custom claims synced from the protected profile; profile images use one fixed object name per user.
- Firestore composite indexes for delivery and task-application queries.
- Firestore and Storage emulator regression tests, plus TypeScript/build checks in GitHub Actions.
- Route-level lazy loading for Home, Auth, UniMart, UniTask, UniDelivery, Admin and other feature pages.
- Task selection now atomically marks the chosen applicant as selected and all other pending applicants as rejected; repeated order-status saves are idempotent.
- Notifications are emitted by trusted Firestore event triggers for order, task, delivery, review, report and role-request events; client-created notifications are denied.
- Admin account deletion uses a callable Admin SDK function that deletes the Firebase Auth account, profile, owned image objects and direct private records, deactivates seller products, and anonymizes or cancels related marketplace records.
- Admin product deletion uses a callable Admin SDK function that removes the Firestore product record and its owned Storage image.
- Email verification is sent during password signup, shown on the dashboard with resend/check controls, and required by Firestore Rules before a user can request a privileged role.
- Unknown review/report status labels are HTML-escaped; product/report navigation IDs are URL-encoded. Translation fallback strings are escaped before HTML rendering.

## Trusted backend work still required

1. **Checkout and stock follow-up:** The callable `createCheckout` function now re-reads product prices, checks stock and decrements inventory transactionally. Eligible order cancellation events restore the stock once, using an idempotent Firestore transaction. Before enabling it in production, backfill a verified `stockQty` for every existing product; old products without stock intentionally fail checkout until a seller/admin enters the real count. Run callable-function integration tests against the Functions + Firestore emulators and verify the configured Functions region matches the Firestore database region.
2. **Notifications follow-up:** Core event triggers are now in place and direct client creation is blocked. Add emulator integration tests for trigger retries and each event type, then monitor event delivery and dead-letter failures.
3. **Account deletion follow-up:** The Admin SDK callable now deletes the Firebase Authentication account, profile, owned image objects and private records. It anonymizes order/task records and cancels active delivery/task records. Add callable integration tests covering partial failures and retry behavior before production.
4. **Storage follow-up:** Product image uploads now require an active approved seller and are limited to the seller's own UID folder and 3 MB image files. Admin product/report deletion removes the corresponding image through a trusted callable. The unused report-evidence Storage path remains closed; current report UI stores compressed evidence in Firestore.
5. **Delivery pricing:** If fees should depend on route distance, calculate the route and price on a trusted backend. Current published prices remain fixed by parcel size (small/medium/large).

## Data migration and compatibility

- Existing delivery records are supported by a read-only legacy fallback for the owner and already-assigned partner. New bookings use the separate `deliveryPrivate/{deliveryId}` document.
- Existing multi-item orders may not satisfy the new one-product-per-order review/report rule. Plan a trusted migration or a compatibility rule before relying on reviews/reports for historical orders.
- Existing Base64 product/profile images remain readable for compatibility. New product/profile image uploads use Firebase Storage.
- **Existing privileged roles require a pre-deploy audit:** profiles created before the role-request system may already contain `seller`, `task_provider` or `delivery_partner`. The new rules stop future self-assignment but do not prove those legacy role values were approved. Review existing role-bearing profiles and approve/revoke each before publishing the rules.

## Dependency security baseline

- Updated the modular Firebase Web SDK to `firebase@13.5.0`; the resolved Firestore package is `@firebase/firestore@4.21.0` and the resolved gRPC dependency is `@grpc/grpc-js@1.14.7`.
- The CI `npm audit` check reported **0 vulnerabilities** after the upgrade (previously 4 high-severity advisories).
- The security regression suite uses `@firebase/rules-unit-testing@6.0.0`, which supports the Firebase 13 SDK line.
- CI uses Node.js 22 for the current Firebase dependency tree.

## Additional hardening before launch

- MFA remains a policy decision. Email verification is enforced for new privileged-role requests; assess whether to require it for all existing privileged accounts and for sensitive account operations.
- Build output is passing, but Vite still reports a large shared entry chunk (~794 KB minified, ~203 KB gzip); route pages are split, and Firebase SDK chunking remains a performance follow-up.
- Upgrade the callable function to `enforceAppCheck: true` after configuring Firebase App Check for the web app; it is currently disabled for the development rollout.
- Restrict the Google Maps API key to the production domains and only the required APIs.
- Deploy the new Firestore rules, indexes and Storage rules only after the final emulator suite is green; then smoke-test customer, seller, task-provider, delivery-partner and admin accounts against the deployed Firebase project.

## Deployment commands

After selecting the correct Firebase project and confirming the target project, deploy with:

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

Do not run the deployment command against production until the release owner approves it.
