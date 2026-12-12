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
- Firestore and Storage Rules emulator regression tests, Cloud Functions unit and emulator integration tests, plus TypeScript/build checks in GitHub Actions.
- Route-level lazy loading for Home, Auth, UniMart, UniTask, UniDelivery, Admin and other feature pages.
- Task selection now atomically marks the chosen applicant as selected and all other pending applicants as rejected; repeated order-status saves are idempotent.
- Notifications are emitted by trusted Firestore event triggers for order, task, delivery, review, report and role-request events; client-created notifications are denied.
- Admin account deletion uses a callable Admin SDK function that deletes the Firebase Auth account, profile, owned image objects and direct private records, deactivates seller products, and anonymizes or cancels related marketplace records.
- Admin product deletion uses a callable Admin SDK function that removes the Firestore product record and its owned Storage image.
- Email verification is sent during password signup, shown on the dashboard with resend/check controls, and required by Firestore Rules before a user can request a privileged role.
- Unknown review/report status labels are HTML-escaped; product/report navigation IDs are URL-encoded. Translation fallback strings are escaped before HTML rendering.
- Admin → Legacy role audit can record one-time Retain/Revoke decisions for older seller, task-provider, delivery-partner and service-provider roles that predate role requests.

## Trusted backend work still required

1. **Checkout and stock follow-up:** The callable `createCheckout` function now re-reads product prices, checks stock and decrements inventory transactionally. Eligible order cancellation events restore the stock once, using an idempotent Firestore transaction. Before enabling it in production, backfill a verified `stockQty` for every existing product; old products without stock intentionally fail checkout until a seller/admin enters the real count. Callable-function emulator integration tests now cover price tampering, insufficient/legacy stock, idempotency, multi-item atomic failure and cancellation restock. Verify the configured Functions region matches the Firestore database region before deployment.
2. **Notifications follow-up:** Core event triggers are now in place and direct client creation is blocked. Emulator integration tests now cover task, application, delivery, review, report, role-request and order notifications. Production monitoring of trigger retries and dead-letter failures remains a launch follow-up.
3. **Account deletion follow-up:** The Admin SDK callable now deletes the Firebase Authentication account, profile, owned image objects and private records. It anonymizes order/task records and cancels active delivery/task records. Emulator tests now cover Auth deletion, Storage cleanup, record anonymization and repeated-delete retries. Add production monitoring/alerting for failed cleanup attempts before launch.
4. **Storage follow-up:** Product image uploads now require an active approved seller and are limited to the seller's own UID folder and 3 MB image files. Admin product/report deletion removes the corresponding image through a trusted callable. The unused report-evidence Storage path remains closed; current report UI stores compressed evidence in Firestore.
5. **Delivery pricing:** If fees should depend on route distance, calculate the route and price on a trusted backend. Current published prices remain fixed by parcel size (small/medium/large).

## Data migration and compatibility

- Existing delivery records are supported by a read-only legacy fallback for the owner and already-assigned partner. New bookings use the separate `deliveryPrivate/{deliveryId}` document.
- Existing multi-item orders may not satisfy the new one-product-per-order review/report rule. Plan a trusted migration or a compatibility rule before relying on reviews/reports for historical orders.
- Existing Base64 product/profile images remain readable for compatibility. New product/profile image uploads use Firebase Storage.
- **Existing privileged roles require a pre-deploy audit:** Admin → Legacy role audit lists existing seller/task-provider/delivery-partner/service-provider roles without an approved role request or previous audit decision. Retain/Revoke decisions are written by a trusted callable to the server-only `legacyRoleReviews` collection. Review all rows before deploying the new rules.

## Dependency security baseline

- Updated the modular Firebase Web SDK to `firebase@13.5.0`; the resolved Firestore package is `@firebase/firestore@4.21.0` and the resolved gRPC dependency is `@grpc/grpc-js@1.14.7`.
- The latest CI `npm audit` check reported **0 vulnerabilities** (0 low, 0 moderate, 0 high and 0 critical) after the dependency update. This is a point-in-time report; rerun audit before release.
- The security regression suite uses `@firebase/rules-unit-testing@6.0.0`, which supports the Firebase 13 SDK line.
- CI uses Node.js 22 for the current Firebase dependency tree.

