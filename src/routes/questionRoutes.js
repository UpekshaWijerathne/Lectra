
const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");

const router = express.Router();
const verifyToken = require("../middleware/authMiddleware");
const allowRoles = require("../middleware/roleMiddleware");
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
        .collection("questions")
        .where("lectureId", "==", lectureId);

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

// POST /api/questions/:questionId/upvote
// A student can upvote a question only once.
router.post("/:questionId/upvote", verifyToken, async (req, res) => {
  try {
    const { questionId } = req.params;
    const uid = req.user.uid;

    // Verify that the user is a student.
    const userSnapshot = await db.collection("users").doc(uid).get();

    if (!userSnapshot.exists || userSnapshot.data().role !== "student") {
      return res.status(403).json({
        success: false,
        message: "Only students can upvote questions.",
      });
    }

    const questionRef = db.collection("questions").doc(questionId);
    const questionSnapshot = await questionRef.get();

    if (!questionSnapshot.exists) {
      return res.status(404).json({
        success: false,
        message: "Question not found.",
      });
    }

    const lectureId = questionSnapshot.data().lectureId;

    const participantRef = db
      .collection("lectures")
      .doc(lectureId)
      .collection("participants")
      .doc(uid);

    // Each student's vote is stored under their UID.
    const voteRef = questionRef.collection("votes").doc(uid);

    // Atomically check the vote and update the question count.
    const result = await db.runTransaction(async (transaction) => {
      const [currentQuestion, existingVote, participant] =
        await Promise.all([
          transaction.get(questionRef),
          transaction.get(voteRef),
          transaction.get(participantRef),
        ]);

      if (!currentQuestion.exists) {
        return { error: "QUESTION_NOT_FOUND" };
      }

      if (!participant.exists) {
        return { error: "NOT_A_PARTICIPANT" };
      }

      if (existingVote.exists) {
        return {
          error: "ALREADY_VOTED",
          voteCount: currentQuestion.data().voteCount || 0,
        };
      }

      const currentCount = currentQuestion.data().voteCount;

      const voteCount =
        Number.isInteger(currentCount) && currentCount >= 0
          ? currentCount
          : 0;

      // Record the student's vote.
      transaction.create(voteRef, {
        userId: uid,
        createdAt: FieldValue.serverTimestamp(),
      });

      // Increment the question's vote count.
      transaction.update(questionRef, {
        voteCount: voteCount + 1,
      });

      return {
        voteCount: voteCount + 1,
      };
    });

    // Handle transaction validation errors.
    if (result.error) {
      const errors = {
        QUESTION_NOT_FOUND: [
          404,
          "Question not found.",
        ],
        NOT_A_PARTICIPANT: [
          403,
          "Join the lecture before upvoting.",
        ],
        ALREADY_VOTED: [
          409,
          "You have already upvoted this question.",
        ],
      };

      const [statusCode, message] = errors[result.error];

      return res.status(statusCode).json({
        success: false,
        message,
        ...(result.voteCount !== undefined && {
          voteCount: result.voteCount,
        }),
      });
    }

    return res.status(200).json({
      success: true,
      message: "Question upvoted successfully.",
      data: {
        questionId,
        voteCount: result.voteCount,
      },
    });
  } catch (error) {
    console.error("Question upvote error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to upvote question.",
    });
  }
});

// PATCH /api/questions/lectures/:lectureId/questions/:questionId/status
// The lecturer who owns the lecture can mark a question answered and/or pinned.
router.patch(
  "/lectures/:lectureId/questions/:questionId/status",
  verifyToken,
  allowRoles("lecturer"),
  async (req, res) => {
    try {
      const { lectureId, questionId } = req.params;
      const { answered, isPinned } = req.body || {};

      const providedFields = Object.keys(req.body || {});
      const allowedFields = ["answered", "isPinned"];

      if (
        providedFields.length === 0 ||
        providedFields.some((field) => !allowedFields.includes(field)) ||
        (answered === undefined && isPinned === undefined) ||
        (answered !== undefined && typeof answered !== "boolean") ||
        (isPinned !== undefined && typeof isPinned !== "boolean")
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Provide answered and/or isPinned as boolean values only.",
        });
      }

      const lectureRef = db.collection("lectures").doc(lectureId);
      const questionRef = lectureRef.collection("questions").doc(questionId);

      const result = await db.runTransaction(async (transaction) => {
        const [lectureSnapshot, questionSnapshot] = await Promise.all([
          transaction.get(lectureRef),
          transaction.get(questionRef),
        ]);

        if (!lectureSnapshot.exists || !questionSnapshot.exists) {
          return { error: "QUESTION_NOT_FOUND" };
        }

        if (lectureSnapshot.data().lecturerId !== req.user.uid) {
          return { error: "NOT_LECTURE_OWNER" };
        }

        const updates = {
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (answered !== undefined) updates.answered = answered;
        if (isPinned !== undefined) updates.isPinned = isPinned;

        transaction.update(questionRef, updates);

        return {
          answered:
            answered !== undefined
              ? answered
              : questionSnapshot.data().answered === true,
          isPinned:
            isPinned !== undefined
              ? isPinned
              : questionSnapshot.data().isPinned === true,
        };
      });

      if (result.error === "QUESTION_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Question not found in this lecture.",
        });
      }

      if (result.error === "NOT_LECTURE_OWNER") {
        return res.status(403).json({
          success: false,
          message: "Only the lecturer who owns this lecture can moderate its questions.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Question status updated successfully.",
        data: {
          lectureId,
          questionId,
          answered: result.answered,
          isPinned: result.isPinned,
        },
      });
    } catch (error) {
      console.error("Question moderation error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update question status.",
      });
    }
  }
);


module.exports = router;
