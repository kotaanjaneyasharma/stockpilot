# StockPilot Inventory App

A static HTML-based inventory management app that works on GitHub Pages and stores inventory data in Firebase Firestore.

## Features

- Stock entry form with:
  - Stock name
  - Description
  - Quantity
  - Date of receipt
  - Checked by
- Dashboard with current inventory table
- Decrement stock quantity when sold
- Report page with:
  - Graphical bar chart
  - Tabular summary
  - CSV download (inventory + report)
  - Chart PNG download
- Firebase Firestore persistence
- Local browser storage fallback if Firebase is not configured

## Files

- `index.html` - application UI shell
- `style.css` - styles and responsive layout
- `app.js` - inventory logic, Firebase integration, reports/export
- `firebase-config.js` - Firebase project config (replace placeholders)

## Firebase Setup

1. Create a Firebase project.
2. Enable Firestore Database.
3. Create a web app in Firebase project settings.
4. Copy Firebase web config into `firebase-config.js`.
5. Use Firestore rules appropriate for your environment (for testing only):

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /inventoryItems/{docId} {
      allow read, write: if true;
    }
  }
}
```

Use stricter authenticated rules for production.

## Run Locally

Open `index.html` in a browser.

## Deploy to GitHub Pages

1. Create a GitHub repository and push all files in this folder.
2. Open repository `Settings` -> `Pages`.
3. Set source to `Deploy from a branch`.
4. Select branch `main` and folder `/ (root)`.
5. Save and open the generated GitHub Pages URL.

## Notes

- If `firebase-config.js` still has placeholder values, the app automatically uses local browser storage.
- Configure Firebase before production use.
