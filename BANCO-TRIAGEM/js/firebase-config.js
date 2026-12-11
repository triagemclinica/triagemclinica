// Firebase via CDN (módulos ES) — funciona direto no GitHub Pages, sem build.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyCOcJYkWfHDYkd4DmKQAiog0ZcIlKwnTVk",
  authDomain: "bdclinico.firebaseapp.com",
  databaseURL: "https://bdclinico-default-rtdb.firebaseio.com",
  projectId: "bdclinico",
  storageBucket: "bdclinico.firebasestorage.app",
  messagingSenderId: "715161503003",
  appId: "1:715161503003:web:440b6c444fc52ee13fffbe"
};

// ⚠️ TROQUE pelo e-mail do administrador principal (em minúsculas).
// Use o MESMO e-mail no arquivo database.rules.json (troque todas as ocorrências de admin@exemplo.com).
export const ADMIN_EMAIL = "admin@exemplo.com";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = "pt-BR";
export const db = getDatabase(app);
