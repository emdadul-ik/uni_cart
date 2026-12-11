# UniCart

Campus marketplace for students: UniMart (shop), UniTask (small jobs) and UniDelivery (parcels).
Built with HTML, Tailwind CSS, TypeScript, Firebase (Authentication and Firestore) and Google Maps.

## Run on your computer
1. `npm install`
2. `npm run dev` and open the address it prints (usually http://localhost:5173)

The `.env` file holds your Firebase keys. Add `VITE_GMAPS_KEY` to turn on the delivery map. `VITE_FB_STORAGE_BUCKET` is required for new profile and product image uploads
(enable "Maps JavaScript API" and "Directions API" in Google Cloud). Without it, delivery booking still works with typed locations.

## Firebase setup
1. Authentication > Sign-in method: turn on **Email/Password** and **Google**.
2. Firestore Database: create it, then paste `firebase-rules/firestore.rules` in the **Rules** tab and click **Publish**.
3. Storage: create the Firebase Storage bucket, copy its exact bucket name into `VITE_FB_STORAGE_BUCKET`, and publish `firebase-rules/storage.rules` in Storage > Rules.
4. First admin: sign up, then in Firestore open `users/<your uid>` and set `roles` to `["customer","admin"]`.

## Deploy
Push to GitHub, import the repo in Vercel, and add the `VITE_*` values from `.env` as environment variables.
Then add your Vercel domain in Firebase > Authentication > Settings > Authorized domains.

## Edit
Contact details: `CONTACT` in `src/core/ui.ts`. Logo: `src/assets/images/logo.png`.
Home page pictures go in `src/assets/images/` with these names: `hero`, `about`, `mart-hero`, `task-hero`, `delivery-hero`.
See `docs/CODE-MAP.md` to find where each part of the code lives.
