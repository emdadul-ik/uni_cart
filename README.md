# UniCart

Campus marketplace for students: UniMart (shop), UniTask (small jobs) and UniDelivery (parcels).
Built with HTML, Tailwind CSS, TypeScript, Firebase (Authentication and Firestore) and Google Maps.

## Run on your computer
1. `npm install`
2. `npm run dev` and open the address it prints (usually http://localhost:5173)

Copy `.env.example` to `.env` and fill in the Firebase Web App values from Project settings > General > Your apps.
Set `VITE_FB_STORAGE_BUCKET` to the exact Storage bucket name shown in Firebase Storage.
Add `VITE_GMAPS_KEY` to enable the delivery map (enable Maps JavaScript API and Directions API in Google Cloud). Restrict the key by HTTP referrer to your local/production domains and by API to only the APIs the app uses. For Firebase App Check, register the web app with reCAPTCHA v3 in Firebase Console and set `VITE_RECAPTCHA_V3_SITE_KEY` to the public site key. App Check enforcement for callable Functions stays off until the production site key is deployed and verified.
Without a Maps key, delivery booking still works with typed locations; without a Storage bucket, new profile and product image uploads are unavailable.

## Firebase setup
1. Authentication > Sign-in method: turn on **Email/Password** and **Google**.
2. Firestore Database: create it. Run the emulator security tests first; do not publish the new production Rules directly from the Console before the release checklist is complete.
3. Storage: create the Firebase Storage bucket and copy its exact bucket name into `VITE_FB_STORAGE_BUCKET`. The Storage Rules are included in the later Firebase CLI deployment.
4. First admin: sign up, then in Firestore open `users/<your uid>` and set `roles` to `["customer","admin"]`.
5. Install the Firebase CLI, confirm the default project alias is `unicart-ca02e` (`firebase use`), and select it with `firebase use default`. Verify the Firestore region in Firebase Console before deployment. The Functions SDK and backend currently use `asia-south1`; update them together if your Firestore database is elsewhere.
6. Configure Firebase App Check in Firebase Console using reCAPTCHA v3. Set `VITE_RECAPTCHA_V3_SITE_KEY` in the web app environment. Keep `ENFORCE_APP_CHECK=false` in local/emulator and staging environments until a real browser request is receiving valid App Check tokens.
7. After verifying the App Check token flow, set `ENFORCE_APP_CHECK=true` in `functions/.env.unicart-ca02e` for the production project.
8. Run the emulator test suite and deploy the trusted Functions, Firestore rules/indexes and Storage rules only after the project, region and App Check configuration are verified:
   `firebase deploy --only functions,firestore:rules,firestore:indexes,storage`

## Account roles and delivery privacy
New accounts start as customers. Seller, task-provider and delivery-partner access is requested from the relevant page and must be approved from Admin > Role requests. Do not add these roles manually to a normal user's profile.
Unassigned delivery partners see only an approximate pickup/destination area, parcel type and fee. Exact addresses and sender/receiver contact details are stored separately and become readable only to the customer, an admin, and the partner after accepting the delivery.

## Deploy
Push to GitHub, import the repo in Vercel, and add the `VITE_*` values from `.env` as environment variables.
Then add your Vercel domain in Firebase > Authentication > Settings > Authorized domains. Set all required Vite environment variables, including `VITE_RECAPTCHA_V3_SITE_KEY` after registering App Check. Never place service-account credentials or other private server secrets in a `VITE_` variable.

## Edit
Contact details: `CONTACT` in `src/core/ui.ts`. Logo: `src/assets/images/logo.png`.
Home page pictures go in `src/assets/images/` with these names: `hero`, `about`, `mart-hero`, `task-hero`, `delivery-hero`.
See `docs/CODE-MAP.md` to find where each part of the code lives.
