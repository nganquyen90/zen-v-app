import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

// Firebase web config is public by design. Access is controlled by firestore.rules
// and by the checks inside the Cloud Functions (functions/index.js).
const firebaseConfig = {
  apiKey: "AIzaSyB5icYhGMu-zhf05Dc1Ezjva6p_WkMO9Ag",
  authDomain: "zen-v-project.firebaseapp.com",
  projectId: "zen-v-project",
  storageBucket: "zen-v-project.firebasestorage.app",
  messagingSenderId: "759253391543",
  appId: "1:759253391543:web:4f19a94853a2d5980d1532",
  measurementId: "G-TWJTRDFSL7"
};

// Keep in sync with setGlobalOptions({ region }) in functions/index.js
export const FUNCTIONS_REGION = 'asia-southeast1';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Offline cache: check-ins and self-care days are saved without a connection and synced later.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const functions = getFunctions(app, FUNCTIONS_REGION);
