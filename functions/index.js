
const { setGlobalOptions } = require("firebase-functions");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { Resend } = require("resend");

const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

initializeApp({
  storageBucket: "taskcard-abe70.firebasestorage.app",
});

const adminAuth = getAuth();
const adminDb = getFirestore();
const bucket = getStorage().bucket();

setGlobalOptions({ maxInstances: 10 });

const resendApiKey = defineSecret("RESEND_API_KEY");

exports.submitFeedback = onCall(
  {
    secrets: [resendApiKey],
  },
  async (request) => {
    // Only signed-in, email-verified teachers can send feedback.
    if (
      !request.auth ||
      request.auth.token.email_verified !== true
    ) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in with a verified teacher account."
      );
    }

    const { name, email, category, message } = request.data || {};

    // Validate the feedback message.
    if (
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 5000
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a message of up to 5000 characters."
      );
    }

    if (
      typeof category !== "string" ||
      !category.trim() ||
      category.length > 100
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Please select a feedback category."
      );
    }

    const senderEmail =
      typeof email === "string" && email.trim()
        ? email.trim()
        : request.auth.token.email;

    if (
      typeof senderEmail !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a valid email address."
      );
    }

    const senderName =
      typeof name === "string" && name.trim()
        ? name.trim().slice(0, 100)
        : "TaskCard teacher";

    try {
      const resend = new Resend(resendApiKey.value());

      const result = await resend.emails.send({
        from: "TaskCard Feedback <onboarding@resend.dev>",
        to: ["gulminaayaz@hotmail.com"],
        replyTo: senderEmail,
        subject: `[TaskCard Feedback] ${category.trim().slice(0, 100)}`,
        text: `
New feedback received through TaskCard.

From: ${senderName}
Email: ${senderEmail}
Category: ${category.trim()}

Message:
${message.trim()}
        `,
      });

      if (result.error) {
        console.error("Resend error:", result.error);
        throw new Error("Email delivery failed.");
      }

      return {
        success: true,
        message: "Your feedback has been sent successfully.",
      };
    } catch (error) {
      console.error("Feedback email error:", error);

      throw new HttpsError(
        "internal",
        "We could not send your feedback. Please try again later."
      );
    }
  }
);


async function deleteDocumentsInBatches(snapshot) {
  const documents = snapshot.docs;

  for (let i = 0; i < documents.length; i += 400) {
    const batch = adminDb.batch();

    documents.slice(i, i + 400).forEach((document) => {
      batch.delete(document.ref);
    });

    await batch.commit();
  }
}

exports.deleteMyAccount = onCall(
  {
    region: "us-central1",
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in before deleting your account."
      );
    }

    const uid = request.auth.uid;

    if (request.auth.token.email_verified !== true) {
      throw new HttpsError(
        "permission-denied",
        "Please verify your email before deleting your account."
      );
    }

    const authTime = request.auth.token.auth_time;
    const currentTime = Math.floor(Date.now() / 1000);

    if (
      typeof authTime !== "number" ||
      currentTime - authTime > 5 * 60 ||
      currentTime - authTime < 0
    ) {
      throw new HttpsError(
        "failed-precondition",
        "For security, please sign in again before deleting your account."
      );
    }

    try {
      const subjectsSnapshot = await adminDb
        .collection("subjects")
        .where("ownerId", "==", uid)
        .get();

      const entriesSnapshot = await adminDb
        .collection("dailyEntries")
        .where("ownerId", "==", uid)
        .get();

      // Delete photos belonging to this teacher's subjects.
      for (const subjectDoc of subjectsSnapshot.docs) {
        const subjectId = subjectDoc.id;

        await bucket.deleteFiles({
          prefix: `classwork/${subjectId}/`,
        });

        await bucket.deleteFiles({
          prefix: `homework/${subjectId}/`,
        });
      }

      // Delete daily entries and subjects.
      await deleteDocumentsInBatches(entriesSnapshot);
      await deleteDocumentsInBatches(subjectsSnapshot);

      // Delete the Authentication account last.
      await adminAuth.deleteUser(uid);

      return {
        success: true,
        message: "Your account and associated data have been deleted.",
      };
    } catch (error) {
      console.error("ACCOUNT DELETION ERROR:", error);

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        "Account deletion could not be completed. Please try again or contact support."
      );
    }
  }
);
