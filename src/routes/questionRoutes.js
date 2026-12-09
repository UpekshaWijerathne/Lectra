
const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");

const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const { db } = require("../firebaseAdmin");

// Convert Firestore question documents into JSON-friendly objects.
function serializeQuestion(document) {
  const data = document.data();

  return {
    id: document.id,
    ...data,
    createdAt:
      data.createdAt && typeof data.createdAt.toDate === "function"
        ? data.createdAt.toDate().toISOString()
        : data.createdAt || null,
  };
}

// Send a Server-Sent Event to the connected client.
function sendSseEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

// Check whether a user is authorized to access a lecture.
async function getLectureAccess(uid, lectureId) {
  const [userSnapshot, lectureSnapshot] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("lectures").doc(lectureId).get(),
  ]);

  if (!userSnapshot.exists) {
    return {
      allowed: false,
      status: 403,
      message: "User profile not found.",
    };
  }

  if (!lectureSnapshot.exists) {
    return {
      allowed: false,
      status: 404,
      message: "Lecture not found.",
    };
  }

  const role = userSnapshot.data().role;
  const lecture = lectureSnapshot.data();

  // Admins can access all lectures.
  if (role === "admin") {
    return { allowed: true, role, lecture };
  }

  // Only the lecturer who owns the lecture can access it.
  if (role === "lecturer" && lecture.lecturerId === uid) {
    return { allowed: true, role, lecture };
  }

  // Students must have joined the lecture.
  if (role === "student") {
    const participantSnapshot = await db
      .collection("lectures")
      .doc(lectureId)
      .collection("participants")
      .doc(uid)
      .get();

    if (participantSnapshot.exists) {
      return { allowed: true, role, lecture };
    }
  }

  return {
    allowed: false,
    status: 403,
    message: "You are not authorized to access this lecture.",
  };
}

// GET /api/questions/lectures/:lectureId/stream
// Stream initial questions and real-time changes using SSE.
router.get(
  "/lectures/:lectureId/stream",
  verifyToken,
  async (req, res) => {
    let unsubscribe = null;
    let heartbeat = null;
    let connectionClosed = false;

    // Check whether the client connection is still active.
    const isConnectionClosed = () =>
      connectionClosed || res.destroyed || res.writableEnded;

    // Clean up Firestore listener and heartbeat timer.
    const cleanup = () => {
      connectionClosed = true;

      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }

      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    try {
      const { lectureId } = req.params;

      // Verify lecture access.
      const access = await getLectureAccess(
        req.user.uid,
        lectureId
      );

      if (!access.allowed) {
        return res.status(access.status).json({
          success: false,
          message: access.message,
        });
      }

      // Configure SSE response headers.
      res.status(200);

      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });

      res.flushHeaders();

      // Listen for client disconnection.
      res.on("close", cleanup);

      // Keep the connection alive during periods without updates.
      heartbeat = setInterval(() => {
        if (isConnectionClosed()) {
          cleanup();
          return;
        }

        try {
          res.write(": keep-alive\n\n");
        } catch (error) {
          cleanup();
        }
      }, 25000);

      // Get all questions belonging to this lecture.
      const questionsQuery = db
        .collection("lectures")
        .doc(lectureId)
        .collection("questions");

      let isInitialSnapshot = true;

      // Listen for Firestore real-time updates.
      unsubscribe = questionsQuery.onSnapshot(
        (snapshot) => {
          if (isConnectionClosed()) {
            cleanup();
            return;
          }

          // Send the initial list of questions.
          if (isInitialSnapshot) {
            const questions = snapshot.docs
              .map(serializeQuestion)
              .sort((a, b) => {
                const aTime = a.createdAt
                  ? new Date(a.createdAt).getTime()
                  : 0;

                const bTime = b.createdAt
                  ? new Date(b.createdAt).getTime()
                  : 0;

                return aTime - bTime;
              });

            sendSseEvent(res, "snapshot", { questions });

            isInitialSnapshot = false;
            return;
          }

          // Send subsequent question changes.
          snapshot.docChanges().forEach((change) => {
            if (isConnectionClosed()) return;

            sendSseEvent(res, "question", {
              changeType: change.type,
              question: serializeQuestion(change.doc),
            });
          });
        },
        (error) => {
          console.error("Question stream error:", error);

          if (!isConnectionClosed()) {
            sendSseEvent(res, "error", {
              message: "The live question feed encountered an error.",
            });

            cleanup();
            res.end();
          }
        }
      );

      // Handle disconnection during listener registration.
      if (isConnectionClosed()) {
        cleanup();
      }
    } catch (error) {
      console.error("Question stream setup error:", error);

      cleanup();

      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message: "Failed to start the live question feed.",
        });
      }

      if (!res.writableEnded) {
        res.end();
      }
    }
  }
);

