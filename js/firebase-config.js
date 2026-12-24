
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCccYBYLMpRquRFROuIRqkO6SqcQOGHB1Q",
  authDomain: "econex-b63ed.firebaseapp.com",
  projectId: "econex-b63ed",
  storageBucket: "econex-b63ed.firebasestorage.app",
  messagingSenderId: "961287801324",
  appId: "1:961287801324:web:b6c820868e009e310e98c9",
  measurementId: "G-TVMTP48YGV"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
