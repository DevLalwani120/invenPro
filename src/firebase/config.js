// ================================================================
//  📝 FILL THIS FILE ONLY — your project details go here
// ================================================================

import { initializeApp } from "firebase/app";
import { getFirestore }  from "firebase/firestore";
import { getAuth }              from "firebase/auth";

// ── 1. Firebase ──────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyDYpO5mcN3sl8_705POXCM3ZklOEgAnidw",
  authDomain: "langarstore-e887d.firebaseapp.com",
  projectId: "langarstore-e887d",
  storageBucket: "langarstore-e887d.firebasestorage.app",
  messagingSenderId: "814742274742",
  appId: "1:814742274742:web:7306f4ddabb591c2c1dc17",
  measurementId: "G-RD9148QHVR"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
// ✅ SET YOUR ADMIN EMAIL HERE — only this email sees Admin Panel
export const ADMIN_EMAIL = "rdprojects@gmail.com";
export const FIREBASE_API_KEY = firebaseConfig.apiKey;