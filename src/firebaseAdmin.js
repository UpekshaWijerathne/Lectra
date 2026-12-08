
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const fs = require("node:fs");
const path = require("node:path");

const isEmulator =
  Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
  Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);

let app = getApps()[0];

if (!app) {
  if (isEmulator) {
    app = initializeApp({
      projectId:
        process.env.GCLOUD_PROJECT ||
        process.env.FIREBASE_PROJECT_ID ||
        "demo-lectra",
    });

    console.log("Firebase Admin SDK connected to local emulators.");
  } else {
    const serviceAccountPath = path.join(
      __dirname,
      "../serviceAccountKey.json"
    );

    if (!fs.existsSync(serviceAccountPath)) {
      throw new Error(
        "Firebase service account key is missing. " +
        "Configure emulator environment variables for local testing."
      );
    }

    const serviceAccount = require(serviceAccountPath);

    app = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    });

    console.log("Firebase Admin SDK initialized successfully.");
  }
}

const db = getFirestore(app);

module.exports = { db, app };
