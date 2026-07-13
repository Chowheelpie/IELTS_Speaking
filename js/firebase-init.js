import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const provider = new GoogleAuthProvider();

export function signIn() {
  return signInWithPopup(auth, provider);
}

export function signOutUser() {
  return signOut(auth);
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function answersCollection(uid) {
  return collection(db, "users", uid, "answers");
}

export function answerDoc(uid, questionId) {
  return doc(db, "users", uid, "answers", questionId);
}

export function saveAnswer(uid, questionId, text, meta) {
  return setDoc(
    answerDoc(uid, questionId),
    { text, updatedAt: serverTimestamp(), ...meta },
    { merge: true }
  );
}

export function deleteAnswer(uid, questionId) {
  return deleteDoc(answerDoc(uid, questionId));
}

export function watchAnswers(uid, callback) {
  return onSnapshot(answersCollection(uid), (snapshot) => {
    const map = {};
    snapshot.forEach((d) => {
      map[d.id] = d.data();
    });
    callback(map);
  });
}
