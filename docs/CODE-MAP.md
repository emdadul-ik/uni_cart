# Code map

```
index.html                  the single page that loads the app
.env                        Firebase keys (not uploaded to GitHub)
firebase-rules/firestore.rules   who can read and write each collection
src/main.ts                 starts the app
src/styles/style.css        colours and shared button/card styles
src/assets/images/          logo and pictures
src/core/                   used by every page
  firebase.ts   state.ts   router.ts   i18n.ts   ui.ts   notify.ts   images.ts
src/features/
  auth/         login, sign up, Google login
  home/         home page
  unimart/      shop, product page, cart, orders, seller panel
  unitask/      task board, task page, my tasks
  unidelivery/  booking, map, tracking, partner jobs
  reviews/      star ratings on a product page
  reports/      buyer reports a product, admin reviews reports
  dashboard/    dashboard, profile, notifications
  admin/        admin dashboard
  info/         About, Services, Contact, Privacy, Terms
```
`*.page.ts` = a screen. `*.service.ts` = logic without a screen.

## Where do I change ...
| Change | File |
|---|---|
| A word or label (English and Bangla) | `src/core/i18n.ts` |
| Menu, footer, contact details | `src/core/ui.ts` |
| Which page opens for an address | `src/core/router.ts` |
| Colours | `src/styles/style.css` |
| Home page | `src/features/home/home.page.ts` |
| Shop, cart, checkout | `src/features/unimart/unimart.page.ts` |
| Seller adds products | `src/features/unimart/seller.page.ts` |
| Orders and order status | `src/features/unimart/orders.page.ts` |
| Tasks | `src/features/unitask/unitask.page.ts` |
| Parcel booking, fees, map, tracking | `src/features/unidelivery/unidelivery.page.ts` |
| Reviews | `src/features/reviews/review.page.ts` |
| Reports | `src/features/reports/report.page.ts` |
| Admin | `src/features/admin/admin.page.ts` |
| Security rules | `firebase-rules/firestore.rules` |

## Collections
users, products, orders, carts, tasks, taskApplications, deliveries, notifications, reviews, reports.

## Add a page
1. Create `src/features/<folder>/<name>.page.ts` that returns `{ html, bind }`.
2. Add one line in `src/core/router.ts`.
3. Link to it with `<a href="#/name">` and add its words to `src/core/i18n.ts`.
