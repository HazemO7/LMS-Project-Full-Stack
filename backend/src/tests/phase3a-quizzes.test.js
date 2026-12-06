const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");
const Course = require("../models/Course");
const Module = require("../models/Module");
const User = require("../models/User");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Enrollment = require("../models/Enrollment");
const GovernanceLock = require("../models/GovernanceLock");
const quizService = require("../services/quizService");
const {
    validateQuizQuestions,
    stripQuestionsForStudent,
    gradeAttemptAnswers,
} = require("../services/quizGradingService");
const {
    createUserWithToken,
    registerQuizTestLifecycle,
    buildSampleQuestions,
    setupQuizCourseFixture,
    createQuizViaApi,
    startAttemptViaApi,
    submitAttemptViaApi,
    buildCorrectAnswersForQuiz,
    buildWrongAnswersForQuiz,
} = require("./helpers/phase3QuizTestHelpers");

registerQuizTestLifecycle();

describe("PR #3a: Backend Quizzes, Auto-Grading, Lazy Expiry & Lock TTL", () => {
    it("registers a 3600s MongoDB TTL index on GovernanceLock.expiresAt", async () => {
        const indexes = await GovernanceLock.collection.indexes();
        const ttlIndex = indexes.find((idx) => idx.key && idx.key.expiresAt === 1);
        expect(ttlIndex).toBeDefined();
        expect(ttlIndex.expireAfterSeconds).toBe(3600);
    });

    it("creates module & course-final quizzes, computes totalPoints, and validates question rules", async () => {
        const { instAuth, course, mod } = await setupQuizCourseFixture();
        const modQuiz = await createQuizViaApi(instAuth.token, course._id, { module: String(mod._id) });
        const finalQuiz = await createQuizViaApi(instAuth.token, course._id, { module: null, title: "Final" });
        expect(modQuiz.statusCode).toBe(201);
        expect(modQuiz.body.data.totalPoints).toBe(3);
        expect(finalQuiz.statusCode).toBe(201);
        expect(finalQuiz.body.data.module).toBeNull();

        const badTrueFalse = await createQuizViaApi(instAuth.token, course._id, {
            questions: [{ type: "true_false", prompt: "Bad", options: [{ text: "A" }, { text: "B" }, { text: "C", isCorrect: true }] }],
        });
        expect(badTrueFalse.statusCode).toBe(400);

        const badMulti = await createQuizViaApi(instAuth.token, course._id, {
            questions: [{ type: "multiple_choice", prompt: "None", options: [{ text: "A" }, { text: "B" }] }],
        });
        expect(badMulti.statusCode).toBe(400);
    });

    it("supports legacy modules with course: null via Course.modules fallback on create", async () => {
        const { instAuth, course } = await setupQuizCourseFixture();
        const legacyMod = await Module.create({ title: "Legacy", description: "d", content: "c", course: null });
        await Course.updateOne({ _id: course._id }, { $push: { modules: legacyMod._id } });

        const res = await createQuizViaApi(instAuth.token, course._id, { module: String(legacyMod._id) });
        expect(res.statusCode).toBe(201);
        expect(res.body.data.module).toBe(String(legacyMod._id));
    });

    it("enforces RBAC, course status guards, and admin 404 on GET /api/courses/:id/quizzes", async () => {
        const { adminAuth, instAuth, otherInstAuth, stuAuth, outsiderAuth, course } = await setupQuizCourseFixture();
        const missingId = new mongoose.Types.ObjectId();
        expect((await request(app).get(`/api/courses/${missingId}/quizzes`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(404);
        expect((await request(app).get(`/api/courses/${course._id}/quizzes`).set("Authorization", `Bearer ${outsiderAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}/quizzes`).set("Authorization", `Bearer ${otherInstAuth.token}`)).statusCode).toBe(403);

        await createQuizViaApi(instAuth.token, course._id, { isPublished: false, title: "Draft" });
        const pubRes = await createQuizViaApi(instAuth.token, course._id, { isPublished: true, title: "Published" });
        await Course.updateOne({ _id: course._id }, { $set: { status: "draft" } });

        expect((await request(app).get(`/api/courses/${course._id}/quizzes`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);
        expect((await request(app).get(`/api/courses/${course._id}/quizzes`).set("Authorization", `Bearer ${instAuth.token}`)).body.data).toHaveLength(2);
        expect((await request(app).get(`/api/quizzes/${pubRes.body.data._id}`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(200);
    });

    it("strips questions on student GET /api/quizzes/:id and hides unpublished quizzes", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const draft = await createQuizViaApi(instAuth.token, course._id, { isPublished: false });
        const pub = await createQuizViaApi(instAuth.token, course._id, { isPublished: true });

        expect((await request(app).get(`/api/quizzes/${draft.body.data._id}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);

        const stuDetail = await request(app).get(`/api/quizzes/${pub.body.data._id}`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(stuDetail.statusCode).toBe(200);
        expect(stuDetail.body.data.questions).toBeUndefined();
        expect(stuDetail.body.data.questionCount).toBe(3);

        const instDetail = await request(app).get(`/api/quizzes/${pub.body.data._id}`).set("Authorization", `Bearer ${instAuth.token}`);
        expect(instDetail.statusCode).toBe(200);
        expect(instDetail.body.data.questions).toHaveLength(3);
    });

    it("idempotently resumes active in_progress attempts with frozen questionOrder and stripped keys", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { shuffleQuestions: true, timeLimitMinutes: 10 })).body.data;

        const first = await startAttemptViaApi(stuAuth.token, quiz._id);
        expect(first.statusCode).toBe(201);
        expect(first.body.data.serverNow).toBeDefined();
        expect(first.body.data.attempt.expiresAt).toBeTruthy();
        expect(first.body.data.questions[0].explanation).toBeUndefined();
        expect(first.body.data.questions[0].options[0].isCorrect).toBeUndefined();

        const second = await startAttemptViaApi(stuAuth.token, quiz._id);
        expect(second.statusCode).toBe(200);
        expect(second.body.data.attempt._id).toBe(first.body.data.attempt._id);
        expect(second.body.data.attempt.startedAt).toBe(first.body.data.attempt.startedAt);
        expect(second.body.data.questions.map((q) => q._id)).toEqual(first.body.data.questions.map((q) => q._id));
    });

    it("validates submit payloads, normalizes Sets, applies unrounded pass, and rejects double submit", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { passingScore: 67 })).body.data;
        const attemptId = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;

        expect((await submitAttemptViaApi(stuAuth.token, attemptId, [{ questionId: "bad-id", selectedOptionIds: [] }])).statusCode).toBe(400);
        const q0 = quiz.questions[0];
        const dup = await submitAttemptViaApi(stuAuth.token, attemptId, [
            { questionId: q0._id, selectedOptionIds: [] },
            { questionId: q0._id, selectedOptionIds: [] },
        ]);
        expect(dup.statusCode).toBe(400);

        const q1 = quiz.questions[1];
        const dupOptions = q1.options.filter((o) => o.isCorrect).map((o) => o._id);
        const submitted = await submitAttemptViaApi(stuAuth.token, attemptId, [
            { questionId: q0._id, selectedOptionIds: [q0.options[1]._id] },
            { questionId: q1._id, selectedOptionIds: [dupOptions[1], dupOptions[0], dupOptions[0]] },
        ]);
        expect(submitted.statusCode).toBe(200);
        expect(submitted.body.data.attempt.earnedPoints).toBe(2);
        expect(submitted.body.data.attempt.percentage).toBe(67);
        expect(submitted.body.data.attempt.passed).toBe(false);
        expect((await submitAttemptViaApi(stuAuth.token, attemptId, [])).statusCode).toBe(409);
    });

    it("honors the 30s grace window on submit and lazily expires overdue attempts past grace", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { timeLimitMinutes: 5 })).body.data;

        const a1 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        await QuizAttempt.updateOne({ _id: a1 }, { $set: { expiresAt: new Date(Date.now() - 10_000) } });
        const graceRes = await submitAttemptViaApi(stuAuth.token, a1, buildCorrectAnswersForQuiz(quiz));
        expect(graceRes.statusCode).toBe(200);
        expect(graceRes.body.data.attempt.status).toBe("submitted");

        const a2 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        const pastGraceExpiry = new Date(Date.now() - 45_000);
        await QuizAttempt.updateOne({ _id: a2 }, { $set: { expiresAt: pastGraceExpiry } });

        const listRes = await request(app).get(`/api/courses/${course._id}/quizzes`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(listRes.statusCode).toBe(200);
        expect(listRes.body.data[0].attemptsUsed).toBe(2);
        expect(listRes.body.data[0].hasInProgressAttempt).toBe(false);

        const expiredDoc = await QuizAttempt.findById(a2);
        expect(expiredDoc.status).toBe("expired");
        expect(expiredDoc.earnedPoints).toBe(0);
        expect(expiredDoc.submittedAt.getTime()).toBe(pastGraceExpiry.getTime());
    });

    it("gates gradedItems on canRevealAnswers until pass (when unlimited) or attempt exhaustion", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { maxAttempts: 0, passingScore: 100 })).body.data;

        const a1 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        const failRes = await submitAttemptViaApi(stuAuth.token, a1, buildWrongAnswersForQuiz(quiz));
        expect(failRes.body.data.canRevealAnswers).toBe(false);
        expect(failRes.body.data.attempt.gradedItems).toBeUndefined();

        const a2 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        const passRes = await submitAttemptViaApi(stuAuth.token, a2, buildCorrectAnswersForQuiz(quiz));
        expect(passRes.body.data.canRevealAnswers).toBe(true);
        expect(passRes.body.data.attempt.gradedItems).toHaveLength(3);

        const unlockedA1 = await request(app).get(`/api/quizzes/attempts/${a1}`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(unlockedA1.body.data.canRevealAnswers).toBe(true);
        expect(unlockedA1.body.data.attempt.gradedItems[2].isCorrect).toBe(false);
    });

    it("unlocks gradedItems on maxAttempts exhaustion and blocks extra attempts", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { maxAttempts: 2, passingScore: 100 })).body.data;

        const a1 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        await submitAttemptViaApi(stuAuth.token, a1, buildWrongAnswersForQuiz(quiz));
        const a2 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        const finalRes = await submitAttemptViaApi(stuAuth.token, a2, buildWrongAnswersForQuiz(quiz));
        expect(finalRes.body.data.canRevealAnswers).toBe(true);
        expect(finalRes.body.data.attempt.gradedItems).toHaveLength(3);

        const blocked = await startAttemptViaApi(stuAuth.token, quiz._id);
        expect(blocked.statusCode).toBe(403);
    });

    it("enforces atomic structural 409 lock while allowing safe metadata updates and forbidding course change", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const otherCourse = await Course.create({ title: "Other", description: "d", instructor: instAuth.user._id });
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { timeLimitMinutes: 10 })).body.data;
        const attempt = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt;

        const editQ = await request(app).put(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ questions: buildSampleQuestions() });
        expect(editQ.statusCode).toBe(409);

        const editPass = await request(app).put(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ passingScore: 50 });
        expect(editPass.statusCode).toBe(409);

        const badCourse = await request(app).put(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ course: String(otherCourse._id) });
        expect(badCourse.statusCode).toBe(400);

        const metaRes = await request(app).put(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ title: "Updated Title", timeLimitMinutes: 30 });
        expect(metaRes.statusCode).toBe(200);
        expect(metaRes.body.data.title).toBe("Updated Title");

        const reloadedAttempt = await QuizAttempt.findById(attempt._id);
        expect(reloadedAttempt.expiresAt.toISOString()).toBe(attempt.expiresAt);
    });

    it("blocks pre-mutation module detach/cross-course move with 409 and cascades quiz/module/course/user deletes", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { module: String(mod._id) })).body.data;
        await startAttemptViaApi(stuAuth.token, quiz._id);

        const detachRes = await request(app).put(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ modules: [] });
        expect(detachRes.statusCode).toBe(409);
        expect((await Course.findById(course._id)).modules).toHaveLength(1);

        const otherCourse = await Course.create({ title: "Target", description: "d", instructor: adminAuth.user._id });
        const moveRes = await request(app).put(`/api/courses/${otherCourse._id}`).set("Authorization", `Bearer ${adminAuth.token}`).send({ modules: [String(mod._id)] });
        expect(moveRes.statusCode).toBe(409);
        expect((await Course.findById(otherCourse._id)).modules).toHaveLength(0);

        await Enrollment.findOneAndDelete({ user: stuAuth.user._id, course: course._id });
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(1);

        const delUser = await request(app).delete(`/api/admin/users/${stuAuth.user._id}`).set("Authorization", `Bearer ${adminAuth.token}`);
        expect(delUser.statusCode).toBe(200);
        expect(await QuizAttempt.countDocuments({ student: stuAuth.user._id })).toBe(0);

        const stu2 = await createUserWithToken({ role: "student" });
        await Enrollment.create({ user: stu2.user._id, course: course._id });
        const stu2Start = await startAttemptViaApi(stu2.token, quiz._id);
        expect(stu2Start.statusCode).toBe(201);
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(1);

        expect((await request(app).delete(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect(await Quiz.countDocuments({ _id: quiz._id })).toBe(0);
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(0);
    });

    it("preserves attempts on manualUnenrollUser while blocking access, and cascades on course delete", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { module: String(mod._id) })).body.data;
        const attemptId = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;

        const unenroll = await request(app)
            .delete(`/api/admin/courses/${course._id}/enrollments/${stuAuth.user._id}`)
            .set("Authorization", `Bearer ${adminAuth.token}`);
        expect(unenroll.statusCode).toBe(200);
        expect(await QuizAttempt.exists({ _id: attemptId })).toBeTruthy();
        expect((await request(app).get(`/api/quizzes/attempts/${attemptId}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);

        const delCourse = await request(app).delete(`/api/courses/${course._id}`).set("Authorization", `Bearer ${instAuth.token}`);
        expect(delCourse.statusCode).toBe(200);
        expect(await Quiz.countDocuments({ course: course._id })).toBe(0);
        expect(await QuizAttempt.countDocuments({ course: course._id })).toBe(0);
    });

    it("lazily expires overdue attempt on GET /attempts/:id, blocks cross-course module on PUT, and cascades quiz delete", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupQuizCourseFixture();
        const otherCourse = await Course.create({ title: "Other", description: "d", instructor: adminAuth.user._id });
        const foreignMod = await Module.create({ title: "FM", description: "d", content: "c", course: otherCourse._id });
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { module: String(mod._id), timeLimitMinutes: 5 })).body.data;

        const attemptId = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        const pastGrace = new Date(Date.now() - 45_000);
        await QuizAttempt.updateOne({ _id: attemptId }, { $set: { expiresAt: pastGrace } });

        const getAtt = await request(app).get(`/api/quizzes/attempts/${attemptId}`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(getAtt.statusCode).toBe(200);
        expect(getAtt.body.data.attempt.status).toBe("expired");
        expect(getAtt.body.data.attempt.submittedAt).toBe(pastGrace.toISOString());

        const badModPut = await request(app).put(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`).send({ module: String(foreignMod._id) });
        expect(badModPut.statusCode).toBe(400);

        const sharedCourse = await Course.create({ title: "Shared", description: "d", instructor: adminAuth.user._id, modules: [mod._id] });
        expect((await request(app).delete(`/api/modules/${mod._id}`).set("Authorization", `Bearer ${adminAuth.token}`)).statusCode).toBe(409);
        expect(await Quiz.exists({ _id: quiz._id })).toBeTruthy();
        expect(await QuizAttempt.exists({ _id: attemptId })).toBeTruthy();

        await Course.updateOne({ _id: sharedCourse._id }, { $set: { modules: [] } });
        expect((await request(app).delete(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${instAuth.token}`)).statusCode).toBe(200);
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(0);
    });

    it("strips client-supplied question/option _ids, rejects conflicting Module.course, and caps submit arrays", async () => {
        const { adminAuth, instAuth, stuAuth, course, mod } = await setupQuizCourseFixture();
        const dupId = String(new mongoose.Types.ObjectId());
        const injectedQuestions = [
            { _id: dupId, type: "single_choice", prompt: "Q1", options: [{ _id: dupId, text: "Wrong", isCorrect: false }, { _id: dupId, text: "Right", isCorrect: true }] },
            { _id: dupId, type: "true_false", prompt: "Q2", options: [{ _id: dupId, text: "F", isCorrect: false }, { _id: dupId, text: "T", isCorrect: true }] },
        ];
        const created = await createQuizViaApi(instAuth.token, course._id, { questions: injectedQuestions });
        expect(created.statusCode).toBe(201);
        const [q0, q1] = created.body.data.questions;
        expect(q0._id).not.toBe(q1._id);
        expect(q0.options[0]._id).not.toBe(q0.options[1]._id);

        const courseB = await Course.create({ title: "Course B", description: "d", instructor: adminAuth.user._id, modules: [mod._id] });
        expect((await createQuizViaApi(adminAuth.token, courseB._id, { module: String(mod._id) })).statusCode).toBe(400);

        const attId = (await startAttemptViaApi(stuAuth.token, created.body.data._id)).body.data.attempt._id;
        const wrong = await submitAttemptViaApi(stuAuth.token, attId, [{ questionId: q0._id, selectedOptionIds: [q0.options[0]._id] }]);
        expect(wrong.statusCode).toBe(200);
        expect(wrong.body.data.attempt.earnedPoints).toBe(0);

        const a2 = (await startAttemptViaApi(stuAuth.token, created.body.data._id)).body.data.attempt._id;
        const tooManyOpts = Array.from({ length: 21 }, () => String(new mongoose.Types.ObjectId()));
        expect((await submitAttemptViaApi(stuAuth.token, a2, [{ questionId: q0._id, selectedOptionIds: tooManyOpts }])).statusCode).toBe(400);
    });

    it("covers quizGradingService edge validations, default order stripping, and duplicate questionId", async () => {
        const { instAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id)).body.data;

        expect(() => validateQuizQuestions(null)).toThrow("between 1 and 100");
        expect(() => validateQuizQuestions([])).toThrow("between 1 and 100");
        expect(() => validateQuizQuestions([{ type: "essay", prompt: "P", options: [] }])).toThrow("unsupported");
        expect(() => validateQuizQuestions([{ type: "single_choice", prompt: "P", points: 1.5, options: [{ text: "A", isCorrect: true }, { text: "B" }] }])).toThrow("integer");
        expect(() => validateQuizQuestions([{ type: "single_choice", prompt: "P", points: 0, options: [{ text: "A", isCorrect: true }, { text: "B" }] }])).toThrow("integer");

        const stripped = stripQuestionsForStudent(quiz.questions);
        expect(stripped.map((q) => String(q._id))).toEqual(quiz.questions.map((q) => String(q._id)));

        const qId = String(quiz.questions[0]._id);
        expect(() => gradeAttemptAnswers(quiz, [{ questionId: qId, selectedOptionIds: [] }, { questionId: qId, selectedOptionIds: [] }], 70)).toThrow("Duplicate questionId");
    });

    it("covers invalid IDs, ownership/module/status errors, active attempt GET, and past-grace submit", async () => {
        const { instAuth, otherInstAuth, stuAuth, outsiderAuth, course } = await setupQuizCourseFixture();
        expect((await request(app).get("/api/quizzes/bad-id").set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(400);
        expect((await createQuizViaApi(otherInstAuth.token, course._id)).statusCode).toBe(403);
        expect((await createQuizViaApi(instAuth.token, course._id, { module: String(new mongoose.Types.ObjectId()) })).statusCode).toBe(400);

        const quiz = (await createQuizViaApi(instAuth.token, course._id, { timeLimitMinutes: 5 })).body.data;
        expect((await request(app).get(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${otherInstAuth.token}`)).statusCode).toBe(403);

        const attId = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;
        expect((await request(app).get(`/api/quizzes/attempts/${attId}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(200);
        expect((await request(app).get(`/api/quizzes/attempts/${attId}`).set("Authorization", `Bearer ${outsiderAuth.token}`)).statusCode).toBe(403);
        expect((await submitAttemptViaApi(outsiderAuth.token, attId, [])).statusCode).toBe(403);

        await QuizAttempt.updateOne({ _id: attId }, { $set: { expiresAt: new Date(Date.now() - 45_000) } });
        const expSub = await submitAttemptViaApi(stuAuth.token, attId, buildCorrectAnswersForQuiz(quiz));
        expect(expSub.body.data.attempt.status).toBe("expired");
        expect((await request(app).get(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${stuAuth.token}`)).body.data.attempts).toHaveLength(1);

        await Course.updateOne({ _id: course._id }, { $set: { status: "draft" } });
        expect((await request(app).get(`/api/quizzes/${quiz._id}`).set("Authorization", `Bearer ${stuAuth.token}`)).statusCode).toBe(403);
    });

    it("enforces suspended and role actor guards across quizService entrypoints", async () => {
        const { instAuth, otherInstAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id)).body.data;

        await expect(quizService.listCourseQuizzes(course._id, otherInstAuth.user)).rejects.toMatchObject({ statusCode: 403 });
        await expect(quizService.getQuizDetail(quiz._id, otherInstAuth.user)).rejects.toMatchObject({ statusCode: 403 });
        await expect(quizService.startQuizAttempt(quiz._id, instAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });

        await User.updateOne({ _id: instAuth.user._id }, { $set: { isActive: false } });
        await expect(quizService.createQuiz({ course: String(course._id), title: "X", questions: buildSampleQuestions() }, instAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });
        await expect(quizService.listCourseQuizzes(course._id, instAuth.user)).rejects.toMatchObject({ statusCode: 403 });
    });

    it("recovers standalone hasAttempts and cleans up orphan attempts under concurrent races", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { maxAttempts: 2 })).body.data;

        jest.spyOn(QuizAttempt, "create").mockRejectedValueOnce(new Error("insert boom"));
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toThrow("insert boom");
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(false);

        jest.spyOn(Enrollment, "exists").mockResolvedValueOnce(true).mockResolvedValueOnce(null);
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(0);
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(false);

        const att = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt;
        await submitAttemptViaApi(stuAuth.token, att._id, buildWrongAnswersForQuiz(quiz));
        jest.spyOn(Quiz, "findOneAndUpdate").mockResolvedValueOnce({ ...quiz, _id: new mongoose.Types.ObjectId(quiz._id), maxAttempts: 1 });
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });

        const att2 = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt;
        jest.spyOn(QuizAttempt, "findOneAndUpdate").mockResolvedValueOnce(null);
        await expect(quizService.submitQuizAttempt(att2._id, [], stuAuth.user._id)).rejects.toMatchObject({ statusCode: 409 });
    });

    it("handles concurrent quiz unpublish and deletion during updateQuiz and startQuizAttempt", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id)).body.data;

        jest.spyOn(Quiz, "findOneAndUpdate").mockResolvedValueOnce(null);
        await expect(quizService.updateQuiz(quiz._id, { title: "Gone" }, instAuth.user._id)).rejects.toMatchObject({ statusCode: 404 });

        jest.spyOn(Quiz, "findOneAndUpdate").mockResolvedValueOnce(null);
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });

        jest.spyOn(Quiz, "findOneAndUpdate").mockResolvedValueOnce(null);
        jest.spyOn(Quiz, "exists").mockResolvedValueOnce(null);
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 404 });

        jest.spyOn(Quiz, "exists").mockResolvedValueOnce(null);
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 404 });
        expect(await QuizAttempt.countDocuments({ quiz: quiz._id })).toBe(0);
    });

    it("rejects missing submit body with 400 and compares passingScore via exact scaled integer totals", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const hundredQuestions = [
            { type: "single_choice", prompt: "29pt", points: 29, options: [{ text: "A", isCorrect: false }, { text: "B", isCorrect: true }] },
            { type: "single_choice", prompt: "71pt", points: 71, options: [{ text: "A", isCorrect: false }, { text: "B", isCorrect: true }] },
        ];
        const quiz = (await createQuizViaApi(instAuth.token, course._id, { questions: hundredQuestions, passingScore: 29 })).body.data;
        const attId = (await startAttemptViaApi(stuAuth.token, quiz._id)).body.data.attempt._id;

        const emptyBodyRes = await request(app).post(`/api/quizzes/attempts/${attId}/submit`).set("Authorization", `Bearer ${stuAuth.token}`);
        expect(emptyBodyRes.statusCode).toBe(400);

        const graded29 = gradeAttemptAnswers(quiz, [{ questionId: quiz.questions[0]._id, selectedOptionIds: [quiz.questions[0].options[1]._id] }], 29);
        expect(graded29.passed).toBe(true);
        expect(graded29.percentage).toBe(29);
        expect(gradeAttemptAnswers({ questions: [], totalPoints: 0 }, [], 0).passed).toBe(false);

        const okEmpty = await submitAttemptViaApi(stuAuth.token, attId, undefined);
        expect(okEmpty.statusCode).toBe(200);
        expect(okEmpty.body.data.attempt.passed).toBe(false);
    });

    it("guards hasAttempts with CAS versioning on lookup failure, enrollment fence failure, and concurrent claim", async () => {
        const { instAuth, stuAuth, course } = await setupQuizCourseFixture();
        const quiz = (await createQuizViaApi(instAuth.token, course._id)).body.data;

        const origFindOne = QuizAttempt.findOne.bind(QuizAttempt);
        jest.spyOn(QuizAttempt, "findOne")
            .mockImplementationOnce((...args) => origFindOne(...args))
            .mockImplementationOnce(() => ({ sort: () => ({ select: () => Promise.reject(new Error("lookup boom")) }) }));
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toThrow("lookup boom");
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(false);

        jest.spyOn(Enrollment, "updateOne").mockResolvedValueOnce({ matchedCount: 0 });
        await expect(quizService.startQuizAttempt(quiz._id, stuAuth.user._id)).rejects.toMatchObject({ statusCode: 403 });
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(false);

        await Quiz.updateOne({ _id: quiz._id }, { $set: { hasAttempts: true }, $inc: { __v: 1 } });
        await quizService.releaseUnusedAttemptLock(quiz._id, true, 0);
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(true);
        await quizService.releaseUnusedAttemptLock(quiz._id, true, 1);
        expect((await Quiz.findById(quiz._id)).hasAttempts).toBe(false);
    });
});
