# CircleSplit — Friends Group Expense Tracker (Cloud Firestore)

Responsive friends expense tracker using HTML, CSS, Vanilla JavaScript, Firebase **Cloud Firestore Compat SDK**, and Chart.js.

## Features
- Add friends dynamically; edit names and profile colors.
- Add, edit, and delete expenses.
- Equal, selected-friend, and custom-amount splits.
- Automatic contributions, shares, balances, and suggested settlements.
- Dashboard, recent activity, and category charts.
- Daily, weekly, and monthly analytics.
- Search/filter expense history and export CSV.
- Live updates through Firestore `onSnapshot()` listeners.
- INR currency formatting.

## Firebase setup
The project is configured for Firebase project `tripexpenses-b078d` using the configuration supplied by the project owner. **No `databaseURL` is required for Cloud Firestore.**

1. In Firebase Console, select `tripexpenses-b078d`.
2. Open **Build → Firestore Database** and ensure a Firestore database has been created.
3. In **Firestore Database → Rules**, configure rules suitable for your authentication and group-access model.
4. The included `firestore.rules.example` denies all access by default. It is a secure template, not a ready-to-use rule set for this unauthenticated demo.
5. Open `index.html` using VS Code Live Server (not `file://`).

## Firestore collections
```text
friends/{friendId}
  name, color, createdAt

expenses/{expenseId}
  description, amount, paidBy, date, category, splitType, shares, createdAt, updatedAt
```

The app calculates balances from the expense documents; it does not maintain manually editable totals or write settlement documents.

## Run locally
1. Open the folder in VS Code.
2. Start Live Server on `index.html`.
3. Open browser Developer Tools → Console and check for `Firestore connected` in the sidebar.

Internet access is required for Firebase and Chart.js CDN scripts.

## Security warning
This front-end currently has no Firebase Authentication, user accounts, or group isolation. Do not enable public read/write rules or use it for private financial data as-is. Add Authentication and enforce per-group authorization in Firestore Security Rules before deployment. Never use `allow read, write: if true` on a production database.

## Notes
- Existing data stored in Realtime Database is not automatically copied to Firestore. This version reads/writes Firestore collections named `friends` and `expenses`.
- Historical expenses retain friend document IDs if a friend is removed outside this UI; such payers display as Unknown/Removed friend.
- Suggested settlements are calculations only; the app does not transfer money.
