
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

// Configure local Firebase emulators
process.env.GCLOUD_PROJECT = "demo-lectra";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const firebaseApp = initializeApp(
  { projectId: "demo-lectra" },
  `lectra-integration-${process.pid}`
);

const db = getFirestore(firebaseApp);

const API = "http://127.0.0.1:5000";
const AUTH =
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";

let lecturer;
let student;
let outsider;
let lecture;
let questionId;

async function createAuthUser() {
  const email = `test-${randomUUID()}@example.com`;

  const response = await fetch(
    `${AUTH}/accounts:signUp?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "TestPass123!",
        returnSecureToken: true,
      }),
    }
  );

  const data = await response.json();

  assert.equal(
    response.status,
    200,
    JSON.stringify(data)
  );

  return {
    uid: data.localId,
    email,
    token: data.idToken,
  };
}

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(`${API}${path}`, {
    method: options.method || "GET",
    headers,
    ...(options.body && {
      body: JSON.stringify(options.body),
    }),
  });

  return {
    status: response.status,
    data: await response.json(),
  };
}

async function createProfile(user, name, role) {
  return api("/api/users/profile", {
    method: "POST",
    token: user.token,
    body: { name, role },
  });
}

// Setup
before(async () => {
  lecturer = await createAuthUser();
  student = await createAuthUser();
  outsider = await createAuthUser();
});

// 1. Health check
test("API health check", async () => {
  const result = await api("/api/health");

  assert.equal(result.status, 200);
  assert.equal(result.data.status, "healthy");
});

// 2. Authentication protection
test("Protected route rejects unauthenticated users", async () => {
  const result = await api("/api/protected");

  assert.equal(result.status, 401);
});

// 3. User profile creation
test("Create student, lecturer and outsider profiles", async () => {
  const lecturerResult = await createProfile(
    lecturer,
    "Test Lecturer",
    "lecturer"
  );

  const studentResult = await createProfile(
    student,
    "Test Student",
    "student"
  );

  const outsiderResult = await createProfile(
    outsider,
    "Outside Student",
    "student"
  );

  assert.equal(lecturerResult.status, 201);
  assert.equal(studentResult.status, 201);
  assert.equal(outsiderResult.status, 201);
});

// 4. Role authorization
test("Student and lecturer permissions are enforced", async () => {
  const studentAccess = await api("/api/student", {
    token: student.token,
  });

  const studentLecturerAccess = await api("/api/lecturer", {
    token: student.token,
  });

  const lecturerAccess = await api("/api/lecturer", {
    token: lecturer.token,
  });

  const lecturerStudentAccess = await api("/api/student", {
    token: lecturer.token,
  });

  assert.equal(studentAccess.status, 200);
  assert.equal(studentLecturerAccess.status, 403);
  assert.equal(lecturerAccess.status, 200);
  assert.equal(lecturerStudentAccess.status, 403);
});

// 5. Lecture validation
test("Lecture creation rejects missing required fields", async () => {
  const result = await api("/api/lectures", {
    method: "POST",
    token: lecturer.token,
    body: {},
  });

  assert.equal(result.status, 400);
});

// 6. Lecture creation
test("Lecturer can create a lecture", async () => {
  const result = await api("/api/lectures", {
    method: "POST",
    token: lecturer.token,
    body: {
      subject: "Software Engineering",
      topic: "Integration Testing",
      scheduledAt: new Date(
        Date.now() + 86400000
      ).toISOString(),
    },
  });

  assert.equal(result.status, 201);
  assert.ok(result.data.data.lectureId);
  assert.equal(
    result.data.data.subject,
    "Software Engineering"
  );

  assert.match(result.data.data.sessionCode, /^[A-HJ-NP-Z2-9]{6}$/);

  lecture = result.data.data;
});

// 7. Student joining a lecture
test("Student can join a lecture using its session code", async () => {
  const result = await api("/api/lectures/join", {
    method: "POST",
    token: student.token,
    body: {
      sessionCode: ` ${lecture.sessionCode.toLowerCase()} `,
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.data.data.lectureId, lecture.lectureId);
  assert.equal(result.data.data.alreadyJoined, false);
});

// 8. Duplicate joining
test("Student cannot create duplicate participation records", async () => {
  const result = await api("/api/lectures/join", {
    method: "POST",
    token: student.token,
    body: { sessionCode: lecture.sessionCode },
  });

  assert.equal(result.status, 200);
  assert.equal(result.data.data.alreadyJoined, true);
});

// 9. Invalid session code
test("Invalid session code is rejected", async () => {
  const result = await api("/api/lectures/join", {
    method: "POST",
    token: student.token,
    body: { sessionCode: "ZZZZZZ" },
  });

  assert.equal(result.status, 404);
});

// 10. Question upvoting
test("Student can upvote a question", async () => {
  questionId = `integration-${randomUUID()}`;

  // Seed a test question using Firebase Admin SDK.
  await db.collection("questions").doc(questionId).set({
    lectureId: lecture.lectureId,
    text: "Integration testing question",
    voteCount: 0,
    createdAt: new Date(),
  });

  const result = await api(
    `/api/questions/${questionId}/upvote`,
    {
      method: "POST",
      token: student.token,
    }
  );

  assert.equal(result.status, 200);
  assert.equal(result.data.data.voteCount, 1);
});

// 11. Duplicate upvote
test("Student cannot upvote the same question twice", async () => {
  const result = await api(
    `/api/questions/${questionId}/upvote`,
    {
      method: "POST",
      token: student.token,
    }
  );

  assert.equal(result.status, 409);
  assert.equal(result.data.voteCount, 1);
});

// 12. Non-participant upvote
test("Non-participant cannot upvote a question", async () => {
  const result = await api(
    `/api/questions/${questionId}/upvote`,
    {
      method: "POST",
      token: outsider.token,
    }
  );

  assert.equal(result.status, 403);
});

// Cleanup
after(async () => {
  await db.terminate();
  await firebaseApp.delete();
});