// POST /api/questions/lectures/:lectureId/questions/:questionId/upvote
// A joined student can upvote a question only once.
router.post(
  "/lectures/:lectureId/questions/:questionId/upvote",
  verifyToken,
  async (req, res) => {
    try {
      const { lectureId, questionId } = req.params;
      const uid = req.user.uid;

      // Verify that the caller is a student.
      const userSnapshot = await db.collection("users").doc(uid).get();

      if (!userSnapshot.exists || userSnapshot.data().role !== "student") {
        return res.status(403).json({
          success: false,
          message: "Only students can upvote questions.",
        });
      }

      const lectureRef = db.collection("lectures").doc(lectureId);
      const questionRef = lectureRef.collection("questions").doc(questionId);
      const participantRef = lectureRef.collection("participants").doc(uid);
      const voteRef = questionRef.collection("votes").doc(uid);

      // Atomically validate membership, prevent duplicate votes, and update
      // the field used by the frontend (upvotes).
      const result = await db.runTransaction(async (transaction) => {
        const [lecture, question, participant, existingVote] =
          await Promise.all([
            transaction.get(lectureRef),
            transaction.get(questionRef),
            transaction.get(participantRef),
            transaction.get(voteRef),
          ]);

        if (!lecture.exists || !question.exists) {
          return { error: "QUESTION_NOT_FOUND" };
        }

        if (!participant.exists) {
          return { error: "NOT_A_PARTICIPANT" };
        }

        if (existingVote.exists) {
          const currentData = question.data();
          const currentUpvotes = Number.isInteger(currentData.upvotes)
            ? currentData.upvotes
            : Number.isInteger(currentData.voteCount)
              ? currentData.voteCount
              : 0;

          return {
            error: "ALREADY_VOTED",
            upvotes: currentUpvotes,
          };
        }

        const questionData = question.data();
        // Read legacy voteCount once if present, but always write the
        // frontend's canonical upvotes field.
        const currentUpvotes = Number.isInteger(questionData.upvotes)
          ? questionData.upvotes
          : Number.isInteger(questionData.voteCount)
            ? questionData.voteCount
            : 0;

        const nextUpvotes = currentUpvotes + 1;

        transaction.create(voteRef, {
          userId: uid,
          createdAt: FieldValue.serverTimestamp(),
        });

        transaction.update(questionRef, {
          upvotes: nextUpvotes,
        });

        return { upvotes: nextUpvotes };
      });

      if (result.error) {
        const errors = {
          QUESTION_NOT_FOUND: [404, "Question not found in this lecture."],
          NOT_A_PARTICIPANT: [403, "Join the lecture before upvoting."],
          ALREADY_VOTED: [409, "You have already upvoted this question."],
        };

        const [statusCode, message] = errors[result.error];

        return res.status(statusCode).json({
          success: false,
          message,
          ...(result.upvotes !== undefined && { upvotes: result.upvotes }),
        });
      }

      return res.status(200).json({
        success: true,
        message: "Question upvoted successfully.",
        data: {
          lectureId,
          questionId,
          upvotes: result.upvotes,
        },
      });
    } catch (error) {
      console.error("Question upvote error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to upvote question.",
      });
    }
  }
);

module.exports = router;
