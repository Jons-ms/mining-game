/* Firebase setup for CRYP Mining Game.
 * This web config is public by design; protect your database with Firebase Security Rules.
 */
(() => {
  "use strict";

  const firebaseConfig = {
    apiKey: "AIzaSyAu8x-RIQRlux8pD9ebKPsEwe61OTKE6a4",
    authDomain: "cryp-togame.firebaseapp.com",
    projectId: "cryp-togame",
    storageBucket: "cryp-togame.firebasestorage.app",
    messagingSenderId: "917610798196",
    appId: "1:917610798196:web:698b409f745c78b5428521",
    measurementId: "G-NGBSDN3H8B"
  };

  if (!window.firebase) {
    console.error("Firebase SDK не завантажився. Перевір підключення до інтернету.");
    window.crypFirebase = { ready: false, error: "sdk-missing" };
    return;
  }

  // Admin impersonation: the console opens the game with "#imp=<custom token>" (adminAction "impersonate"). Such a tab
  // runs on a SEPARATE Firebase app with in-memory persistence, so it never touches the admin's own account in the
  // other tabs, and the player session ends the moment this tab is closed. Nothing of it is stored anywhere.
  const impMatch = /[#&]imp=([^&]+)/.exec(window.location.hash);
  const impToken = impMatch ? decodeURIComponent(impMatch[1]) : null;
  if (impToken) {
    // Drop the token from the address bar at once: it must not sit in history or be copied from the URL.
    try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (error) { /* ignore */ }
    window.crypImpersonating = true;
  }

  try {
    const app = impToken
      ? window.firebase.initializeApp(firebaseConfig, "imp")
      : (window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(firebaseConfig));

    const auth = window.firebase.auth(app);
    const db = app.firestore();
    // Cloud Functions run the game logic; the region must match functions/index.js.
    const functions = window.firebase.functions ? app.functions("europe-west1") : null;

    // Локальна розробка: на localhost гра підключається до Firebase Emulator Suite
    // (firebase.emu.json: auth 9099, firestore 8080, functions 5001). На проді не діє.
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      auth.useEmulator(`http://${host}:9099`, { disableWarnings: true });
      db.useEmulator(host, 8080);
      if (functions) functions.useEmulator(host, 5001);
      console.info("Firebase: використовується локальний емулятор.");
    }

    window.crypFirebase = { ready: true, app, auth, db, functions };
    console.info("Firebase ініціалізовано для CRYP Mining Game.");

    // In an impersonation tab, keep the session in memory only (this tab, until it is closed) and sign in with the
    // one-off token. A failure leaves the ordinary sign-in screen, which is the safe default.
    if (impToken) {
      auth.setPersistence(window.firebase.auth.Auth.Persistence.NONE)
        .then(() => auth.signInWithCustomToken(impToken))
        .catch((error) => console.error("Тимчасовий вхід не вдався:", error));
    }
  } catch (error) {
    console.error("Не вдалося ініціалізувати Firebase:", error);
    window.crypFirebase = { ready: false, error };
  }
})();