## Additional hardening before launch

- MFA is not yet enforced in the app. Before launch, enable multi-factor authentication for administrator accounts at minimum; consider requiring it for seller and delivery-partner accounts. Complete enrollment testing before tightening access.
- Build output is passing, but Vite still reports a large shared entry chunk (~794 KB minified, ~203 KB gzip); route pages are split, and Firebase SDK chunking remains a performance follow-up.
- App Check is wired through `VITE_RECAPTCHA_V3_SITE_KEY` and the Functions `ENFORCE_APP_CHECK` switch. Enforcement remains off by default and must only be enabled after Firebase Console registration and production hosting configuration.
- Restrict the Google Maps API key to the production domains and only the required APIs.
- Deploy the new Firestore rules, indexes and Storage rules only after the final emulator suite is green; then smoke-test customer, seller, task-provider, delivery-partner and admin accounts against the deployed Firebase project.

## Final configuration checklist

### Firebase App Check
1. In Firebase Console, open **App Check**, select the UniCart web app, register the reCAPTCHA v3 provider, and add the production domain.
2. Put the provider's public site key in `VITE_RECAPTCHA_V3_SITE_KEY` in your local `.env` and production hosting environment (for example, Vercel). Do not put private server credentials in any `VITE_` variable.
3. Copy `functions/.env.example` to `functions/.env.unicart-ca02e` and set `ENFORCE_APP_CHECK=true` only after App Check tokens are being received by the real web app. Keep the default false for emulator/local development.
4. Deploy the Functions update after App Check is configured, then test a real browser checkout and confirm callable requests without a valid App Check token are rejected.

### Firestore and Functions region
Confirm the actual Firestore location before deployment:

```bash
gcloud firestore databases describe --database="(default)" --project="<PROJECT_ID>" --format="value(locationId)"
```

The browser Functions SDK and backend Functions currently target `asia-south1`. The reported Firestore database location must match. If it does not, change the client Functions region and every regional Function together before deploying; do not guess the region from the hosting location.

### Google Maps API key
In Google Cloud Console → APIs & Services → Credentials, restrict `VITE_GMAPS_KEY` with HTTP referrers (production domains and localhost only for development) and API restrictions covering only the Maps APIs that UniDelivery uses. The `VITE_` key is visible in browser code; restrictions, not secrecy, protect it.

### Account security and delivery fees
- Enable and test MFA for administrator accounts before launch; decide whether seller and delivery-partner accounts must also enroll.
- Current delivery fees are fixed by parcel size (small, medium, large). Distance-based pricing is not implemented; add it only after approving a fee formula and calculating/validating it in a trusted backend.
- Use Admin → Legacy role audit to review existing seller, task-provider, delivery-partner and service-provider roles that have no approved role request. Retain/revoke decisions are written to the server-only audit collection. Do not deploy until every legacy privileged role is reviewed.

### Release gate
Deploy Firestore rules, indexes, Storage rules and Cloud Functions only after the final emulator suite passes, Firestore region and target Firebase project are confirmed, legacy privileged roles are reviewed, App Check is configured, Maps key restrictions are applied and account MFA policy is decided. Then smoke-test customer, seller, task-provider, delivery-partner and admin accounts against the intended project.

## Deployment commands

After selecting the correct Firebase project, confirming its Firestore region, registering App Check, verifying production environment variables and obtaining release-owner approval, deploy the trusted backend and Firebase data controls:

```bash
firebase deploy --only functions,firestore:rules,firestore:indexes,storage
```

Deploy Hosting separately only after the production environment variables (Firebase config, Maps key and App Check site key) have been set in the hosting provider.

Do not run these commands against production until the release owner explicitly approves the target project and deployment.
