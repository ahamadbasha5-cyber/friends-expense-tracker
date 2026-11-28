/* Firebase Cloud Firestore configuration — Compat SDK. */
const firebaseConfig = {
  apiKey: "AIzaSyDMBXKx5EcnQYwPgzBI7IN_mW0btgY1E9E",
  authDomain: "tripexpenses-b078d.firebaseapp.com",
  projectId: "tripexpenses-b078d",
  storageBucket: "tripexpenses-b078d.firebasestorage.app",
  messagingSenderId: "886639149059",
  appId: "1:886639149059:web:6641fe48ed5dc3c3628e36"
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
window.db = firebase.firestore();
console.log("Firebase Cloud Firestore initialized.");
