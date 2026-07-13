// 從 Firebase 主控台 → 專案設定 → 你的應用程式（Web app）複製過來，貼在這裡即可。
// 這組設定是「公開」的用戶端設定值，不是密鑰；真正的存取控制由 Firestore 安全規則把關（見 firestore.rules）。
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};
