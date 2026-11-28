
// Firebase Compat SDK
const firebaseConfig = {
    apiKey: "AIzaSyDMBXKx5EcnQYwPgzBI7IN_mW0btgY1E9E",
    authDomain: "tripexpenses-b078d.firebaseapp.com",
    databaseURL: "YOUR_REALTIME_DATABASE_URL",
    projectId: "tripexpenses-b078d",
    storageBucket: "tripexpenses-b078d.firebasestorage.app",
    messagingSenderId: "886639149059",
    appId: "1:886639149059:web:6641fe48ed5dc3c3628e36"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Initialize Realtime Database
window.database = firebase.database();
window.expenseRef = window.database.ref("expenseTracker");

console.log("Firebase connected successfully!");
