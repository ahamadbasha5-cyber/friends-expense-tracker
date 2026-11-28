/*
 * CircleSplit Firebase configuration.
 * Paste the exact Realtime Database URL from:
 * Firebase Console > Build > Realtime Database > Data.
 */
const firebaseConfig = {
  apiKey: "AIzaSyDMBXKx5EcnQYwPgzBI7IN_mW0btgY1E9E",
  authDomain: "tripexpenses-b078d.firebaseapp.com",
  databaseURL: "PASTE_YOUR_REALTIME_DATABASE_URL_HERE",
  projectId: "tripexpenses-b078d",
  storageBucket: "tripexpenses-b078d.firebasestorage.app",
  messagingSenderId: "886639149059",
  appId: "1:886639149059:web:6641fe48ed5dc3c3628e36"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// Expose these instances on window so every classic script can access them.
window.database = firebase.database();
window.expenseRef = window.database.ref("expenseTracker");
