
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAfNKunN3T429B9Y_Ds9ufV3lehSBm4kPE",
  authDomain: "eco-scan-clg.firebaseapp.com",
  projectId: "eco-scan-clg",
  storageBucket: "eco-scan-clg.firebasestorage.app",
  messagingSenderId: "1047786286875",
  appId: "1:1047786286875:web:f11b1504f4a88e09ea2dbe",
  measurementId: "G-RV2B47GWG5"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
