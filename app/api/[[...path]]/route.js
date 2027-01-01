import { NextResponse } from 'next/server';
import { GridFSBucket, ObjectId } from 'mongodb';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '@/lib/mongodb';
import { signToken, hashPassword, verifyPassword, getUserFromRequest } from '@/lib/auth';
import { renderCertificate } from '@/lib/certificate/render';
import GUIDE from '@/lib/guide/guide.json';
import { formFor, checkAnswers, cleanAnswers } from '@/lib/guide/forms';
import { geminiCheck, geminiPing, aiEnabled, feedbackText } from '@/lib/ai/grade';
import { notify, getVapid, studentsOfBatches, studentsOfCourse, allUsers, staffOfBatch, groupAudience, feeReminders, assignmentReminders } from '@/lib/notifications';
import { resolvePermissions, ALL_PERMISSIONS, CONFIGURABLE_ROLES, DEFAULT_ROLE_PERMISSIONS, PERMISSION_GROUPS } from '@/lib/permissions';

const ok = (data, status = 200) => NextResponse.json(data, { status });
const err = (message, status = 400) => NextResponse.json({ error: message }, { status });

const XP_ACTIONS = { post: 10, comment: 5, like_received: 2, question: 15, answer: 20, assignment_submit: 15, lesson_complete: 10 };
const DEFAULT_COURSES = [
  { name: 'Digital Marketing With AI', fee: 45000, duration: '6 Months', description: 'Master Digital Marketing supercharged with AI tools' },
  { name: 'Graphics Design With AI', fee: 40000, duration: '5 Months', description: 'Learn design fundamentals and AI-powered creation' },
];

async function requireAuth(request) {
  const u = getUserFromRequest(request);
  if (!u) return null;
  return u;
}

async function currentUser(request) {
  const t = await requireAuth(request);
  if (!t) return null;
  const db = await getDb();
  const u = await db.collection('users').findOne({ id: t.id });
  if (!u) return null;
  // Token is revoked when the password changes / admin resets it / "log out everywhere"
  if ((u.tokenVersion || 0) !== (t.tv || 0)) return null;
  if (u.disabled) return null;
  return u;
}
const tokenFor = (u) => signToken({ id: u.id, email: u.email, role: u.role, tv: u.tokenVersion || 0 });

// ---------------- LOGIN PROTECTION (brute force) ----------------
const DUMMY_HASH = '$2b$10$MTDz3P5DyYPXAoPMqrlHWur1tickjyI4nLBjj0xsWJTBFkCLnQBAK'; // equalises timing for unknown emails
const LOCK_MINUTES = 15, MAX_FAILS_EMAIL = 5;
const clientIp = (request) => String(request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim();
async function loginBlocked(db, keys) {
  const since = new Date(Date.now() - LOCK_MINUTES * 60000).toISOString();
  for (const [key, max] of keys) {
    const n = await db.collection('loginAttempts').countDocuments({ key, at: { $gte: since } });
    if (n >= max) return true;
  }
  return false;
}
async function recordFail(db, keys) {
  const at = new Date().toISOString();
  await db.collection('loginAttempts').insertMany(keys.map(([key]) => ({ key, at })));
  // keep the collection small
  await db.collection('loginAttempts').deleteMany({ at: { $lt: new Date(Date.now() - 24 * 3600000).toISOString() } });
}


// ---------------- CERTIFICATES ----------------
// A student is eligible when the offline course is marked completed AND every fee is fully paid.
const defaultCertName = (u) => String(u?.certificateName || u?.name || `${u?.firstName || ''} ${u?.lastName || ''}`).trim().toUpperCase();
const defaultPronoun = (u) => (u?.pronoun === 'she' || u?.pronoun === 'he') ? u.pronoun : (String(u?.gender || '').toLowerCase() === 'female' ? 'she' : 'he');
async function certStatus(db, student) {
  const fees = await db.collection('fees').find({ studentId: student.id }).toArray();
  const totalFee = fees.reduce((a, f) => a + (Number(f.totalAmount) || 0), 0);
  const paid = fees.reduce((a, f) => a + (Number(f.paidAmount) || 0), 0);
  const pending = fees.reduce((a, f) => a + (Number(f.pendingAmount) || 0), 0);
  const feesPaid = fees.length > 0 && pending <= 0;
  const courseCompleted = !!student.courseCompleted;
  const cert = await db.collection('certificates').findOne({ studentId: student.id }, { projection: { _id: 0 } });
  return {
    studentId: student.id, name: student.name, email: student.email, phone: student.phone, gender: student.gender || '',
    certificateName: defaultCertName(student), pronoun: defaultPronoun(student),
    course: student.course || '', batchId: student.batchId || null, batchName: student.batchName || '',
    courseCompleted, completedAt: student.completedAt || null,
    totalFee, paid, pending, feesPaid, eligible: courseCompleted && feesPaid,
    certificate: cert || null,
  };
}
const certFileName = (name) => `Zero_To_Skill_Certificate_${String(name || 'Student').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_A4.pdf`;

const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
const short = (t, n = 90) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// Never let a notification problem break the real action
const safeNotify = async (fn) => { try { await fn(); } catch (e) { console.error('notify error', e); } };

// ---------------- PERMISSIONS ----------------
const forbidden = () => err('Forbidden — you do not have permission for this', 403);

// ---------------- FILE UPLOADS (stored in MongoDB GridFS, so they survive redeploys) ----------------
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
const BLOCKED_EXT = /\.(exe|bat|cmd|com|msi|scr|ps1|vbs|sh|jar|apk|dll)$/i;
const bucket = (db) => new GridFSBucket(db, { bucketName: 'uploads' });
// Keeps only {id,name,size,type} for files the given user uploaded (or any file for staff), so nobody can attach someone else's file.
async function cleanAttachments(db, ctx, list) {
  if (!Array.isArray(list) || !list.length) return [];
  const ids = list.map(a => String(a?.id || '')).filter(id => ObjectId.isValid(id)).slice(0, 20);
  if (!ids.length) return [];
  const docs = await db.collection('uploads.files').find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray();
  return docs
    .filter(d => ctx.me.role !== 'student' || d.metadata?.uploadedBy === ctx.me.id)
    .map(d => ({ id: String(d._id), name: d.metadata?.originalName || d.filename, size: d.length, type: d.metadata?.contentType || 'application/octet-stream' }));
}
const cleanLinks = (links) => (Array.isArray(links) ? links : [])
  .map(l => typeof l === 'string' ? { url: l, label: '' } : { url: String(l?.url || ''), label: String(l?.label || '') })
  .map(l => ({ url: l.url.trim(), label: l.label.trim().slice(0, 120) }))
  .filter(l => /^https?:\/\//i.test(l.url)).slice(0, 20);

// ---------------- COMMUNITY GROUPS ----------------
function groupVisible(ctx, g) {
  if (!g) return false;
  const me = ctx.me;
  if (ctx.isSuper || g.createdBy === me.id || g.everyone) return true;
  if ((g.memberIds || []).includes(me.id)) return true;
  const gb = g.batchIds || [];
  if (me.role === 'student') return !!me.batchId && gb.includes(me.batchId);
  if (ctx.limitBatches) return gb.some(b => ctx.limitBatches.includes(b));
  return ctx.can('community.groups'); // managers (counselor / academic manager) see every group
}
const canManageGroup = (ctx, g) => ctx.isSuper || (g && g.createdBy === ctx.me.id);
async function postVisible(db, ctx, post) {
  if (!post) return false;
  if (post.groupId) return groupVisible(ctx, await db.collection('groups').findOne({ id: post.groupId }));
  return !post.batchId || ctx.inScope(post.batchId);
}

async function canAccessFile(db, ctx, fileDoc) {
  const meta = fileDoc.metadata || {};
  if (ctx.isSuper || meta.uploadedBy === ctx.me.id) return true;
  const fid = String(fileDoc._id);
  const asg = await db.collection('assignments').findOne({ 'attachments.id': fid });
  if (asg) {
    if (ctx.me.role === 'student') return !!ctx.me.batchId && asg.batchId === ctx.me.batchId;
    return ctx.can('assignments.view') && ctx.inScope(asg.batchId);
  }
  const sub = await db.collection('submissions').findOne({ 'files.id': fid });
  if (sub) {
    if (sub.studentId === ctx.me.id) return true;
    if (!ctx.can('assignments.manage')) return false;
    const a = await db.collection('assignments').findOne({ id: sub.assignmentId });
    return !!a && ctx.inScope(a.batchId);
  }
  const post = await db.collection('posts').findOne({ 'attachments.id': fid });
  if (post) return ctx.can('community.view') && postVisible(db, ctx, post);
  return ctx.me.role !== 'student';
}

// Batch-wise finance: how much each batch has paid, its total fee and what is still pending
async function batchFinance(db) {
  const [fees, batches, students] = await Promise.all([
    db.collection('fees').find({}).toArray(),
    db.collection('batches').find({}).toArray(),
    db.collection('users').find({ role: 'student' }, { projection: { id: 1, batchId: 1 } }).toArray(),
  ]);
  const map = {};
  const row = (id, name, course, faculty) => (map[id] ||= { batchId: id === '__unassigned__' ? null : id, name, course: course || '', facultyName: faculty || '', students: 0, feeStudents: 0, total: 0, paid: 0, pending: 0, fullyPaid: 0, partial: 0, notPaid: 0, overdue: 0 });
  for (const b of batches) row(b.id, b.name, b.course, b.facultyName);
  for (const st of students) { const r = st.batchId && map[st.batchId] ? map[st.batchId] : row('__unassigned__', 'No batch'); r.students += 1; }
  const today = todayIST();
  for (const f of fees) {
    const r = f.batchId && map[f.batchId] ? map[f.batchId] : row('__unassigned__', 'No batch');
    r.feeStudents += 1;
    r.total += Number(f.totalAmount) || 0;
    r.paid += Number(f.paidAmount) || 0;
    r.pending += Number(f.pendingAmount) || 0;
    if (f.status === 'paid') r.fullyPaid += 1; else if (f.status === 'partial') r.partial += 1; else r.notPaid += 1;
    for (const i of f.installments || []) if (!i.paid && i.dueDate && i.dueDate < today) r.overdue += Number(i.amount) || 0;
  }
  const rows = Object.values(map).filter(r => r.students > 0 || r.total > 0 || r.batchId);
  rows.sort((a, b) => b.total - a.total);
  const totals = rows.reduce((a, r) => ({ students: a.students + r.students, total: a.total + r.total, paid: a.paid + r.paid, pending: a.pending + r.pending, overdue: a.overdue + r.overdue }), { students: 0, total: 0, paid: 0, pending: 0, overdue: 0 });
  return { rows, totals };
}

async function getRoleConfig(db) {
  const doc = await db.collection('settings').findOne({ key: 'role_permissions' });
  return doc?.value || {};
}

// Builds the access context for the logged-in user: permissions + which batches they may see.
async function getCtx(db, request) {
  const me = await currentUser(request);
  if (!me) return null;
  const perms = resolvePermissions(me, await getRoleConfig(db));
  const isSuper = me.role === 'super_admin';
  const can = (k) => isSuper || !!perms[k];
  // limitBatches: null = all batches; array = only these batch ids
  let limitBatches = null;
  if (me.role === 'student') limitBatches = me.batchId ? [me.batchId] : [];
  else if (!isSuper && perms['scope.own_batches']) {
    const mine = await db.collection('batches').find({ facultyId: me.id }, { projection: { id: 1 } }).toArray();
    limitBatches = mine.map(b => b.id);
  }
  const inScope = (batchId) => limitBatches === null || (!!batchId && limitBatches.includes(batchId));
  return { me, perms, can, isSuper, limitBatches, inScope };
}

function safeUser(u, ctx) {
  if (!u) return u;
  const { password, _id, ...rest } = u;
  if (!ctx.can('students.view_passwords') && !(ctx.isSuper)) delete rest.plainPassword;
  return rest;
}

// Today's date (YYYY-MM-DD) in India time, so schedules start from the real current date
function todayIST() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ---- Student Activity Guide: every assignment and weekly challenge, ready for faculty to assign with one button ----
function guideItems() {
  const out = [];
  for (const m of GUIDE.modules) {
    for (const a of m.assignments) out.push({ code: a.code, kind: a.bonus ? 'bonus' : 'assignment', module: m, item: a, points: a.points || 0, dueWeek: a.dueWeek, dueDay: a.dueDay });
    if (m.challenge) {
      const pts = Math.max(0, ...(String(m.challenge.reward).match(/(\d+)\s*pts/gi) || []).map(x => parseInt(x, 10)));
      out.push({ code: `${m.code}-CH`, kind: 'challenge', module: m, item: m.challenge, points: pts || 10, dueWeek: m.weeks[m.weeks.length - 1], dueDay: 6 });
    }
  }
  return out;
}
function guideAssignmentFields(g) {
  const { module: m, item: a, kind } = g;
  const brief = { kind, code: g.code, module: m.code, moduleTitle: m.title, week: m.week, gu: a.gu || '' };
  if (kind === 'challenge') {
    Object.assign(brief, { what: a.what, example: a.example, reward: a.reward });
    return { title: `${m.code} Weekly Challenge: ${a.title}`, description: a.what, instructions: [a.example && `Example: ${a.example}`, a.reward && `Reward: ${a.reward}`].filter(Boolean).join('\n'), maxScore: g.points, submissionType: 'both', brief };
  }
  Object.assign(brief, { key: a.key, make: a.make, steps: a.steps, example: a.example, checklist: a.checklist, submit: a.submit, bonus: !!a.bonus, due: a.due });
  return {
    title: `${a.code}: ${a.title}`, description: a.make,
    instructions: [...a.steps.map((x, i) => `${i + 1}. ${x}`), a.example && `\nExample: ${a.example}`].filter(Boolean).join('\n'),
    maxScore: g.points, submissionType: a.submitType === 'link' ? 'link' : 'both', brief,
  };
}

function newGuideAssignment(g, batch, dueDate, dueTime, by) {
  return {
    id: uuidv4(), ...guideAssignmentFields(g), guideCode: g.code, batchId: batch.id, batchName: batch.name || '', dueDate, dueTime: dueTime || '21:00',
    allowLate: true, latePolicy: { graceDays: 2, maxPercent: 80, redoPercent: 90 },
    attachments: [], links: [], createdBy: by.id, createdByName: by.name, createdAt: new Date().toISOString(),
  };
}
// Form answers from a student: known fields only; every screenshot must be the student's own upload
async function cleanFormPayload(db, ctx, code, raw) {
  const { answers, images } = cleanAnswers(code, raw);
  const files = [];
  for (const k of Object.keys(images)) { answers[k] = await cleanAttachments(db, ctx, images[k]); files.push(...answers[k]); }
  return { answers, files: files.filter((f, i) => files.findIndex(x => x.id === f.id) === i) };
}
// ---- AI check (Gemini free tier): suggested marks + 2 Stars and 1 Wish, faculty approve, or sent by itself after 24 hours ----
async function submissionImages(db, sub) {
  const out = [];
  for (const f of (sub.files || [])) {
    if (out.length >= 4) break;
    if (!/^image\/(png|jpe?g|webp|heic|heif)$/i.test(f.type || '') || (f.size || 0) > 3.5 * 1024 * 1024 || !ObjectId.isValid(f.id)) continue;
    try {
      const chunks = [];
      await new Promise((res, rej) => bucket(db).openDownloadStream(new ObjectId(f.id)).on('data', c => chunks.push(c)).on('error', rej).on('end', res));
      out.push({ type: f.type.toLowerCase().replace('jpg', 'jpeg'), data: Buffer.concat(chunks).toString('base64') });
    } catch {}
  }
  return out;
}
function aiSuggested(asg, sub, r) {
  const max = Number(asg.maxScore) || 100;
  const raw = Math.round((r.total20 / 20) * max * 10) / 10;
  const cap = guideCap(asg, sub);
  const limit = Math.round(max * cap.pct / 10) / 10;
  return { raw, grade: Math.min(raw, limit), capPercent: cap.pct, capReason: cap.pct < 100 ? cap.why : '' };
}
async function releaseAi(db, sub, asg, by) {
  const r = sub.ai?.result; if (!r) return false;
  const sug = aiSuggested(asg, sub, r); const now = new Date().toISOString();
  const res = await db.collection('submissions').updateOne({ id: sub.id, grade: null }, { $set: { grade: sug.grade, rawGrade: sug.raw, capPercent: sug.capPercent, capReason: sug.capReason, feedback: feedbackText(r), gradedAt: now, gradedBy: by, 'ai.released': true, 'ai.releasedAt': now } });
  if (!res.matchedCount) return false;
  await safeNotify(async () => notify(db, [sub.studentId], { type: 'grade', title: `Graded ${sug.grade}/${asg.maxScore}: ${short(asg.title, 60)}`, body: short(feedbackText(r), 140), page: 'assignments', refId: asg.id, key: `grade:${sub.id}:${sug.grade}:ai` }));
  return true;
}
async function runAiQueue(db, force = false) {
  if (!aiEnabled() || global.__aiRunning) return;
  if (!force && global.__aiAt && Date.now() - global.__aiAt < 60 * 1000) return;
  global.__aiRunning = true; global.__aiAt = Date.now();
  try {
    const subs = db.collection('submissions');
    // 1. Checked work that faculty did not touch for 24 hours goes to the student by itself (not when AI copy-paste is suspected)
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const due = await subs.find({ 'ai.status': 'done', 'ai.released': { $ne: true }, 'ai.result.aiCopySuspected': { $ne: true }, grade: null, gradedAt: null, submittedAt: { $lt: dayAgo } }).limit(20).toArray();
    for (const sub of due) { const asg = await db.collection('assignments').findOne({ id: sub.assignmentId }); if (asg && !asg.hidden) await releaseAi(db, sub, asg, 'AI check (sent automatically after 24 hours)'); }
    // 2. Check waiting work, oldest first, a few at a time to stay inside the free limits
    const nowIso = new Date().toISOString();
    const queue = await subs.find({ 'ai.status': { $in: ['queued', 'waiting'] }, $or: [{ 'ai.nextTry': { $exists: false } }, { 'ai.nextTry': null }, { 'ai.nextTry': { $lte: nowIso } }] }).sort({ submittedAt: 1 }).limit(6).toArray();
    for (const sub of queue) {
      const asg = await db.collection('assignments').findOne({ id: sub.assignmentId });
      if (!asg || asg.hidden) { await subs.updateOne({ id: sub.id }, { $set: { 'ai.status': 'skipped' } }); continue; }
      await subs.updateOne({ id: sub.id }, { $set: { 'ai.status': 'checking' } });
      try {
        const images = await submissionImages(db, sub);
        const { result, model } = await geminiCheck({ asg, sub, images });
        await subs.updateOne({ id: sub.id }, { $set: { ai: { status: 'done', result, model, queuedAt: sub.ai?.queuedAt, checkedAt: new Date().toISOString(), images: images.length, suggested: aiSuggested(asg, sub, result) } } });
      } catch (e) {
        const attempts = (sub.ai?.attempts || 0) + 1;
        if (e.kind === 'limit') { await subs.updateOne({ id: sub.id }, { $set: { 'ai.status': 'waiting', 'ai.nextTry': new Date(Date.now() + 30 * 60 * 1000).toISOString(), 'ai.error': 'Free daily limit reached. It will try again by itself.' } }); break; }
        if (e.kind === 'off') { await subs.updateOne({ id: sub.id }, { $set: { 'ai.status': 'off' } }); break; }
        await subs.updateOne({ id: sub.id }, { $set: attempts < 3 ? { 'ai.status': 'waiting', 'ai.attempts': attempts, 'ai.nextTry': new Date(Date.now() + 10 * 60 * 1000).toISOString(), 'ai.error': short(e.message, 200) } : { 'ai.status': 'failed', 'ai.attempts': attempts, 'ai.error': short(e.message, 200) } });
      }
      await new Promise(r => setTimeout(r, 4000));
    }
  } catch (e) { console.error('AI queue', e?.message); }
  finally { global.__aiRunning = false; }
}
// Guide marks rules: late up to graceDays = max maxPercent, later = 0 unless faculty allows it; a redo after marks = max redoPercent.
function guideCap(asg, sub) {
  if (!asg?.latePolicy || !sub) return { pct: 100, why: '' };
  const lp = asg.latePolicy; let pct = 100, why = [];
  const hrs = Number(sub.lateHours) || 0;
  if (sub.late) { if (hrs <= lp.graceDays * 24 || sub.lateExcused) { pct = Math.min(pct, lp.maxPercent); why.push(sub.lateExcused && hrs > lp.graceDays * 24 ? 'late, allowed by mentor' : `late ${Math.max(1, Math.ceil(hrs / 24))} day(s)`); } else { pct = 0; why.push(`more than ${lp.graceDays} days late`); } }
  if (sub.redo) { pct = Math.min(pct, lp.redoPercent || 90); why.push('redo'); }
  return { pct, why: why.join(' + ') };
}

function buildInstallments(total, count, startDate) {
  if (!startDate) startDate = todayIST();
  const n = Math.max(1, Math.min(24, Number(count) || 1));
  if (n === 1) return [{ amount: total, dueDate: startDate, paid: false, paidDate: null, label: 'Full Payment' }];
  const per = Math.floor(total / n);
  const last = total - per * (n - 1);
  const insts = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(startDate);
    d.setMonth(d.getMonth() + i);
    insts.push({
      amount: i === n - 1 ? last : per,
      dueDate: d.toISOString().slice(0, 10),
      paid: false, paidDate: null,
      label: `Installment ${i + 1}`,
    });
  }
  return insts;
}

function recomputeFee(fee) {
  const paidAmount = (fee.installments || []).filter(i => i.paid).reduce((a, i) => a + i.amount, 0);
  const pendingAmount = fee.totalAmount - paidAmount;
  const status = paidAmount >= fee.totalAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'pending';
  return { ...fee, paidAmount, pendingAmount, status };
}

async function awardXP(db, userId, action) {
  const xp = XP_ACTIONS[action] || 0;
  if (!xp) return;
  await db.collection('users').updateOne({ id: userId }, { $inc: { xp: xp } });
}

async function getCourseFees(db) {
  const courses = await db.collection('courses').find({}).toArray();
  const map = {};
  for (const c of courses) map[c.name] = c.fee;
  return map;
}

// ---------------- SEED ----------------
async function seedDemoData(force = false) {
  const db = await getDb();
  if (force) {
    for (const c of ['users', 'leads', 'batches', 'fees', 'payments', 'posts', 'comments', 'courses', 'modules', 'lessons', 'lessonProgress', 'assignments', 'submissions', 'folders', 'messages']) {
      await db.collection(c).deleteMany({});
    }
  }
  const existing = await db.collection('users').countDocuments();
  if (existing > 0 && !force) {
    const cCount = await db.collection('courses').countDocuments();
    if (cCount === 0) {
      for (const c of DEFAULT_COURSES) await db.collection('courses').insertOne({ id: uuidv4(), ...c, thumbnail: '', active: true, createdAt: new Date().toISOString() });
    }
    return { seeded: false, message: 'Data already exists' };
  }

  const now = new Date().toISOString();
  const admin = {
    id: uuidv4(), name: 'Super Admin', email: 'admin@zerotoskill.com',
    password: await hashPassword('admin@123'), plainPassword: 'admin@123',
    role: 'super_admin', phone: '9999999999', avatar: '', xp: 0, createdAt: now,
  };
  await db.collection('users').insertOne(admin);
  for (const c of DEFAULT_COURSES) {
    await db.collection('courses').insertOne({ id: uuidv4(), ...c, thumbnail: '', active: true, createdAt: now });
  }
  return { seeded: true, message: 'Initial super admin + courses created', email: 'admin@zerotoskill.com', password: 'admin@123' };
}

// ---------------- HANDLERS ----------------
export async function GET(request, { params }) {
  const p = (await params).path || [];
  const route = p.join('/');
  const db = await getDb();

  try {
    if (route === '' || route === 'health') return ok({ status: 'ok' });
    if (route === 'seed') return ok(await seedDemoData());

    // Everything below requires a logged-in user
    const ctx = await getCtx(db, request);
    if (!ctx) return err('Unauthorized', 401);
    const { can } = ctx;

    if (route === 'seed/reset') {
      if (!ctx.isSuper) return forbidden();
      return ok(await seedDemoData(true));
    }

    // NOTIFICATIONS (bell)
    if (route === 'notifications') {
      runAiQueue(db).catch(() => {});
      if (ctx.me.role === 'student') { await safeNotify(() => feeReminders(db, ctx.me)); await safeNotify(() => assignmentReminders(db, ctx.me)); }
      const limit = Math.min(100, Number(new URL(request.url).searchParams.get('limit')) || 40);
      const items = await db.collection('notifications').find({ userId: ctx.me.id }, { projection: { _id: 0, key: 0 } }).sort({ createdAt: -1 }).limit(limit).toArray();
      const unread = await db.collection('notifications').countDocuments({ userId: ctx.me.id, read: false });
      return ok({ items, unread });
    }
    if (route === 'push/key') {
      const v = await getVapid(db);
      const subscribed = await db.collection('pushSubs').countDocuments({ userId: ctx.me.id });
      return ok({ publicKey: v.publicKey, subscribed });
    }

    if (route === 'auth/me') {
      const user = await db.collection('users').findOne({ id: ctx.me.id }, { projection: { password: 0, _id: 0 } });
      return ok({ user: { ...user, permissions: ctx.perms } });
    }


    // CERTIFICATES
    if (route === 'certificates') {
      if (!can('certificates.issue')) return forbidden();
      const filter = { role: 'student' };
      if (ctx.limitBatches) filter.batchId = { $in: ctx.limitBatches };
      const students = await db.collection('users').find(filter, { projection: { _id: 0, password: 0, plainPassword: 0 } }).sort({ createdAt: -1 }).toArray();
      const items = [];
      for (const st of students) items.push(await certStatus(db, st));
      return ok({ items });
    }
    if (route === 'certificates/my') {
      if (!can('certificates.own')) return forbidden();
      const me = await db.collection('users').findOne({ id: ctx.me.id });
      return ok({ status: await certStatus(db, me) });
    }
    // Super Admin only: any student's certificate as the A4 PDF, also before it is issued. Downloading does not issue it.
    if (p[0] === 'certificates' && p[1] === 'student' && p[2] && p[3] === 'pdf') {
      if (!ctx.isSuper) return forbidden();
      const st = await db.collection('users').findOne({ id: p[2], role: 'student' });
      if (!st) return err('Student not found', 404);
      const cert = await db.collection('certificates').findOne({ studentId: st.id });
      const name = cert?.certificateName || defaultCertName(st);
      const pronoun = cert?.pronoun || defaultPronoun(st);
      const bytes = await renderCertificate({ name, pronoun, title: `Zero to Skill Certificate - ${name}` });
      return new NextResponse(bytes, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${certFileName(name)}"`, 'Cache-Control': 'no-store' } });
    }
    if (p[0] === 'certificates' && p[1] && p[2] === 'pdf') {
      const cert = await db.collection('certificates').findOne({ id: p[1] });
      if (!cert) return err('Certificate not found', 404);
      const own = cert.studentId === ctx.me.id && can('certificates.own');
      if (!own) {
        if (!can('certificates.issue')) return forbidden();
        const st = await db.collection('users').findOne({ id: cert.studentId });
        if (ctx.limitBatches && !ctx.inScope(st?.batchId)) return forbidden();
      }
      const bytes = await renderCertificate({ name: cert.certificateName, pronoun: cert.pronoun, title: `Zero to Skill Certificate - ${cert.certificateName}` });
      return new NextResponse(bytes, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${certFileName(cert.certificateName)}"`, 'Cache-Control': 'no-store' } });
    }

    // ROLES & PERMISSIONS (Super Admin only)
    if (route === 'permissions') {
      if (!ctx.isSuper) return forbidden();
      const roleConfig = await getRoleConfig(db);
      const roles = {};
      for (const r of CONFIGURABLE_ROLES) roles[r] = resolvePermissions({ role: r }, roleConfig, {});
      return ok({ groups: PERMISSION_GROUPS, roles, defaults: DEFAULT_ROLE_PERMISSIONS });
    }

    if (route === 'users') {
      let filter = {};
      if (ctx.isSuper) filter = {};
      else if (can('students.manage')) filter = { role: 'student' };
      else return forbidden();
      if (!ctx.isSuper && ctx.limitBatches) filter.batchId = { $in: ctx.limitBatches };
      const users = await db.collection('users').find(filter, { projection: { password: 0, _id: 0 } }).sort({ createdAt: -1 }).toArray();
      return ok({ users: users.map(u => safeUser(u, ctx)) });
    }

    // COURSES (fee hidden unless finance.view)
    if (route === 'courses') {
      const courses = await db.collection('courses').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      const studentFilter = { role: 'student' };
      const batchFilter = {};
      if (ctx.limitBatches) { studentFilter.batchId = { $in: ctx.limitBatches }; batchFilter.id = { $in: ctx.limitBatches }; }
      if (ctx.me.role === 'student') {
        // Students only see the course they are enrolled in — no student counts / showcase of others
        let myCourse = ctx.me.course;
        if (!myCourse && ctx.me.batchId) myCourse = (await db.collection('batches').findOne({ id: ctx.me.batchId }))?.course;
        const mine = courses.filter(c => c.name === myCourse);
        for (const c of mine) delete c.fee;
        return ok({ courses: mine });
      }
      for (const c of courses) {
        c.studentsCount = await db.collection('users').countDocuments({ ...studentFilter, course: c.name });
        c.batchesCount = await db.collection('batches').countDocuments({ ...batchFilter, course: c.name });
        if (!can('finance.view')) delete c.fee;
      }
      return ok({ courses });
    }

    if (route === 'leads') {
      if (!can('admissions.view')) return forbidden();
      const me = ctx.me;
      const filter = me.role === 'sales_manager' ? { assignedTo: me.id } : {};
      const leads = await db.collection('leads').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      return ok({ leads });
    }

    if (route === 'leads/today-followups') {
      if (!can('admissions.view')) return forbidden();
      const me = ctx.me;
      const today = new Date().toISOString().slice(0, 10);
      const filter = { followupDate: { $lte: today }, status: { $nin: ['onboarded', 'confirmed'] } };
      if (me.role === 'sales_manager') filter.assignedTo = me.id;
      const leads = await db.collection('leads').find(filter, { projection: { _id: 0 } }).toArray();
      return ok({ followups: leads, count: leads.length, today });
    }

    // UNIFIED FOLLOWUP VIEW with tab bucketing
    if (route === 'followups/all') {
      if (!can('admissions.view')) return forbidden();
      const me = ctx.me;
      const today = new Date(); today.setHours(0,0,0,0);
      const todayStr = today.toISOString().slice(0,10);
      const in7 = new Date(today); in7.setDate(in7.getDate() + 7); const in7Str = in7.toISOString().slice(0,10);
      const base = me.role === 'sales_manager' ? { assignedTo: me.id } : {};
      const notConverted = { status: { $nin: ['onboarded', 'confirmed', 'dropped'] } };
      const [overdue, dueToday, upcoming, completed] = await Promise.all([
        db.collection('leads').find({ ...base, ...notConverted, followupDate: { $gt: '', $lt: todayStr } }, { projection: { _id: 0 } }).toArray(),
        db.collection('leads').find({ ...base, ...notConverted, followupDate: todayStr }, { projection: { _id: 0 } }).toArray(),
        db.collection('leads').find({ ...base, ...notConverted, followupDate: { $gt: todayStr, $lte: in7Str } }, { projection: { _id: 0 } }).toArray(),
        db.collection('leads').find({ ...base, status: { $in: ['confirmed', 'onboarded'] } }, { projection: { _id: 0 } }).sort({ updatedAt: -1 }).limit(20).toArray(),
      ]);
      return ok({ overdue, dueToday, upcoming, completed, counts: { overdue: overdue.length, dueToday: dueToday.length, upcoming: upcoming.length, completed: completed.length } });
    }

    // SALES MANAGERS list (for assigning leads)
    if (route === 'sales-managers') {
      if (!can('admissions.view')) return forbidden();
      const managers = await db.collection('users').find({ role: 'sales_manager' }, { projection: { _id: 0, password: 0, plainPassword: 0 } }).toArray();
      // Count leads per manager
      for (const m of managers) {
        m.leadsCount = await db.collection('leads').countDocuments({ assignedTo: m.id });
        m.convertedCount = await db.collection('leads').countDocuments({ assignedTo: m.id, status: { $in: ['confirmed', 'onboarded'] } });
        m.pendingFollowups = await db.collection('leads').countDocuments({ assignedTo: m.id, followupDate: { $lte: new Date().toISOString().slice(0,10) }, status: { $nin: ['onboarded', 'confirmed'] } });
      }
      return ok({ managers });
    }

    if (route === 'students') {
      if (!can('students.view') && !can('finance.view') && !can('finance.collect')) return forbidden();
      const filter = { role: 'student' };
      if (ctx.limitBatches) filter.batchId = { $in: ctx.limitBatches };
      const students = await db.collection('users').find(filter, { projection: { _id: 0, password: 0 } }).sort({ createdAt: -1 }).toArray();
      return ok({ students: students.map(s => safeUser(s, ctx)) });
    }

    if (route === 'faculty') {
      // Faculty list is needed to assign batches, so batches.manage also allows it
      if (!can('faculty.view') && !can('batches.manage')) return forbidden();
      const filter = { role: 'faculty' };
      if (ctx.limitBatches && !ctx.isSuper) filter.id = ctx.me.id; // scoped users only see themselves
      const faculty = await db.collection('users').find(filter, { projection: { _id: 0, password: 0, plainPassword: 0 } }).toArray();
      for (const f of faculty) {
        f.studentsCount = await db.collection('users').countDocuments({ role: 'student', mentorId: f.id });
        f.batchesCount = await db.collection('batches').countDocuments({ facultyId: f.id });
        // Commission earnings — finance only
        if (can('finance.view')) {
          if (f.commissionPercent) {
            const fees = await db.collection('fees').find({ course: f.specialization }).toArray();
            const totalPaid = fees.reduce((a, x) => a + (x.paidAmount || 0), 0);
            f.commissionEarned = Math.round(totalPaid * (f.commissionPercent / 100));
          }
        } else { delete f.commissionPercent; delete f.commissionEarned; }
      }
      return ok({ faculty });
    }

    if (route === 'batches') {
      const filter = {};
      if (ctx.limitBatches) filter.id = { $in: ctx.limitBatches };
      const batches = await db.collection('batches').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      for (const b of batches) {
        b.studentsCount = await db.collection('users').countDocuments({ role: 'student', batchId: b.id });
        if (can('finance.view')) {
          const fees = await db.collection('fees').find({ batchId: b.id }).toArray();
          b.totalRevenue = fees.reduce((a, f) => a + (f.paidAmount || 0), 0);
          b.pendingRevenue = fees.reduce((a, f) => a + (f.pendingAmount || 0), 0);
        }
      }
      return ok({ batches });
    }

    if (route === 'fees') {
      let filter;
      if (can('finance.view') || can('finance.collect')) filter = {};
      else if (can('finance.own_fees')) filter = { studentId: ctx.me.id };
      else return forbidden();
      const fees = await db.collection('fees').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      return ok({ fees });
    }

    if (route === 'fees/stats') {
      let filter;
      if (can('finance.view')) filter = {};
      else if (can('finance.own_fees')) filter = { studentId: ctx.me.id };
      else return forbidden();
      const fees = await db.collection('fees').find(filter).toArray();
      const totalRevenue = fees.reduce((a, f) => a + (f.paidAmount || 0), 0);
      const pendingRevenue = fees.reduce((a, f) => a + (f.pendingAmount || 0), 0);
      const fullyPaid = fees.filter(f => f.status === 'paid').length;
      const partial = fees.filter(f => f.status === 'partial').length;
      const pending = fees.filter(f => f.status === 'pending').length;
      const byCourse = {};
      for (const f of fees) {
        if (!byCourse[f.course]) byCourse[f.course] = { collected: 0, pending: 0, count: 0 };
        byCourse[f.course].collected += f.paidAmount || 0;
        byCourse[f.course].pending += f.pendingAmount || 0;
        byCourse[f.course].count += 1;
      }
      const byBatch = can('finance.view') ? await batchFinance(db) : null;
      return ok({ totalRevenue, pendingRevenue, fullyPaid, partial, pending, byCourse, byBatch });
    }

    // EXPENSES (Super Admin only)
    if (route === 'expenses') {
      if (!ctx.isSuper) return forbidden();
      const expenses = await db.collection('expenses').find({}, { projection: { _id: 0 } }).sort({ date: -1, createdAt: -1 }).toArray();
      return ok({ expenses });
    }

    // PAYMENT HISTORY (all fee collections)
    if (route === 'payments') {
      let filter;
      if (can('finance.view') || (can('finance.collect') && can('finance.payments'))) filter = {};
      else if (can('finance.own_fees')) filter = { studentId: ctx.me.id };
      else return forbidden();
      const payments = await db.collection('payments').find(filter, { projection: { _id: 0 } }).sort({ paidAt: -1 }).toArray();
      return ok({ payments });
    }
    if (route === 'payments/stats') {
      if (!can('finance.view')) return forbidden();
      const me = ctx.me;
      const payments = await db.collection('payments').find({}).toArray();
      const totalReceived = payments.reduce((a, p) => a + (Number(p.amount) || 0), 0);
      const byMode = { cash: 0, upi: 0, bank_transfer: 0, card: 0, cheque: 0 };
      const byModeCount = { cash: 0, upi: 0, bank_transfer: 0, card: 0, cheque: 0 };
      for (const p of payments) {
        const m = p.method || 'cash';
        byMode[m] = (byMode[m] || 0) + Number(p.amount || 0);
        byModeCount[m] = (byModeCount[m] || 0) + 1;
      }
      let totalPaidOut = 0;
      if (me.role === 'super_admin') {
        const expenses = await db.collection('expenses').find({}).toArray();
        totalPaidOut = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
      }
      // TOTAL PENDING across all batches
      const fees = await db.collection('fees').find({}).toArray();
      const totalPending = fees.reduce((a, f) => a + (Number(f.pendingAmount) || 0), 0);
      // Per-student summary
      const studentSummary = {};
      for (const f of fees) {
        if (!f.studentId) continue;
        if (!studentSummary[f.studentId]) studentSummary[f.studentId] = { studentName: f.studentName, studentPhone: f.studentPhone || '', course: f.course, batchName: f.batchName || '', total: 0, paid: 0, pending: 0 };
        studentSummary[f.studentId].total += Number(f.totalAmount) || 0;
        studentSummary[f.studentId].paid += Number(f.paidAmount) || 0;
        studentSummary[f.studentId].pending += Number(f.pendingAmount) || 0;
      }
      // Pending by batch
      const pendingByBatch = {};
      for (const f of fees) {
        const batch = f.batchName || 'Unassigned';
        pendingByBatch[batch] = (pendingByBatch[batch] || 0) + (Number(f.pendingAmount) || 0);
      }
      const netBalance = totalReceived - totalPaidOut;
      return ok({ totalReceived, totalPaidOut, totalPending, netBalance, count: payments.length, byMode, byModeCount, studentSummary, pendingByBatch });
    }

    if (route === 'expenses/stats') {
      if (!ctx.isSuper) return forbidden();
      const expenses = await db.collection('expenses').find({}).toArray();
      const totalExpenses = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
      const fees = await db.collection('fees').find({}).toArray();
      const totalRevenue = fees.reduce((a, f) => a + (f.paidAmount || 0), 0);
      const netProfit = totalRevenue - totalExpenses;
      const byCategory = {};
      for (const e of expenses) {
        const cat = e.category || 'Miscellaneous';
        byCategory[cat] = (byCategory[cat] || 0) + (Number(e.amount) || 0);
      }
      // Monthly breakdown (last 6 months)
      const monthly = {};
      for (const e of expenses) {
        const m = (e.date || e.createdAt || new Date().toISOString()).slice(0, 7); // YYYY-MM
        monthly[m] = (monthly[m] || 0) + (Number(e.amount) || 0);
      }
      return ok({ totalExpenses, totalRevenue, netProfit, expenseCount: expenses.length, byCategory, monthly });
    }

    if (route === 'dashboard/stats') {
      const me = ctx.me;
      const showFinance = can('finance.view');
      const showLeads = can('admissions.view');
      const studentFilter = { role: 'student' };
      const batchFilter = {};
      if (ctx.limitBatches) { studentFilter.batchId = { $in: ctx.limitBatches }; batchFilter.id = { $in: ctx.limitBatches }; }
      const leadFilter = me.role === 'sales_manager' ? { assignedTo: me.id } : {};
      const [totalStudents, totalBatches, totalFaculty, totalCourses] = await Promise.all([
        db.collection('users').countDocuments(studentFilter),
        db.collection('batches').countDocuments(batchFilter),
        can('faculty.view') ? db.collection('users').countDocuments({ role: 'faculty' }) : Promise.resolve(null),
        db.collection('courses').countDocuments({}),
      ]);
      let totalRevenue = null, pendingRevenue = null;
      if (showFinance) {
        const fees = await db.collection('fees').find({}).toArray();
        totalRevenue = fees.reduce((a, f) => a + (f.paidAmount || 0), 0);
        pendingRevenue = fees.reduce((a, f) => a + (f.pendingAmount || 0), 0);
      }
      let totalLeads = 0, pipelineCount = {}, conversionRate = 0, todaysFollowups = 0;
      if (showLeads) {
        const leads = await db.collection('leads').find(leadFilter).toArray();
        totalLeads = leads.length;
        for (const l of leads) pipelineCount[l.status] = (pipelineCount[l.status] || 0) + 1;
        const confirmedAdmissions = (pipelineCount.confirmed || 0) + (pipelineCount.fees_pending || 0) + (pipelineCount.onboarded || 0);
        conversionRate = leads.length > 0 ? Math.round((confirmedAdmissions / leads.length) * 100) : 0;
        const today = new Date().toISOString().slice(0, 10);
        todaysFollowups = await db.collection('leads').countDocuments({ ...leadFilter, followupDate: { $lte: today }, status: { $nin: ['onboarded', 'confirmed'] } });
      }
      const days = ['Su','Mo','Tu','We','Th','Fr','Sa'];
      const weekly = days.map(d => ({ day: d, hours: 2 + Math.floor(Math.random() * 6) }));
      const recentStudents = can('students.view') ? await db.collection('users').find(studentFilter).sort({ createdAt: -1 }).limit(3).toArray() : [];

      // Student's personal summary (own fees only)
      let mySummary = null;
      if (me.role === 'student') {
        const myFees = can('finance.own_fees') ? await db.collection('fees').find({ studentId: me.id }).toArray() : [];
        const insts = myFees.flatMap(f => (f.installments || []).filter(i => !i.paid));
        insts.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        const myAssignments = me.batchId ? await db.collection('assignments').find({ batchId: me.batchId, hidden: { $ne: true } }).toArray() : [];
        const mySubs = await db.collection('submissions').countDocuments({ studentId: me.id });
        const lessonsDone = await db.collection('lessonProgress').countDocuments({ studentId: me.id });
        mySummary = {
          course: me.course || '', batchName: me.batchName || '', mentorName: me.mentorName || '', xp: me.xp || 0,
          showFees: can('finance.own_fees'),
          totalFee: myFees.reduce((a, f) => a + (f.totalAmount || 0), 0),
          paid: myFees.reduce((a, f) => a + (f.paidAmount || 0), 0),
          pending: myFees.reduce((a, f) => a + (f.pendingAmount || 0), 0),
          nextDue: insts[0] ? { amount: insts[0].amount, dueDate: insts[0].dueDate, label: insts[0].label } : null,
          assignmentsTotal: myAssignments.length, assignmentsSubmitted: mySubs, lessonsDone,
        };
      }
      return ok({
        access: { finance: showFinance, leads: showLeads },
        totalStudents, totalLeads, totalBatches, totalFaculty, totalCourses, totalRevenue, pendingRevenue, pipelineCount, conversionRate, weekly,
        recentStudents: recentStudents.map(s => ({ id: s.id, name: s.name, course: s.course, batch: s.batchName })),
        todaysFollowups, mySummary,
      });
    }

    // SUPER ADMIN DASHBOARD INSIGHTS (visual analytics)
    if (route === 'dashboard/insights') {
      if (!ctx.isSuper) return forbidden();
      const [bf, payments, students, leads, fees, assignments, submissions] = await Promise.all([
        batchFinance(db),
        db.collection('payments').find({}).toArray(),
        db.collection('users').find({ role: 'student' }, { projection: { course: 1, gender: 1, createdAt: 1, enrollmentDate: 1 } }).toArray(),
        db.collection('leads').find({}, { projection: { source: 1, status: 1, createdAt: 1 } }).toArray(),
        db.collection('fees').find({}).toArray(),
        db.collection('assignments').find({ hidden: { $ne: true } }, { projection: { id: 1 } }).toArray(),
        db.collection('submissions').find({}, { projection: { grade: 1 } }).toArray(),
      ]);
      const byMode = {};
      for (const pmt of payments) { const m = pmt.method || 'cash'; byMode[m] = (byMode[m] || 0) + (Number(pmt.amount) || 0); }
      // Collections per month for the last 12 months (India time)
      const now = new Date(Date.now() + 5.5 * 3600 * 1000);
      const monthly = [];
      for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); monthly.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), amount: 0, count: 0, admissions: 0 }); }
      const toMonth = (iso) => iso ? new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 7) : '';
      for (const pmt of payments) { const m = monthly.find(x => x.key === toMonth(pmt.paidAt)); if (m) { m.amount += Number(pmt.amount) || 0; m.count += 1; } }
      for (const st of students) { const m = monthly.find(x => x.key === toMonth(st.enrollmentDate || st.createdAt)); if (m) m.admissions += 1; }
      const byCourse = {};
      for (const st of students) { const c = st.course || 'Other'; byCourse[c] = (byCourse[c] || 0) + 1; }
      const leadSources = {};
      for (const l of leads) { const s2 = l.source || 'Unknown'; leadSources[s2] = (leadSources[s2] || 0) + 1; }
      // Upcoming dues (next 30 days) and overdue amount
      const today = todayIST();
      const in30 = new Date(Date.now() + 5.5 * 3600 * 1000 + 30 * 86400000).toISOString().slice(0, 10);
      let overdue = 0, dueSoon = 0; const dueList = [];
      for (const f of fees) for (const i of f.installments || []) {
        if (i.paid || !i.dueDate) continue;
        if (i.dueDate < today) overdue += Number(i.amount) || 0;
        else if (i.dueDate <= in30) { dueSoon += Number(i.amount) || 0; dueList.push({ studentName: f.studentName, batchName: f.batchName || '', amount: i.amount, dueDate: i.dueDate, label: i.label }); }
      }
      dueList.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const feeStatus = { paid: fees.filter(f => f.status === 'paid').length, partial: fees.filter(f => f.status === 'partial').length, pending: fees.filter(f => f.status === 'pending').length };
      const graded = submissions.filter(x => x.grade !== null && x.grade !== undefined).length;
      return ok({
        batchFinance: bf, byMode, monthly, byCourse, leadSources, feeStatus,
        overdue, dueSoon, dueList: dueList.slice(0, 6),
        academics: { assignments: assignments.length, submissions: submissions.length, graded },
        totals: { students: students.length, leads: leads.length, payments: payments.length },
      });
    }

    // FILES (download / preview) — /api/files/:id
    if (p[0] === 'files' && p[1]) {
      if (!ObjectId.isValid(p[1])) return err('File not found', 404);
      const fileDoc = await db.collection('uploads.files').findOne({ _id: new ObjectId(p[1]) });
      if (!fileDoc) return err('File not found', 404);
      if (!(await canAccessFile(db, ctx, fileDoc))) return forbidden();
      const chunks = [];
      await new Promise((resolve, reject) => {
        bucket(db).openDownloadStream(fileDoc._id).on('data', c => chunks.push(c)).on('error', reject).on('end', resolve);
      });
      const name = fileDoc.metadata?.originalName || fileDoc.filename || 'file';
      const inline = new URL(request.url).searchParams.get('inline') === '1';
      return new NextResponse(Buffer.concat(chunks), { status: 200, headers: {
        'Content-Type': fileDoc.metadata?.contentType || 'application/octet-stream',
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'private, no-store',
      } });
    }

    // COMMUNITY GROUPS
    if (route === 'community/groups') {
      if (!can('community.view')) return forbidden();
      const all = await db.collection('groups').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      const groups = all.filter(g => groupVisible(ctx, g));
      for (const g of groups) {
        g.postsCount = await db.collection('posts').countDocuments({ groupId: g.id });
        g.membersCount = g.everyone ? null : (g.memberIds || []).length + (g.batchIds?.length ? await db.collection('users').countDocuments({ role: 'student', batchId: { $in: g.batchIds } }) : 0);
        g.canManage = canManageGroup(ctx, g);
      }
      return ok({ groups, canCreate: can('community.groups') });
    }
    // People that can be added to a group
    if (route === 'community/members') {
      if (!can('community.groups')) return forbidden();
      const stFilter = { role: 'student' };
      if (ctx.limitBatches) stFilter.batchId = { $in: ctx.limitBatches };
      const proj = { projection: { _id: 0, id: 1, name: 1, role: 1, batchName: 1, course: 1 } };
      const [students, staff] = await Promise.all([
        db.collection('users').find(stFilter, proj).sort({ name: 1 }).toArray(),
        db.collection('users').find({ role: { $in: ['super_admin', 'academic_manager', 'counselor', 'faculty', 'sales_manager'] } }, proj).sort({ name: 1 }).toArray(),
      ]);
      return ok({ members: [...staff, ...students] });
    }

    // COMMUNITY
    if (route === 'community/posts') {
      const url = new URL(request.url);
      const batchId = url.searchParams.get('batchId');
      const groupId = url.searchParams.get('groupId');
      if (!can('community.view')) return forbidden();
      if (groupId) {
        const g = await db.collection('groups').findOne({ id: groupId });
        if (!groupVisible(ctx, g)) return forbidden();
        const gposts = await db.collection('posts').find({ groupId }, { projection: { _id: 0 } }).sort({ pinned: -1, createdAt: -1 }).toArray();
        for (const post of gposts) post.commentsCount = await db.collection('comments').countDocuments({ postId: post.id });
        return ok({ posts: gposts });
      }
      let filter = batchId && batchId !== 'all' ? (batchId === 'global' ? { batchId: null } : { batchId }) : {};
      if (ctx.limitBatches) {
        // Scoped users: global posts + their own batches only
        if (batchId && batchId !== 'all' && batchId !== 'global' && !ctx.inScope(batchId)) return ok({ posts: [] });
        if (!batchId || batchId === 'all') filter = { $or: [{ batchId: null }, { batchId: { $exists: false } }, { batchId: { $in: ctx.limitBatches } }] };
      }
      filter = { $and: [filter, { groupId: { $in: [null] } }] }; // group posts live inside their group only
      const posts = await db.collection('posts').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      for (const post of posts) {
        post.commentsCount = await db.collection('comments').countDocuments({ postId: post.id });
      }
      return ok({ posts });
    }

    if (p[0] === 'community' && p[1] === 'posts' && p[2] && p[3] === 'comments') {
      if (!can('community.view')) return forbidden();
      const post = await db.collection('posts').findOne({ id: p[2] });
      if (!(await postVisible(db, ctx, post))) return forbidden();
      const comments = await db.collection('comments').find({ postId: p[2] }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray();
      return ok({ comments });
    }

    if (route === 'community/leaderboard') {
      if (!can('community.view')) return forbidden();
      // Only public fields — no phone, address, aadhaar etc.
      const users = await db.collection('users').find({ role: 'student' }, { projection: { _id: 0, id: 1, name: 1, xp: 1, course: 1, batchName: 1, avatar: 1 } }).toArray();
      users.sort((a, b) => (b.xp || 0) - (a.xp || 0));
      return ok({ leaderboard: users.slice(0, 20) });
    }

    // LMS
    if (p[0] === 'lms' && p[1] === 'course' && p[2]) {
      if (!can('lms.view')) return forbidden();
      const courseId = p[2];
      const course = await db.collection('courses').findOne({ id: courseId }, { projection: { _id: 0 } });
      if (course && !can('finance.view')) delete course.fee;
      if (ctx.me.role === 'student' && course && ctx.me.course && course.name !== ctx.me.course) return forbidden();
      const modules = await db.collection('modules').find({ courseId }, { projection: { _id: 0 } }).sort({ order: 1 }).toArray();
      for (const m of modules) {
        m.lessons = await db.collection('lessons').find({ moduleId: m.id }, { projection: { _id: 0 } }).sort({ order: 1 }).toArray();
      }
      return ok({ course, modules });
    }

    if (route === 'lms/my-progress') {
      const me = ctx.me;
      const progress = await db.collection('lessonProgress').find({ studentId: me.id }, { projection: { _id: 0 } }).toArray();
      return ok({ progress });
    }

    // ASSIGNMENTS
    if (route === 'assignments') {
      const url = new URL(request.url);
      const batchId = url.searchParams.get('batchId');
      if (!can('assignments.view')) return forbidden();
      let filter = batchId && batchId !== 'all' ? { batchId } : {};
      if (ctx.limitBatches) {
        if (batchId && batchId !== 'all' && !ctx.inScope(batchId)) return ok({ assignments: [] });
        if (!batchId || batchId === 'all') filter = { batchId: { $in: ctx.limitBatches } };
      }
      filter.hidden = { $ne: true };
      const assignments = await db.collection('assignments').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      for (const a of assignments) {
        a.submissionsCount = await db.collection('submissions').countDocuments({ assignmentId: a.id });
      }
      return ok({ assignments });
    }

    if (p[0] === 'assignments' && p[1] && p[2] === 'submissions') {
      if (!can('assignments.manage')) return forbidden();
      const asg = await db.collection('assignments').findOne({ id: p[1] });
      if (asg && !ctx.inScope(asg.batchId)) return forbidden();
      const subs = await db.collection('submissions').find({ assignmentId: p[1] }, { projection: { _id: 0 } }).sort({ submittedAt: -1 }).toArray();
      return ok({ submissions: subs });
    }

    // Super Admin: is the AI check working?
    if (route === 'ai/status') {
      if (!ctx.isSuper) return forbidden();
      const subs = db.collection('submissions');
      const counts = {}; for (const st of ['queued', 'checking', 'waiting', 'done', 'failed']) counts[st] = await subs.countDocuments({ 'ai.status': st });
      const ping = await geminiPing();
      runAiQueue(db, true).catch(() => {});
      return ok({ enabled: aiEnabled(), ping, counts });
    }

    // The Activity Guide for faculty and admins, with what is already assigned to each batch
    if (route === 'guide') {
      if (!can('assignments.manage')) return forbidden();
      const filter = { guideCode: { $exists: true }, hidden: { $ne: true } };
      if (ctx.limitBatches) filter.batchId = { $in: ctx.limitBatches };
      const assigned = await db.collection('assignments').find(filter, { projection: { _id: 0, id: 1, guideCode: 1, batchId: 1, batchName: 1, dueDate: 1, dueTime: 1 } }).toArray();
      for (const a of assigned) a.submissionsCount = await db.collection('submissions').countDocuments({ assignmentId: a.id });
      return ok({ guide: GUIDE, assigned, today: todayIST() });
    }

    // A student's saved draft of an assignment form
    if (p[0] === 'assignments' && p[1] && p[2] === 'draft') {
      const draft = await db.collection('drafts').findOne({ assignmentId: p[1], studentId: ctx.me.id }, { projection: { _id: 0 } });
      return ok({ draft: draft || null });
    }

    if (route === 'assignments/my') {
      const me = ctx.me;
      if (!can('assignments.view')) return forbidden();
      const filter = { ...(me.role === 'student' ? { batchId: me.batchId || '__none__' } : (ctx.limitBatches ? { batchId: { $in: ctx.limitBatches } } : {})), hidden: { $ne: true } };
      const assignments = await db.collection('assignments').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      for (const a of assignments) {
        const my = await db.collection('submissions').findOne({ assignmentId: a.id, studentId: me.id }, { projection: { _id: 0 } });
        if (my && me.role === 'student') delete my.ai;
        a.mySubmission = my || null;
      }
      return ok({ assignments });
    }

    // FOLDERS
    if (route === 'folders') {
      const url = new URL(request.url);
      const type = url.searchParams.get('type') || 'student';
      if (!can('students.view') && !can('admissions.view') && !can('finance.view')) return forbidden();
      const folders = await db.collection('folders').find({ type }, { projection: { _id: 0 } }).toArray();
      return ok({ folders });
    }

    // MESSAGES (WhatsApp log)
    if (route === 'messages') {
      const url = new URL(request.url);
      const studentId = url.searchParams.get('studentId');
      if (!can('students.view')) return forbidden();
      const filter = studentId ? { studentId } : {};
      if (ctx.limitBatches) {
        const allowed = (await db.collection('users').find({ role: 'student', batchId: { $in: ctx.limitBatches } }, { projection: { id: 1 } }).toArray()).map(u => u.id);
        filter.studentId = studentId ? (allowed.includes(studentId) ? studentId : '__none__') : { $in: allowed };
      }
      const msgs = await db.collection('messages').find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
      return ok({ messages: msgs });
    }

    return err('Not found', 404);
  } catch (e) {
    console.error('GET error', e);
    return err(e.message || 'Server error', 500);
  }
}

export async function POST(request, { params }) {
  const p = (await params).path || [];
  const route = p.join('/');
  const db = await getDb();

  try {
    if (route === 'auth/login') {
      const { email: rawEmail, password } = await request.json().catch(() => ({}));
      const email = String(rawEmail || '').trim();
      if (!email || !password || typeof password !== 'string') return err('Invalid credentials', 401);
      // Lock per account (not per IP: behind a shared proxy an IP lock could block everyone)
      const keys = [[`email:${email.toLowerCase()}`, MAX_FAILS_EMAIL]];
      if (await loginBlocked(db, keys)) return err(`Too many wrong attempts. Please try again after ${LOCK_MINUTES} minutes.`, 429);
      const user = await db.collection('users').findOne({ email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
      const okPw = user ? await verifyPassword(password, user.password) : (await verifyPassword(password, DUMMY_HASH), false);
      if (!user || !okPw || user.disabled) { await recordFail(db, keys); return err('Invalid credentials', 401); }
      await db.collection('loginAttempts').deleteMany({ key: keys[0][0] });
      await db.collection('users').updateOne({ id: user.id }, { $set: { lastLoginAt: new Date().toISOString(), lastLoginIp: clientIp(request) } });
      const token = tokenFor(user);
      const { password: _p, _id, ...safe } = user;
      const permissions = resolvePermissions(user, await getRoleConfig(db));
      return ok({ user: { ...safe, permissions }, token });
    }

    if (route === 'auth/change-password') {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const { currentPassword, newPassword } = await request.json();
      const okPw = await verifyPassword(currentPassword, me.password);
      if (!okPw) return err('Current password incorrect');
      if (!newPassword || String(newPassword).length < 6) return err('New password must be at least 6 characters');
      await db.collection('users').updateOne({ id: me.id }, { $set: { password: await hashPassword(newPassword), plainPassword: newPassword }, $inc: { tokenVersion: 1 } });
      const fresh = await db.collection('users').findOne({ id: me.id });
      return ok({ success: true, token: tokenFor(fresh) }); // other devices are logged out
    }

    if (route === 'auth/change-email') {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const { newEmail, password } = await request.json();
      const okPw = await verifyPassword(password, me.password);
      if (!okPw) return err('Password incorrect');
      const existing = await db.collection('users').findOne({ email: newEmail });
      if (existing && existing.id !== me.id) return err('Email already in use');
      await db.collection('users').updateOne({ id: me.id }, { $set: { email: newEmail } });
      return ok({ success: true });
    }

    // Everything below requires a logged-in user
    const ctx = await getCtx(db, request);
    if (!ctx) return err('Unauthorized', 401);
    const { can } = ctx;

    // NOTIFICATIONS: mark read ({ ids: [...] } or { all: true })
    if (route === 'notifications/read') {
      const b = await request.json().catch(() => ({}));
      const f = { userId: ctx.me.id, read: false };
      if (!b.all) f.id = { $in: Array.isArray(b.ids) ? b.ids : [] };
      await db.collection('notifications').updateMany(f, { $set: { read: true, readAt: new Date().toISOString() } });
      return ok({ success: true });
    }
    // WEB PUSH: save this device's subscription
    if (route === 'push/subscribe') {
      const { subscription } = await request.json().catch(() => ({}));
      if (!subscription?.endpoint || !/^https:\/\//.test(subscription.endpoint) || !subscription?.keys?.p256dh) return err('Invalid subscription');
      await db.collection('pushSubs').updateOne({ endpoint: subscription.endpoint }, { $set: { endpoint: subscription.endpoint, subscription, userId: ctx.me.id, role: ctx.me.role, userAgent: String(request.headers.get('user-agent') || '').slice(0, 200), updatedAt: new Date().toISOString() } }, { upsert: true });
      return ok({ success: true });
    }
    if (route === 'push/unsubscribe') {
      const { endpoint } = await request.json().catch(() => ({}));
      if (endpoint) await db.collection('pushSubs').deleteOne({ endpoint, userId: ctx.me.id });
      return ok({ success: true });
    }
    // Test notification to yourself
    if (route === 'notifications/test') {
      await notify(db, [ctx.me.id], { type: 'info', title: 'Notifications are working ✅', body: 'You will get alerts for assignments, community posts, fees and more.', page: 'dashboard' });
      return ok({ success: true });
    }

    // LOG OUT FROM ALL DEVICES (revokes every token of this user)
    if (route === 'auth/logout-all') {
      await db.collection('users').updateOne({ id: ctx.me.id }, { $inc: { tokenVersion: 1 } });
      return ok({ success: true });
    }

    // FILE UPLOAD (multipart/form-data, field "files", up to 10 files, 25 MB each)
    if (route === 'files') {
      const form = await request.formData();
      const files = form.getAll('files').filter(f => f && typeof f === 'object' && 'arrayBuffer' in f);
      const purpose = String(form.get('purpose') || 'general').slice(0, 40);
      if (!files.length) return err('No file received');
      if (files.length > 10) return err('Maximum 10 files at a time');
      const out = [];
      for (const f of files) {
        const name = String(f.name || 'file').slice(0, 180);
        if (BLOCKED_EXT.test(name)) return err(`"${name}" — this file type is not allowed`);
        if (f.size > MAX_FILE_BYTES) return err(`"${name}" is bigger than 25 MB`);
        const buf = Buffer.from(await f.arrayBuffer());
        const contentType = f.type || 'application/octet-stream';
        const id = await new Promise((resolve, reject) => {
          const up = bucket(db).openUploadStream(name, { metadata: { originalName: name, contentType, uploadedBy: ctx.me.id, uploadedByName: ctx.me.name, purpose, uploadedAt: new Date().toISOString() } });
          up.on('error', reject).on('finish', () => resolve(up.id));
          up.end(buf);
        });
        out.push({ id: String(id), name, size: buf.length, type: contentType });
      }
      return ok({ files: out });
    }

    // COMMUNITY GROUPS: create
    if (route === 'community/groups') {
      if (!can('community.groups')) return forbidden();
      const b = await request.json();
      const name = String(b.name || '').trim();
      if (!name) return err('Group name required');
      let batchIds = Array.isArray(b.batchIds) ? b.batchIds.filter(Boolean) : [];
      if (ctx.limitBatches) batchIds = batchIds.filter(id => ctx.limitBatches.includes(id));
      const g = {
        id: uuidv4(), name: name.slice(0, 80), description: String(b.description || '').slice(0, 500),
        emoji: String(b.emoji || '💬').slice(0, 4), color: String(b.color || 'orange').slice(0, 20),
        everyone: !!b.everyone && !ctx.limitBatches, batchIds,
        memberIds: Array.isArray(b.memberIds) ? [...new Set(b.memberIds.filter(Boolean))] : [],
        onlyAdminsPost: !!b.onlyAdminsPost,
        createdBy: ctx.me.id, createdByName: ctx.me.name, createdByRole: ctx.me.role, createdAt: new Date().toISOString(),
      };
      await db.collection('groups').insertOne(g);
      const { _id, ...safe } = g;
      return ok({ group: safe });
    }

    if (route === 'users') {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      const body = await request.json();
      const { name, email, password, role, phone = '', specialization = '', commissionPercent = 0 } = body;
      if (!name || !email || !password || !role) return err('Missing fields');
      const existing = await db.collection('users').findOne({ email });
      if (existing) return err('Email already exists');
      const user = { id: uuidv4(), name, email, password: await hashPassword(password), plainPassword: password, role, phone, specialization, commissionPercent: Number(commissionPercent) || 0, rating: role === 'faculty' ? 5.0 : undefined, xp: 0, createdAt: new Date().toISOString() };
      await db.collection('users').insertOne(user);
      const { password: _p, _id, ...safe } = user;
      return ok({ user: safe });
    }

    // COURSES
    if (route === 'courses') {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      const body = await request.json();
      const { name, fee, duration = '', description = '', thumbnail = '' } = body;
      if (!name || !fee) return err('Name and fee required');
      const existing = await db.collection('courses').findOne({ name });
      if (existing) return err('Course already exists');
      const course = { id: uuidv4(), name, fee: Number(fee), duration, description, thumbnail, active: true, createdAt: new Date().toISOString() };
      await db.collection('courses').insertOne(course);
      const { _id, ...safe } = course;
      return ok({ course: safe });
    }

    if (route === 'leads') {
      if (!can('admissions.view')) return forbidden();
      const me = ctx.me;
      const body = await request.json();
      // Auto-assign: sales_manager → self; others can specify assignedTo or leave unassigned
      let assignedTo = body.assignedTo || null;
      let assignedToName = body.assignedToName || null;
      if (me.role === 'sales_manager') {
        assignedTo = me.id; assignedToName = me.name;
      } else if (assignedTo) {
        const sm = await db.collection('users').findOne({ id: assignedTo });
        if (sm) assignedToName = sm.name;
      }
      const lead = { id: uuidv4(), status: 'inquiry', createdAt: new Date().toISOString(), createdBy: me.id, createdByName: me.name, assignedTo, assignedToName, ...body, assignedTo, assignedToName };
      await db.collection('leads').insertOne(lead);
      const { _id, ...safe } = lead;
      return ok({ lead: safe });
    }


    // CERTIFICATES: mark offline course completed / not completed
    if (route === 'certificates/complete') {
      if (!can('certificates.issue')) return forbidden();
      const { studentId, completed = true } = await request.json();
      const st = await db.collection('users').findOne({ id: studentId, role: 'student' });
      if (!st) return err('Student not found', 404);
      if (ctx.limitBatches && !ctx.inScope(st.batchId)) return forbidden();
      await db.collection('users').updateOne({ id: studentId }, { $set: { courseCompleted: !!completed, completedAt: completed ? new Date().toISOString() : null, completedBy: completed ? ctx.me.name : null } });
      const fresh = await db.collection('users').findOne({ id: studentId });
      return ok({ status: await certStatus(db, fresh) });
    }

    // CERTIFICATES: issue (or re-issue with the latest name / pronoun)
    if (route === 'certificates/issue') {
      if (!can('certificates.issue')) return forbidden();
      const { studentId } = await request.json();
      const st = await db.collection('users').findOne({ id: studentId, role: 'student' });
      if (!st) return err('Student not found', 404);
      if (ctx.limitBatches && !ctx.inScope(st.batchId)) return forbidden();
      const status = await certStatus(db, st);
      if (!status.courseCompleted) return err('Mark the course as completed first');
      if (!status.feesPaid) return err('All fees must be fully paid before issuing the certificate');
      const now = new Date().toISOString();
      const existing = await db.collection('certificates').findOne({ studentId });
      if (existing) {
        await db.collection('certificates').updateOne({ id: existing.id }, { $set: { certificateName: status.certificateName, pronoun: status.pronoun, course: status.course, batchName: status.batchName, updatedAt: now, updatedBy: ctx.me.name } });
      } else {
        const count = await db.collection('certificates').countDocuments({});
        await db.collection('certificates').insertOne({
          id: uuidv4(), certificateNo: `ZTS-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`,
          studentId, studentName: st.name, certificateName: status.certificateName, pronoun: status.pronoun,
          course: status.course, batchId: st.batchId || null, batchName: status.batchName,
          issuedAt: now, issuedBy: ctx.me.id, issuedByName: ctx.me.name, issuedByRole: ctx.me.role,
        });
      }
      const cert = await db.collection('certificates').findOne({ studentId }, { projection: { _id: 0 } });
      await safeNotify(() => notify(db, [studentId], { type: 'certificate', title: 'Your certificate is ready 🎓', body: `${cert.course || 'Course'} · download it from My Certificate`, page: 'certificates', refId: cert.id, actor: ctx.me, key: `cert:${cert.id}:${cert.updatedAt || cert.issuedAt}` }));
      return ok({ certificate: cert });
    }

    if (route === 'students') {
      if (!can('students.manage')) return forbidden();
      const body = await request.json();
      if (ctx.limitBatches && !ctx.inScope(body.batchId)) return err('You can only add students to your own batches', 403);
      const { firstName, lastName, email, phone, dob, gender, aadhaar, address, city, state, pincode, parentName, parentPhone, parentOccupation, source, course, batchId, installmentCount = 3, folderId, password = 'student@123', totalAmount: manualTotal } = body;
      if (!firstName || !lastName || !email || !course) return err('Missing required fields');
      const existing = await db.collection('users').findOne({ email });
      if (existing) return err('Email already exists');
      const batch = batchId ? await db.collection('batches').findOne({ id: batchId }) : null;
      const now = new Date().toISOString();
      const user = {
        id: uuidv4(), name: `${firstName} ${lastName}`, firstName, lastName, email,
        password: await hashPassword(password), plainPassword: password,
        role: 'student', phone, dob, gender, aadhaar, address, city, state, pincode,
        parentName, parentPhone, parentOccupation, source, course,
        batchId: batch?.id || null, batchName: batch?.name || null,
        mentorId: batch?.facultyId || null, mentorName: batch?.facultyName || null,
        folderId: folderId || null,
        certificateName: String(body.certificateName || `${firstName} ${lastName}`).trim().toUpperCase(),
        pronoun: body.pronoun === 'she' || body.pronoun === 'he' ? body.pronoun : (String(gender || '').toLowerCase() === 'female' ? 'she' : 'he'),
        enrollmentDate: now, xp: 0, avatar: '', createdAt: now,
      };
      await db.collection('users').insertOne(user);

      const feesMap = await getCourseFees(db);
      const useManual = (can('finance.view') || can('finance.collect')) && manualTotal !== undefined && manualTotal !== null && manualTotal !== '' && Number(manualTotal) > 0;
      const totalAmount = useManual ? Number(manualTotal) : (feesMap[course] || 30000);
      const installments = buildInstallments(totalAmount, installmentCount);
      const fee = {
        id: uuidv4(), studentId: user.id, studentName: user.name, studentEmail: user.email,
        course, batchId: batch?.id || null, batchName: batch?.name || null,
        totalAmount, paidAmount: 0, pendingAmount: totalAmount,
        planType: installmentCount === 1 ? 'full' : 'installment',
        installmentCount: Number(installmentCount),
        status: 'pending', dueDate: installments[installments.length - 1].dueDate,
        installments, createdAt: now,
      };
      await db.collection('fees').insertOne(fee);
      const { password: _p, _id, ...safe } = user;
      return ok({ student: safe, fee: { ...fee, _id: undefined } });
    }

    if (route === 'faculty') {
      if (!can('faculty.manage')) return forbidden();
      const body = await request.json();
      const { name, email, password = 'faculty@123', specialization = '', phone = '', commissionPercent = 0 } = body;
      const existing = await db.collection('users').findOne({ email });
      if (existing) return err('Email already exists');
      const user = { id: uuidv4(), name, email, password: await hashPassword(password), plainPassword: password, role: 'faculty', phone, specialization, commissionPercent: Number(commissionPercent) || 0, rating: 5.0, xp: 0, createdAt: new Date().toISOString() };
      await db.collection('users').insertOne(user);
      const { password: _p, _id, ...safe } = user;
      return ok({ faculty: safe });
    }

    if (route === 'batches') {
      if (!can('batches.manage')) return forbidden();
      const body = await request.json();
      if (ctx.limitBatches) body.facultyId = ctx.me.id; // scoped users can only create batches for themselves
      if (body.facultyId) { const f = await db.collection('users').findOne({ id: body.facultyId }); if (f) body.facultyName = f.name; }
      const batch = { id: uuidv4(), createdAt: new Date().toISOString(), ...body };
      await db.collection('batches').insertOne(batch);
      const { _id, ...safe } = batch;
      return ok({ batch: safe });
    }

    if (route === 'fees') {
      if (!can('finance.collect')) return forbidden();
      const me = ctx.me;
      const body = await request.json();
      const { studentId, totalAmount, installmentCount = 3, customInstallments, initialPayment } = body;
      const student = await db.collection('users').findOne({ id: studentId });
      if (!student) return err('Student not found');
      let insts;
      if (Array.isArray(customInstallments) && customInstallments.length) {
        insts = customInstallments.map((ci, i) => ({ amount: Number(ci.amount) || 0, dueDate: ci.dueDate, label: ci.label || `Installment ${i+1}`, paid: false, paidDate: null }));
      } else {
        insts = buildInstallments(Number(totalAmount), installmentCount);
      }
      const actualTotal = insts.reduce((a, i) => a + i.amount, 0);
      const fee = {
        id: uuidv4(), studentId, studentName: student.name, studentEmail: student.email,
        studentPhone: student.phone || '',
        course: student.course, batchId: student.batchId, batchName: student.batchName,
        totalAmount: actualTotal, paidAmount: 0, pendingAmount: actualTotal,
        planType: insts.length === 1 ? 'full' : 'installment',
        installmentCount: insts.length,
        status: 'pending', dueDate: insts[insts.length - 1].dueDate,
        installments: insts, createdAt: new Date().toISOString(),
      };

      // OPTIONAL: record initial payment right away
      let initialReceipts = [];
      if (initialPayment && Number(initialPayment.amount) > 0) {
        const { amount, mode = 'cash', note = '', referenceNo = '', bankName = '' } = initialPayment;
        if (!String(note || '').trim()) return err('Note is required for the payment');
        let remaining = Number(amount);
        for (let i = 0; i < fee.installments.length && remaining > 0; i++) {
          const inst = fee.installments[i];
          if (inst.paid) continue;
          if (remaining >= inst.amount) {
            inst.paid = true;
            inst.paidDate = todayIST();
            inst.method = mode;
            remaining -= inst.amount;
            const receiptNo = 'ZTS-' + (Date.now() + i).toString().slice(-8);
            initialReceipts.push({ receiptNo, amount: inst.amount, installmentLabel: inst.label });
            await db.collection('payments').insertOne({
              id: uuidv4(),
              feeId: fee.id, studentId: fee.studentId, studentName: fee.studentName,
              studentPhone: fee.studentPhone || '', course: fee.course, batchName: fee.batchName || '',
              amount: inst.amount, method: mode, note, referenceNo, bankName,
              receiptNo, installmentIndex: i, installmentLabel: inst.label,
              createdBy: me?.id || null, createdByName: me?.name || 'Admin',
              paidAt: new Date().toISOString(),
            });
          } else {
            // Partial payment on this installment: split it into paid + remaining
            const paidPart = { amount: remaining, dueDate: inst.dueDate, label: inst.label + ' (partial)', paid: true, paidDate: todayIST(), method: mode };
            const remainingPart = { amount: inst.amount - remaining, dueDate: inst.dueDate, label: inst.label + ' (balance)', paid: false, paidDate: null };
            const receiptNo = 'ZTS-' + (Date.now() + i).toString().slice(-8);
            initialReceipts.push({ receiptNo, amount: paidPart.amount, installmentLabel: paidPart.label });
            fee.installments.splice(i, 1, paidPart, remainingPart);
            await db.collection('payments').insertOne({
              id: uuidv4(),
              feeId: fee.id, studentId: fee.studentId, studentName: fee.studentName,
              studentPhone: fee.studentPhone || '', course: fee.course, batchName: fee.batchName || '',
              amount: paidPart.amount, method: mode, note, referenceNo, bankName,
              receiptNo, installmentIndex: i, installmentLabel: paidPart.label,
              createdBy: me?.id || null, createdByName: me?.name || 'Admin',
              paidAt: new Date().toISOString(),
            });
            remaining = 0;
          }
        }
        const recomputed = recomputeFee(fee);
        fee.installments = recomputed.installments;
        fee.paidAmount = recomputed.paidAmount;
        fee.pendingAmount = recomputed.pendingAmount;
        fee.status = recomputed.status;
        fee.installmentCount = fee.installments.length;
      }

      await db.collection('fees').insertOne(fee);
      const { _id, ...safe } = fee;
      await safeNotify(() => notify(db, [studentId], { type: 'fee', title: initialReceipts.length ? `Payment received: ${inr(initialReceipts.reduce((a, r) => a + r.amount, 0))}` : 'Your fee plan is ready', body: `${fee.course} · total ${inr(fee.totalAmount)} · ${fee.installments.length} installment(s)`, page: 'fees', refId: fee.id, actor: ctx.me }));
      return ok({ fee: safe, initialReceipts });
    }

    if (route === 'fees/pay-installment') {
      if (!can('finance.collect')) return forbidden();
      const me = ctx.me;
      const { feeId, installmentIndex, method = 'cash', note: rawNote = '', referenceNo = '', bankName = '' } = await request.json();
      const note = String(rawNote || '').trim();
      if (!note) return err('Note is required for the payment');
      const fee = await db.collection('fees').findOne({ id: feeId });
      if (!fee) return err('Fee not found', 404);
      if (!fee.installments?.[installmentIndex]) return err('Invalid installment');
      if (fee.installments[installmentIndex].paid) return err('Already paid');
      fee.installments[installmentIndex].paid = true;
      fee.installments[installmentIndex].paidDate = todayIST();
      fee.installments[installmentIndex].method = method;
      const updated = recomputeFee(fee);
      await db.collection('fees').updateOne({ id: feeId }, { $set: { installments: updated.installments, paidAmount: updated.paidAmount, pendingAmount: updated.pendingAmount, status: updated.status } });
      const receiptNo = 'ZTS-' + Date.now().toString().slice(-8);
      await db.collection('payments').insertOne({
        id: uuidv4(),
        feeId, studentId: fee.studentId, studentName: fee.studentName,
        studentPhone: fee.studentPhone || '',
        course: fee.course, batchName: fee.batchName || '',
        amount: fee.installments[installmentIndex].amount,
        method, // cash | upi | bank_transfer | card
        note, referenceNo, bankName,
        receiptNo,
        installmentIndex,
        installmentLabel: fee.installments[installmentIndex].label,
        createdBy: me?.id || null,
        createdByName: me?.name || 'Admin',
        paidAt: new Date().toISOString(),
      });
      await safeNotify(() => notify(db, [fee.studentId], { type: 'fee', title: `Payment received: ${inr(fee.installments[installmentIndex].amount)}`, body: `${fee.installments[installmentIndex].label} · receipt ${receiptNo} · pending ${inr(updated.pendingAmount)}`, page: 'fees', refId: feeId, actor: me }));
      return ok({ success: true, receiptNo, fee: { ...updated, _id: undefined } });
    }

    // ONE-TIME FIX (Super Admin only): fee schedules created with the old hard-coded 2025-06-15 start date.
    // Any 2025 due date that is earlier than the fee's created date is treated as a placeholder:
    //  - first installment -> the fee's created date (India time)
    //  - same date as the previous installment (paid/balance split) -> same new date as that one
    //  - otherwise -> previous installment's date + 1 month
    // Dates that were already set correctly are kept. The original schedule is saved in installmentsBeforeDateFix.
    // Body: { apply: false } = preview only, { apply: true } = save changes.
    if (route === 'admin/fix-fee-dates') {
      if (!ctx.isSuper) return forbidden();
      const { apply = false } = await request.json().catch(() => ({}));
      const addMonths = (ymd, k) => {
        const [y, m, d] = ymd.split('-').map(Number);
        const t = new Date(Date.UTC(y, m - 1 + k, 1));
        const lastDay = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
        t.setUTCDate(Math.min(d, lastDay));
        return t.toISOString().slice(0, 10);
      };
      const toIST = (iso) => new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const fees = await db.collection('fees').find({}).toArray();
      const fixed = [];
      for (const fee of fees) {
        const insts = fee.installments || [];
        const created = fee.createdAt ? toIST(fee.createdAt) : todayIST();
        const isPlaceholder = (dd) => typeof dd === 'string' && dd.startsWith('2025-') && dd < created;
        if (!insts.some(i => isPlaceholder(i.dueDate))) continue;
        let prevOrig = null, prevNew = null;
        const newInsts = insts.map((inst, idx) => {
          let nd = inst.dueDate;
          if (isPlaceholder(inst.dueDate)) {
            if (idx > 0 && inst.dueDate === prevOrig) nd = prevNew;
            else if (idx === 0 || !prevNew) nd = created;
            else nd = addMonths(prevNew, 1);
          }
          prevOrig = inst.dueDate; prevNew = nd;
          return { ...inst, dueDate: nd };
        });
        fixed.push({ studentName: fee.studentName, before: insts.map(i => i.dueDate), after: newInsts.map(i => i.dueDate) });
        if (apply) await db.collection('fees').updateOne({ id: fee.id }, { $set: { installments: newInsts, dueDate: newInsts[newInsts.length - 1].dueDate, installmentsBeforeDateFix: insts, updatedAt: new Date().toISOString() } });
      }
      return ok({ applied: !!apply, totalFees: fees.length, fixedCount: fixed.length, fixed });
    }

    // CREATE EXPENSE (Super Admin only)
    if (route === 'expenses') {
      if (!ctx.isSuper) return forbidden();
      const me = ctx.me;
      const { category, amount, description = '', date, paidTo = '', paymentMode = 'cash' } = await request.json();
      if (!category || amount === undefined || amount === null || amount === '') return err('Category and amount required');
      const amt = Number(amount);
      if (!(amt > 0)) return err('Amount must be greater than 0');
      const expense = {
        id: uuidv4(),
        category, amount: amt, description,
        date: date || new Date().toISOString().slice(0, 10),
        paidTo, paymentMode,
        createdBy: me.id, createdByName: me.name,
        createdAt: new Date().toISOString(),
      };
      await db.collection('expenses').insertOne(expense);
      const { _id, ...safe } = expense;
      return ok({ expense: safe });
    }

    // COMMUNITY
    if (route === 'community/posts') {
      if (!can('community.view')) return forbidden();
      const me = ctx.me;
      const reqBody = await request.json();
      const { title, body: content, type = 'discussion', tag = 'General' } = reqBody;
      let batchId = reqBody.batchId || null;
      const groupId = reqBody.groupId || null;
      if (!String(title || '').trim() && !String(content || '').trim()) return err('Write something first');
      if (groupId) {
        const g = await db.collection('groups').findOne({ id: groupId });
        if (!groupVisible(ctx, g)) return forbidden();
        if (g.onlyAdminsPost && !canManageGroup(ctx, g) && me.role === 'student') return err('Only group admins can post in this group', 403);
        batchId = null;
      } else if (batchId && !ctx.inScope(batchId)) return forbidden();
      const attachments = await cleanAttachments(db, ctx, reqBody.attachments);
      const post = { id: uuidv4(), authorId: me.id, authorName: me.name, authorRole: me.role, batchId, groupId, title: title || '', body: content || '', type, tag, attachments, likes: [], likesCount: 0, createdAt: new Date().toISOString() };
      await db.collection('posts').insertOne(post);
      await awardXP(db, me.id, type === 'question' ? 'question' : 'post');
      const { _id, ...safe } = post;
      await safeNotify(async () => {
        let ids, where;
        if (groupId) { const g = await db.collection('groups').findOne({ id: groupId }); ids = await groupAudience(db, g); where = `${g?.emoji || ''} ${g?.name || 'group'}`.trim(); }
        else if (batchId) { ids = [...(await studentsOfBatches(db, [batchId])), ...(await staffOfBatch(db, batchId))]; where = (await db.collection('batches').findOne({ id: batchId }))?.name || 'your batch'; }
        else { ids = await allUsers(db); where = 'Community'; }
        const label = { question: 'asked a question', showcase: 'shared their work', announcement: 'posted an announcement' }[type] || 'posted';
        await notify(db, ids, { type: 'post', title: `${me.name} ${label} in ${where}`, body: short(title || content, 140), page: 'community', refId: post.id, actor: me });
      });
      return ok({ post: safe });
    }

    if (p[0] === 'community' && p[1] === 'posts' && p[2] && p[3] === 'like') {
      const me = ctx.me;
      const post = await db.collection('posts').findOne({ id: p[2] });
      if (!post) return err('Not found', 404);
      if (!(await postVisible(db, ctx, post))) return forbidden();
      const likes = post.likes || [];
      const idx = likes.indexOf(me.id);
      if (idx > -1) likes.splice(idx, 1);
      else { likes.push(me.id); await awardXP(db, post.authorId, 'like_received'); }
      await db.collection('posts').updateOne({ id: p[2] }, { $set: { likes, likesCount: likes.length } });
      return ok({ liked: idx === -1, likesCount: likes.length });
    }

    if (p[0] === 'community' && p[1] === 'posts' && p[2] && p[3] === 'comments') {
      const me = ctx.me;
      const { body: content } = await request.json();
      const post = await db.collection('posts').findOne({ id: p[2] });
      if (!post) return err('Not found', 404);
      if (!(await postVisible(db, ctx, post))) return forbidden();
      const comment = { id: uuidv4(), postId: p[2], authorId: me.id, authorName: me.name, authorRole: me.role, body: content, createdAt: new Date().toISOString() };
      await db.collection('comments').insertOne(comment);
      if (post?.type === 'question' && me.id !== post.authorId) await awardXP(db, me.id, 'answer');
      else await awardXP(db, me.id, 'comment');
      const { _id, ...safe } = comment;
      await safeNotify(async () => {
        const others = (await db.collection('comments').find({ postId: p[2] }, { projection: { authorId: 1 } }).toArray()).map(c => c.authorId);
        await notify(db, [post.authorId], { type: 'comment', title: `${me.name} ${post.type === 'question' ? 'answered your question' : 'commented on your post'}`, body: short(content, 140), page: 'community', refId: post.id, actor: me });
        await notify(db, others.filter(id => id !== post.authorId), { type: 'comment', title: `${me.name} also replied on "${short(post.title || post.body, 50)}"`, body: short(content, 140), page: 'community', refId: post.id, actor: me });
      });
      return ok({ comment: safe });
    }

    // LMS
    if (route === 'lms/modules') {
      if (!can('lms.manage')) return forbidden();
      const body = await request.json();
      const module = { id: uuidv4(), courseId: body.courseId, title: body.title, order: body.order || 0, createdAt: new Date().toISOString() };
      await db.collection('modules').insertOne(module);
      const { _id, ...safe } = module;
      return ok({ module: safe });
    }

    if (route === 'lms/lessons') {
      if (!can('lms.manage')) return forbidden();
      const body = await request.json();
      const lesson = { id: uuidv4(), moduleId: body.moduleId, courseId: body.courseId, title: body.title, type: body.type || 'video', contentUrl: body.contentUrl || '', description: body.description || '', duration: body.duration || '', order: body.order || 0, createdAt: new Date().toISOString() };
      await db.collection('lessons').insertOne(lesson);
      const { _id, ...safe } = lesson;
      await safeNotify(async () => {
        const c = await db.collection('courses').findOne({ id: lesson.courseId });
        if (c) await notify(db, await studentsOfCourse(db, c.name), { type: 'lesson', title: `New lesson: ${short(lesson.title, 70)}`, body: `${c.name}${lesson.duration ? ` · ${lesson.duration}` : ''}`, page: 'lms', refId: lesson.id, actor: ctx.me });
      });
      return ok({ lesson: safe });
    }

    if (route === 'lms/complete') {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const { lessonId, courseId } = await request.json();
      const existing = await db.collection('lessonProgress').findOne({ studentId: me.id, lessonId });
      if (!existing) {
        await db.collection('lessonProgress').insertOne({ id: uuidv4(), studentId: me.id, lessonId, courseId, completedAt: new Date().toISOString() });
        await awardXP(db, me.id, 'lesson_complete');
      }
      return ok({ success: true });
    }

    // ASSIGNMENTS
    if (route === 'assignments') {
      if (!can('assignments.manage')) return forbidden();
      const me = ctx.me;
      const body = await request.json();
      if (!ctx.inScope(body.batchId)) return err('You can only create assignments for your own batches', 403);
      if (!String(body.title || '').trim() || !body.batchId) return err('Title and batch required');
      const batch = await db.collection('batches').findOne({ id: body.batchId });
      const a = {
        id: uuidv4(), title: String(body.title).trim(), description: body.description || '', instructions: body.instructions || '',
        batchId: body.batchId, batchName: batch?.name || body.batchName || '',
        dueDate: body.dueDate || '', dueTime: body.dueTime || '', maxScore: Number(body.maxScore) || 100,
        submissionType: ['file', 'link', 'both'].includes(body.submissionType) ? body.submissionType : 'both',
        allowLate: body.allowLate !== false,
        attachments: await cleanAttachments(db, ctx, body.attachments), links: cleanLinks(body.links),
        createdBy: me.id, createdByName: me.name, createdAt: new Date().toISOString(),
      };
      await db.collection('assignments').insertOne(a);
      const { _id, ...safe } = a;
      await safeNotify(async () => notify(db, await studentsOfBatches(db, [a.batchId]), { type: 'assignment', title: `New assignment: ${short(a.title, 70)}`, body: `${a.dueDate ? `Due ${a.dueDate}${a.dueTime ? ' ' + a.dueTime : ''} · ` : ''}${a.maxScore} points · by ${me.name}`, page: 'assignments', refId: a.id, actor: me }));
      return ok({ assignment: safe });
    }

    // Take an assignment back from the students (assigned by mistake). It can be assigned again later; submissions are kept.
    if (route === 'guide/unassign') {
      if (!can('assignments.manage')) return forbidden();
      const body = await request.json().catch(() => ({}));
      const asg = await db.collection('assignments').findOne({ id: String(body.assignmentId || '') });
      if (!asg || !ctx.inScope(asg.batchId)) return err('Assignment not found', 404);
      if (!asg.guideCode) return err('Only Activity Guide assignments can be taken back. Use Delete for this one.');
      await db.collection('assignments').updateOne({ id: asg.id }, { $set: { hidden: true, hiddenAt: new Date().toISOString(), hiddenBy: ctx.me.name } });
      const kept = await db.collection('submissions').countDocuments({ assignmentId: asg.id });
      return ok({ success: true, submissionsKept: kept });
    }

    // One button: put guide assignments / weekly challenges into a batch with the full brief
    if (route === 'guide/assign') {
      if (!can('assignments.manage')) return forbidden();
      const me = ctx.me;
      const body = await request.json();
      if (!body.batchId) return err('Choose a batch');
      if (!ctx.inScope(body.batchId)) return err('You can only assign to your own batches', 403);
      const batch = await db.collection('batches').findOne({ id: body.batchId });
      if (!batch) return err('Batch not found', 404);
      const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
      if (!items.length) return err('Choose at least one assignment');
      const all = new Map(guideItems().map(g => [g.code, g]));
      const created = [], skipped = [];
      for (const it of items) {
        const g = all.get(String(it.code || ''));
        if (!g) { skipped.push({ code: it.code, reason: 'Not in the guide' }); continue; }
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(it.dueDate || '')) ? it.dueDate : '';
        const dueTime = /^\d{2}:\d{2}$/.test(String(it.dueTime || '')) ? it.dueTime : '21:00';
        if (!dueDate) { skipped.push({ code: g.code, reason: 'Due date missing' }); continue; }
        const prev = await db.collection('assignments').findOne({ guideCode: g.code, batchId: batch.id });
        if (prev && !prev.hidden) { skipped.push({ code: g.code, reason: 'Already assigned to this batch' }); continue; }
        if (prev) {
          // Assigned again after it was taken back: the same assignment returns, with any work students had already sent
          await db.collection('assignments').updateOne({ id: prev.id }, { $set: { hidden: false, dueDate, dueTime, reassignedAt: new Date().toISOString(), reassignedBy: me.name } });
          const { _id, ...safe } = { ...prev, hidden: false, dueDate, dueTime }; created.push(safe); continue;
        }
        const a = newGuideAssignment(g, batch, dueDate, dueTime, me);
        await db.collection('assignments').insertOne(a);
        const { _id, ...safe } = a; created.push(safe);
      }
      if (created.length) {
        const first = created[0];
        await safeNotify(async () => notify(db, await studentsOfBatches(db, [batch.id]), created.length === 1
          ? { type: 'assignment', title: `New ${first.brief.kind === 'challenge' ? 'challenge' : 'assignment'}: ${short(first.title, 70)}`, body: `Due ${first.dueDate} ${first.dueTime} · ${first.maxScore} points · by ${me.name}`, page: 'assignments', refId: first.id, actor: me }
          : { type: 'assignment', title: `${created.length} new assignments`, body: `${short(created.map(c => c.guideCode).join(', '), 120)} · by ${me.name}`, page: 'assignments', refId: first.id, actor: me }));
      }
      return ok({ created, skipped });
    }

    // Autosave of an assignment form while the student works
    if (p[0] === 'assignments' && p[1] && p[2] === 'draft') {
      const me = ctx.me;
      const asg = await db.collection('assignments').findOne({ id: p[1] });
      if (!asg) return err('Assignment not found', 404);
      if (me.role !== 'student' || asg.batchId !== me.batchId) return forbidden();
      if (!asg.guideCode || !formFor(asg.guideCode)) return err('This assignment has no form');
      if (asg.hidden) return err('Your faculty has taken this assignment back', 410);
      const body = await request.json().catch(() => ({}));
      const c = await cleanFormPayload(db, ctx, asg.guideCode, body.answers);
      const now = new Date().toISOString();
      await db.collection('drafts').updateOne({ assignmentId: asg.id, studentId: me.id }, { $set: { assignmentId: asg.id, studentId: me.id, answers: c.answers, files: c.files, updatedAt: now } }, { upsert: true });
      return ok({ savedAt: now });
    }

    if (p[0] === 'assignments' && p[1] && p[2] === 'submit') {
      const me = ctx.me;
      const asg = await db.collection('assignments').findOne({ id: p[1] });
      if (!asg) return err('Assignment not found', 404);
      if (me.role === 'student' && asg.batchId !== me.batchId) return forbidden();
      if (asg.hidden) return err('Your faculty has taken this assignment back', 410);
      const sb = await request.json();
      let formAnswers = null, formChecks = null, formFiles = [];
      if (asg.guideCode && formFor(asg.guideCode) && sb.answers) {
        const c = await cleanFormPayload(db, ctx, asg.guideCode, sb.answers);
        const { missing, checks } = checkAnswers(asg.guideCode, c.answers);
        if (missing.length) return err(`Fill these first: ${missing.join(', ')}`);
        formAnswers = c.answers; formChecks = checks; formFiles = c.files;
      }
      const files = [...(await cleanAttachments(db, ctx, sb.files)), ...formFiles];
      const links = cleanLinks([...(Array.isArray(sb.links) ? sb.links : []), ...(sb.fileUrl ? [sb.fileUrl] : [])]);
      const notes = String(sb.notes || '').slice(0, 5000);
      if (!formAnswers && !files.length && !links.length && !notes.trim()) return err('Attach a file, add a link or write your answer');
      const deadline = asg.dueDate ? new Date(`${asg.dueDate}T${asg.dueTime || '23:59'}:00+05:30`) : null;
      const late = !!deadline && !isNaN(deadline) && Date.now() > deadline.getTime();
      const lateHours = late ? Math.round((Date.now() - deadline.getTime()) / 36e5 * 10) / 10 : 0;
      if (late && asg.allowLate === false) return err('The deadline has passed — late submissions are closed for this assignment');
      const fileUrl = links[0]?.url || '';
      const existing = await db.collection('submissions').findOne({ assignmentId: p[1], studentId: me.id });
      const now = new Date().toISOString();
      if (existing) {
        const redo = existing.redo || (existing.grade !== null && existing.grade !== undefined);
        await db.collection('submissions').updateOne({ id: existing.id }, { $set: { files, links, fileUrl, notes, late, lateHours, submittedAt: now, grade: null, feedback: '', gradedAt: null, gradedBy: '', resubmitted: true, redo, ai: aiEnabled() ? { status: 'queued', queuedAt: now } : { status: 'off' }, ...(formAnswers ? { answers: formAnswers, checks: formChecks } : {}), ...(redo && existing.grade !== null && existing.grade !== undefined ? { previousGrade: existing.grade } : {}) }, $inc: { attempts: 1 } });
      } else {
        await db.collection('submissions').insertOne({ id: uuidv4(), assignmentId: p[1], studentId: me.id, studentName: me.name, files, links, fileUrl, notes, late, lateHours, attempts: 1, submittedAt: now, grade: null, feedback: '', ai: aiEnabled() ? { status: 'queued', queuedAt: now } : { status: 'off' }, ...(formAnswers ? { answers: formAnswers, checks: formChecks } : {}) });
        await awardXP(db, me.id, 'assignment_submit');
      }
      runAiQueue(db, true).catch(() => {});
      await safeNotify(async () => notify(db, [asg.createdBy, ...(await staffOfBatch(db, asg.batchId))], { type: 'submission', title: `${me.name} ${existing ? 'resubmitted' : 'submitted'}: ${short(asg.title, 60)}`, body: `${asg.batchName || ''}${late ? ' · late' : ''}${files.length ? ` · ${files.length} file(s)` : ''}`, page: 'assignments', refId: asg.id, actor: me }));
      return ok({ success: true });
    }

    // Faculty accept the AI check as it is: marks and feedback go to the student now
    if (p[0] === 'assignments' && (p[1] === 'ai-approve' || p[1] === 'ai-recheck')) {
      if (!can('assignments.manage')) return forbidden();
      const { submissionId } = await request.json().catch(() => ({}));
      const sub = await db.collection('submissions').findOne({ id: String(submissionId || '') });
      const asg = sub ? await db.collection('assignments').findOne({ id: sub.assignmentId }) : null;
      if (!sub || !asg || !ctx.inScope(asg.batchId)) return err('Submission not found', 404);
      if (p[1] === 'ai-recheck') {
        if (!aiEnabled()) return err('AI check is off: GEMINI_API_KEY is not set on the server');
        await db.collection('submissions').updateOne({ id: sub.id }, { $set: { ai: { status: 'queued', queuedAt: new Date().toISOString() } } });
        runAiQueue(db, true).catch(() => {});
        return ok({ success: true });
      }
      if (sub.ai?.status !== 'done') return err('The AI check is not ready yet');
      if (sub.grade !== null && sub.grade !== undefined) return err('This work already has marks');
      const done = await releaseAi(db, sub, asg, `${ctx.me.name} (approved the AI check)`);
      return done ? ok({ success: true }) : err('This work already has marks');
    }

    if (p[0] === 'assignments' && p[1] === 'grade') {
      if (!can('assignments.manage')) return forbidden();
      const { submissionId, grade, feedback, lateExcused } = await request.json();
      const sub0 = await db.collection('submissions').findOne({ id: submissionId });
      const asg0 = sub0 ? await db.collection('assignments').findOne({ id: sub0.assignmentId }) : null;
      if (!sub0 || !asg0) return err('Submission not found', 404);
      if (ctx.limitBatches && !ctx.inScope(asg0.batchId)) return forbidden();
      const set = { feedback, gradedAt: new Date().toISOString(), gradedBy: ctx.me.name };
      if (lateExcused !== undefined) { set.lateExcused = !!lateExcused; sub0.lateExcused = !!lateExcused; }
      if (grade === '' || grade === null || grade === undefined) set.grade = null;
      else {
        const raw = Math.max(0, Number(grade) || 0);
        const cap = guideCap(asg0, sub0);
        const max = Math.round((Number(asg0.maxScore) || 100) * cap.pct / 10) / 10;
        set.rawGrade = raw; set.grade = Math.min(raw, max); set.capPercent = cap.pct; set.capReason = cap.pct < 100 ? cap.why : '';
      }
      await db.collection('submissions').updateOne({ id: submissionId }, { $set: set });
      await safeNotify(async () => {
        const sub = await db.collection('submissions').findOne({ id: submissionId });
        const asg = sub ? await db.collection('assignments').findOne({ id: sub.assignmentId }) : null;
        if (sub && asg) await notify(db, [sub.studentId], { type: 'grade', title: sub.grade !== null && sub.grade !== undefined ? `Graded ${sub.grade}/${asg.maxScore}: ${short(asg.title, 60)}` : `Feedback on: ${short(asg.title, 60)}`, body: feedback ? short(feedback, 140) : `by ${ctx.me.name}`, page: 'assignments', refId: asg.id, actor: ctx.me, key: `grade:${submissionId}:${sub.grade}:${short(feedback, 40)}` });
      });
      return ok({ success: true });
    }

    // FOLDERS
    if (route === 'folders') {
      if (!can('students.manage') && !can('admissions.view')) return forbidden();
      const me = ctx.me;
      const { name, type = 'student', color = 'orange' } = await request.json();
      if (!name) return err('Name required');
      const folder = { id: uuidv4(), name, type, color, createdBy: me.id, createdAt: new Date().toISOString() };
      await db.collection('folders').insertOne(folder);
      const { _id, ...safe } = folder;
      return ok({ folder: safe });
    }

    // MESSAGES (log WhatsApp send)
    if (route === 'messages') {
      if (!can('students.view')) return forbidden();
      const me = ctx.me;
      const { studentId, phone, message, direction = 'outgoing' } = await request.json();
      const msg = { id: uuidv4(), studentId, phone, message, direction, sentBy: me.id, sentByName: me.name, createdAt: new Date().toISOString() };
      await db.collection('messages').insertOne(msg);
      const { _id, ...safe } = msg;
      return ok({ message: safe });
    }

    return err('Not found', 404);
  } catch (e) {
    console.error('POST error', e);
    return err(e.message || 'Server error', 500);
  }
}

export async function PATCH(request, { params }) {
  const p = (await params).path || [];
  const route = p.join('/');
  const db = await getDb();
  try {
    const ctx = await getCtx(db, request);
    if (!ctx) return err('Unauthorized', 401);
    const { can } = ctx;

    // UPDATE ROLE PERMISSIONS (Super Admin only)
    if (route === 'permissions') {
      if (!ctx.isSuper) return forbidden();
      const { roles = {} } = await request.json();
      const value = {};
      for (const r of CONFIGURABLE_ROLES) {
        value[r] = {};
        for (const k of ALL_PERMISSIONS) if (typeof roles?.[r]?.[k] === 'boolean') value[r][k] = roles[r][k];
      }
      await db.collection('settings').updateOne({ key: 'role_permissions' }, { $set: { key: 'role_permissions', value, updatedAt: new Date().toISOString(), updatedBy: ctx.me.id } }, { upsert: true });
      return ok({ success: true });
    }

    if (['leads'].includes(p[0]) && !can('admissions.view')) return forbidden();
    if (route === 'leads/status') {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const { id, status } = await request.json();
      const lead = await db.collection('leads').findOne({ id });
      if (!lead) return err('Lead not found', 404);
      if (me.role === 'sales_manager' && lead.assignedTo !== me.id) return err('Forbidden — not your lead', 403);
      await db.collection('leads').updateOne({ id }, { $set: { status, updatedAt: new Date().toISOString() } });
      return ok({ success: true });
    }

    // LOG A FOLLOWUP (call outcome) & optionally snooze
    if (route === 'leads/log-followup') {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const { id, outcome, notes = '', nextFollowupDate } = await request.json();
      const lead = await db.collection('leads').findOne({ id });
      if (!lead) return err('Lead not found', 404);
      if (me.role === 'sales_manager' && lead.assignedTo !== me.id) return err('Forbidden — not your lead', 403);
      const entry = { id: uuidv4(), outcome, notes, by: me.id, byName: me.name, at: new Date().toISOString() };
      const patch = { $push: { followupHistory: entry }, $set: { lastFollowup: entry, updatedAt: new Date().toISOString() } };
      if (nextFollowupDate) patch.$set.followupDate = nextFollowupDate;
      await db.collection('leads').updateOne({ id }, patch);
      return ok({ success: true, entry });
    }
    if (p[0] === 'leads' && p[1]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const lead = await db.collection('leads').findOne({ id: p[1] });
      if (!lead) return err('Lead not found', 404);
      if (me.role === 'sales_manager' && lead.assignedTo !== me.id) return err('Forbidden — not your lead', 403);
      const body = await request.json();
      // If reassigning, lookup name
      if (body.assignedTo !== undefined) {
        if (me.role === 'sales_manager') return err('Only admin can reassign leads', 403);
        if (!body.assignedTo || body.assignedTo === 'none') { body.assignedTo = null; body.assignedToName = null; }
        else { const sm = await db.collection('users').findOne({ id: body.assignedTo }); body.assignedToName = sm?.name || null; }
      }
      await db.collection('leads').updateOne({ id: p[1] }, { $set: { ...body, updatedAt: new Date().toISOString() } });
      return ok({ success: true });
    }
    // EDIT FACULTY (name, email, phone, specialization, commission, optional new password)
    if (p[0] === 'faculty' && p[1]) {
      if (!can('faculty.manage')) return forbidden();
      const fac = await db.collection('users').findOne({ id: p[1], role: 'faculty' });
      if (!fac) return err('Faculty not found', 404);
      const body = await request.json();
      const update = { updatedAt: new Date().toISOString() };
      if (typeof body.name === 'string' && body.name.trim()) update.name = body.name.trim();
      if (typeof body.email === 'string' && body.email.trim() && body.email.trim() !== fac.email) {
        const taken = await db.collection('users').findOne({ email: body.email.trim() });
        if (taken && taken.id !== fac.id) return err('Email already exists');
        update.email = body.email.trim();
      }
      if (body.phone !== undefined) update.phone = String(body.phone || '');
      if (body.specialization !== undefined) update.specialization = String(body.specialization || '');
      if (body.commissionPercent !== undefined) update.commissionPercent = Number(body.commissionPercent) || 0;
      if (body.password) { update.password = await hashPassword(body.password); update.plainPassword = body.password; }
      await db.collection('users').updateOne({ id: fac.id }, { $set: update, ...(body.password ? { $inc: { tokenVersion: 1 } } : {}) });
      if (update.name && update.name !== fac.name) {
        await db.collection('batches').updateMany({ facultyId: fac.id }, { $set: { facultyName: update.name } });
        await db.collection('users').updateMany({ role: 'student', mentorId: fac.id }, { $set: { mentorName: update.name } });
      }
      const fresh = await db.collection('users').findOne({ id: fac.id }, { projection: { _id: 0, password: 0 } });
      if (!ctx.isSuper && fresh) delete fresh.plainPassword;
      return ok({ faculty: fresh });
    }
    if (p[0] === 'users' && p[1]) {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      const body = await request.json();
      // Per-user permission overrides: { perm: true | false }, missing key = follow role default
      if (body.permOverrides !== undefined) {
        const clean = {};
        for (const k of ALL_PERMISSIONS) if (typeof body.permOverrides?.[k] === 'boolean') clean[k] = body.permOverrides[k];
        body.permOverrides = clean;
      }
      delete body.tokenVersion; delete body.id;
      const update = { ...body, updatedAt: new Date().toISOString() };
      const ops = { $set: update };
      if (body.password) { update.password = await hashPassword(body.password); update.plainPassword = body.password; ops.$inc = { tokenVersion: 1 }; }
      if (body.disabled === true || body.role) ops.$inc = { tokenVersion: 1 };
      await db.collection('users').updateOne({ id: p[1] }, ops);
      return ok({ success: true });
    }
    if (p[0] === 'students' && p[1]) {
      if (!can('students.manage')) return forbidden();
      const body = await request.json();
      delete body.role; delete body.permOverrides; delete body.totalAmount; delete body.installmentCount;
      if (ctx.limitBatches) {
        const st = await db.collection('users').findOne({ id: p[1], role: 'student' });
        if (!st || !ctx.inScope(st.batchId)) return forbidden();
        if (Object.prototype.hasOwnProperty.call(body, 'batchId') && body.batchId && body.batchId !== 'none' && !ctx.inScope(body.batchId)) return forbidden();
      }
      if (body.firstName || body.lastName) body.name = `${body.firstName || ''} ${body.lastName || ''}`.trim();
      // Clear-batch sentinel: '', null, 'none' etc. all mean "unassign"
      let batchChange = null;
      if (Object.prototype.hasOwnProperty.call(body, 'batchId')) {
        if (!body.batchId || body.batchId === 'none' || body.batchId === 'null') {
          body.batchId = null; body.batchName = null; body.mentorId = null; body.mentorName = null;
          batchChange = { batchId: null, batchName: null };
        } else {
          const b = await db.collection('batches').findOne({ id: body.batchId });
          if (b) { body.batchName = b.name; body.mentorId = b.facultyId; body.mentorName = b.facultyName; batchChange = { batchId: b.id, batchName: b.name }; }
        }
      }
      delete body.tokenVersion; delete body.id; delete body.disabled;
      const pwChanged = !!body.password;
      if (body.password) { body.plainPassword = body.password; body.password = await hashPassword(body.password); } else { delete body.password; }
      await db.collection('users').updateOne({ id: p[1], role: 'student' }, { $set: { ...body, updatedAt: new Date().toISOString() }, ...(pwChanged ? { $inc: { tokenVersion: 1 } } : {}) });

      // Propagate changes to related collections so Fees & Finance / Payment History reflect the transfer
      const feePatch = {};
      if (body.name !== undefined) feePatch.studentName = body.name;
      if (body.phone !== undefined) feePatch.studentPhone = body.phone;
      if (body.email !== undefined) feePatch.studentEmail = body.email;
      if (body.course !== undefined) feePatch.course = body.course;
      if (batchChange) { feePatch.batchId = batchChange.batchId; feePatch.batchName = batchChange.batchName; }
      if (Object.keys(feePatch).length) {
        await db.collection('fees').updateMany({ studentId: p[1] }, { $set: feePatch });
        // Also update ALL related payment history records
        const paymentPatch = {};
        if (body.name !== undefined) paymentPatch.studentName = body.name;
        if (body.phone !== undefined) paymentPatch.studentPhone = body.phone;
        if (body.course !== undefined) paymentPatch.course = body.course;
        if (batchChange) paymentPatch.batchName = batchChange.batchName;
        if (Object.keys(paymentPatch).length) {
          await db.collection('payments').updateMany({ studentId: p[1] }, { $set: paymentPatch });
        }
      }
      return ok({ success: true, batchChange });
    }
    if (p[0] === 'batches' && p[1]) {
      if (!can('batches.manage')) return forbidden();
      if (!ctx.inScope(p[1])) return forbidden();
      const body = await request.json();
      if (ctx.limitBatches) body.facultyId = ctx.me.id;
      if (body.facultyId) { const f = await db.collection('users').findOne({ id: body.facultyId }); if (f) body.facultyName = f.name; }
      await db.collection('batches').updateOne({ id: p[1] }, { $set: { ...body, updatedAt: new Date().toISOString() } });
      return ok({ success: true });
    }
    if (p[0] === 'fees' && p[1]) {
      if (!can('finance.collect')) return forbidden();
      const body = await request.json();
      // Custom installments override
      if (Array.isArray(body.customInstallments)) {
        const fee = await db.collection('fees').findOne({ id: p[1] });
        if (fee) {
          const paidLabels = new Set((fee.installments || []).filter(i => i.paid).map(i => i.label));
          const paidByLabel = {}; (fee.installments || []).forEach(i => { if (i.paid) paidByLabel[i.label] = i; });
          const insts = body.customInstallments.map((ci, i) => {
            const p = paidByLabel[ci.label];
            return { amount: Number(ci.amount) || 0, dueDate: ci.dueDate, label: ci.label || `Installment ${i+1}`, paid: !!p, paidDate: p?.paidDate || null };
          });
          const total = insts.reduce((a, i) => a + i.amount, 0);
          const updated = recomputeFee({ ...fee, totalAmount: total, installments: insts });
          await db.collection('fees').updateOne({ id: p[1] }, { $set: { totalAmount: total, installmentCount: insts.length, planType: insts.length === 1 ? 'full' : 'installment', installments: updated.installments, paidAmount: updated.paidAmount, pendingAmount: updated.pendingAmount, status: updated.status } });
          return ok({ success: true });
        }
      }
      if (body.totalAmount || body.installmentCount) {
        const fee = await db.collection('fees').findOne({ id: p[1] });
        if (fee) {
          const total = Number(body.totalAmount || fee.totalAmount);
          const count = Number(body.installmentCount || fee.installmentCount || 3);
          const paidLabels = (fee.installments || []).filter(i => i.paid).map(i => i.label);
          // Keep the schedule anchored to the existing first due date (unless it is the old 2025 placeholder), else today
          const firstDue = fee.installments?.[0]?.dueDate;
          const anchor = firstDue && firstDue !== '2025-06-15' ? firstDue : todayIST();
          const insts = buildInstallments(total, count, anchor);
          for (const i of insts) if (paidLabels.includes(i.label)) { i.paid = true; i.paidDate = todayIST(); }
          const updated = recomputeFee({ ...fee, totalAmount: total, installmentCount: count, installments: insts });
          await db.collection('fees').updateOne({ id: p[1] }, { $set: { totalAmount: total, installmentCount: count, planType: count === 1 ? 'full' : 'installment', installments: updated.installments, paidAmount: updated.paidAmount, pendingAmount: updated.pendingAmount, status: updated.status } });
          return ok({ success: true });
        }
      }
      await db.collection('fees').updateOne({ id: p[1] }, { $set: body });
      return ok({ success: true });
    }
    // EDIT ASSIGNMENT
    if (p[0] === 'assignments' && p[1]) {
      if (!can('assignments.manage')) return forbidden();
      const asg = await db.collection('assignments').findOne({ id: p[1] });
      if (!asg || !ctx.inScope(asg.batchId)) return forbidden();
      const b = await request.json();
      const up = { updatedAt: new Date().toISOString() };
      for (const k of ['title', 'description', 'instructions', 'dueDate', 'dueTime']) if (b[k] !== undefined) up[k] = String(b[k] || '');
      if (b.maxScore !== undefined) up.maxScore = Number(b.maxScore) || 100;
      if (b.submissionType !== undefined && ['file', 'link', 'both'].includes(b.submissionType)) up.submissionType = b.submissionType;
      if (b.allowLate !== undefined) up.allowLate = !!b.allowLate;
      if (b.attachments !== undefined) up.attachments = await cleanAttachments(db, ctx, b.attachments);
      if (b.links !== undefined) up.links = cleanLinks(b.links);
      if (b.batchId && b.batchId !== asg.batchId) {
        if (!ctx.inScope(b.batchId)) return forbidden();
        const batch = await db.collection('batches').findOne({ id: b.batchId });
        up.batchId = b.batchId; up.batchName = batch?.name || '';
      }
      await db.collection('assignments').updateOne({ id: p[1] }, { $set: up });
      return ok({ success: true });
    }
    // EDIT COMMUNITY GROUP (creator or Super Admin)
    if (p[0] === 'community' && p[1] === 'groups' && p[2]) {
      const g = await db.collection('groups').findOne({ id: p[2] });
      if (!g) return err('Group not found', 404);
      if (!canManageGroup(ctx, g)) return forbidden();
      const b = await request.json();
      const up = { updatedAt: new Date().toISOString() };
      if (b.name !== undefined) { const n = String(b.name).trim(); if (!n) return err('Group name required'); up.name = n.slice(0, 80); }
      if (b.description !== undefined) up.description = String(b.description || '').slice(0, 500);
      if (b.emoji !== undefined) up.emoji = String(b.emoji || '💬').slice(0, 4);
      if (b.color !== undefined) up.color = String(b.color || 'orange').slice(0, 20);
      if (b.everyone !== undefined) up.everyone = !!b.everyone && !ctx.limitBatches;
      if (b.onlyAdminsPost !== undefined) up.onlyAdminsPost = !!b.onlyAdminsPost;
      if (Array.isArray(b.batchIds)) up.batchIds = ctx.limitBatches ? b.batchIds.filter(id => ctx.limitBatches.includes(id)) : b.batchIds.filter(Boolean);
      if (Array.isArray(b.memberIds)) up.memberIds = [...new Set(b.memberIds.filter(Boolean))];
      await db.collection('groups').updateOne({ id: p[2] }, { $set: up });
      return ok({ success: true });
    }
    // PIN / UNPIN a post (group admins)
    if (p[0] === 'community' && p[1] === 'posts' && p[2] && p[3] === 'pin') {
      const post = await db.collection('posts').findOne({ id: p[2] });
      if (!post) return err('Not found', 404);
      const g = post.groupId ? await db.collection('groups').findOne({ id: post.groupId }) : null;
      if (!(ctx.isSuper || (g && canManageGroup(ctx, g)))) return forbidden();
      await db.collection('posts').updateOne({ id: p[2] }, { $set: { pinned: !post.pinned } });
      return ok({ pinned: !post.pinned });
    }
    if (p[0] === 'courses' && p[1]) {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      const body = await request.json();
      await db.collection('courses').updateOne({ id: p[1] }, { $set: body });
      return ok({ success: true });
    }
    // UPDATE EXPENSE (Super Admin only)
    if (p[0] === 'expenses' && p[1]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      if (me.role !== 'super_admin') return err('Forbidden', 403);
      const body = await request.json();
      const patch = {};
      if (body.category !== undefined) patch.category = body.category;
      if (body.amount !== undefined) patch.amount = Number(body.amount);
      if (body.description !== undefined) patch.description = body.description;
      if (body.date !== undefined) patch.date = body.date;
      if (body.paidTo !== undefined) patch.paidTo = body.paidTo;
      if (body.paymentMode !== undefined) patch.paymentMode = body.paymentMode;
      await db.collection('expenses').updateOne({ id: p[1] }, { $set: patch });
      return ok({ success: true });
    }
    // UPDATE PAYMENT HISTORY
    if (p[0] === 'payments' && p[1]) {
      if (!can('finance.collect') || !(can('finance.view') || can('finance.payments'))) return forbidden();
      const body = await request.json();
      const patch = {};
      if (body.note !== undefined && !String(body.note || '').trim()) return err('Note is required for the payment');
      if (body.amount !== undefined && !(Number(body.amount) > 0)) return err('Enter a valid amount');
      ['amount','method','note','referenceNo','bankName','receiptNo','paidAt'].forEach(k => { if (body[k] !== undefined) patch[k] = k === 'amount' ? Number(body[k]) : body[k]; });
      patch.updatedAt = new Date().toISOString();
      await db.collection('payments').updateOne({ id: p[1] }, { $set: patch });
      // Also update the linked installment amount/method if amount/method changed
      if (patch.amount !== undefined || patch.method !== undefined || patch.paidAt !== undefined) {
        const payment = await db.collection('payments').findOne({ id: p[1] });
        if (payment?.feeId) {
          const fee = await db.collection('fees').findOne({ id: payment.feeId });
          if (fee && Number.isInteger(payment.installmentIndex) && fee.installments?.[payment.installmentIndex]) {
            if (patch.amount !== undefined) fee.installments[payment.installmentIndex].amount = patch.amount;
            if (patch.method !== undefined) fee.installments[payment.installmentIndex].method = patch.method;
            if (patch.paidAt) {
              const d = new Date(patch.paidAt);
              if (!isNaN(d)) fee.installments[payment.installmentIndex].paidDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
            }
            const recomputed = recomputeFee(fee);
            await db.collection('fees').updateOne({ id: fee.id }, { $set: { installments: recomputed.installments, paidAmount: recomputed.paidAmount, pendingAmount: recomputed.pendingAmount, status: recomputed.status } });
          }
        }
      }
      return ok({ success: true });
    }
    return err('Not found', 404);
  } catch (e) {
    console.error('PATCH error', e);
    return err(e.message || 'Server error', 500);
  }
}

export async function DELETE(request, { params }) {
  const p = (await params).path || [];
  const db = await getDb();
  try {
    const ctx = await getCtx(db, request);
    if (!ctx) return err('Unauthorized', 401);
    const { can } = ctx;
    if (p[0] === 'leads' && p[1]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const lead = await db.collection('leads').findOne({ id: p[1] });
      if (!lead) return ok({ success: true });
      if (me.role === 'sales_manager' && lead.assignedTo !== me.id) return err('Forbidden — not your lead', 403);
      await db.collection('leads').deleteOne({ id: p[1] });
      return ok({ success: true });
    }
    if (p[0] === 'users' && p[1]) {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      await db.collection('users').deleteOne({ id: p[1] });
      await db.collection('fees').deleteMany({ studentId: p[1] });
      return ok({ success: true });
    }
    if (p[0] === 'students' && p[1]) {
      if (!can('students.manage')) return forbidden();
      if (ctx.limitBatches) { const st = await db.collection('users').findOne({ id: p[1], role: 'student' }); if (!st || !ctx.inScope(st.batchId)) return forbidden(); }
      await db.collection('users').deleteOne({ id: p[1], role: 'student' }); await db.collection('fees').deleteMany({ studentId: p[1] }); return ok({ success: true });
    }
    if (p[0] === 'faculty' && p[1]) { if (!can('faculty.manage')) return forbidden(); await db.collection('users').deleteOne({ id: p[1], role: 'faculty' }); return ok({ success: true }); }
    if (p[0] === 'batches' && p[1]) { if (!can('batches.manage') || !ctx.inScope(p[1])) return forbidden(); await db.collection('batches').deleteOne({ id: p[1] }); return ok({ success: true }); }
    if (p[0] === 'fees' && p[1]) { if (!can('finance.collect')) return forbidden(); await db.collection('fees').deleteOne({ id: p[1] }); return ok({ success: true }); }
    if (p[0] === 'courses' && p[1]) {
      const me = await currentUser(request); if (!me || me.role !== 'super_admin') return err('Forbidden', 403);
      await db.collection('courses').deleteOne({ id: p[1] });
      return ok({ success: true });
    }
    if (p[0] === 'folders' && p[1]) { if (!can('students.manage') && !can('admissions.view')) return forbidden(); await db.collection('folders').deleteOne({ id: p[1] }); return ok({ success: true }); }
    if (p[0] === 'assignments' && p[1]) {
      if (!can('assignments.manage')) return forbidden();
      if (ctx.limitBatches) { const asg = await db.collection('assignments').findOne({ id: p[1] }); if (!asg || !ctx.inScope(asg.batchId)) return forbidden(); }
      await db.collection('assignments').deleteOne({ id: p[1] }); await db.collection('submissions').deleteMany({ assignmentId: p[1] }); return ok({ success: true }); }
    if (p[0] === 'lms') {
      if (!can('lms.manage')) return forbidden();
      if (p[1] === 'modules' && p[2]) { await db.collection('modules').deleteOne({ id: p[2] }); await db.collection('lessons').deleteMany({ moduleId: p[2] }); return ok({ success: true }); }
      if (p[1] === 'lessons' && p[2]) { await db.collection('lessons').deleteOne({ id: p[2] }); return ok({ success: true }); }
    }
    // FILES: Super Admin cleanup of unused uploads (not attached to anything for 24h, or test uploads)
    if (p[0] === 'files' && p[1] === 'cleanup') {
      if (!ctx.isSuper) return forbidden();
      const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const all = await db.collection('uploads.files').find({}).toArray();
      let removed = 0;
      for (const f of all) {
        const fid = String(f._id);
        const used = await db.collection('assignments').countDocuments({ 'attachments.id': fid })
          || await db.collection('submissions').countDocuments({ 'files.id': fid })
          || await db.collection('posts').countDocuments({ 'attachments.id': fid })
          || await db.collection('drafts').countDocuments({ 'files.id': fid });
        if (used) continue;
        if (f.metadata?.purpose === 'test' || String(f.metadata?.uploadedAt || f.uploadDate?.toISOString?.() || '') < cutoff) {
          await bucket(db).delete(f._id).catch(() => {}); removed++;
        }
      }
      return ok({ removed });
    }
    // FILES: delete one unused upload (uploader or Super Admin)
    if (p[0] === 'files' && p[1]) {
      if (!ObjectId.isValid(p[1])) return err('File not found', 404);
      const f = await db.collection('uploads.files').findOne({ _id: new ObjectId(p[1]) });
      if (!f) return ok({ success: true });
      if (!ctx.isSuper && f.metadata?.uploadedBy !== ctx.me.id) return forbidden();
      const used = await db.collection('assignments').countDocuments({ 'attachments.id': p[1] })
        || await db.collection('submissions').countDocuments({ 'files.id': p[1] })
        || await db.collection('posts').countDocuments({ 'attachments.id': p[1] })
        || await db.collection('drafts').countDocuments({ 'files.id': p[1] });
      if (used) return err('This file is still attached to an assignment, submission or post');
      await bucket(db).delete(f._id);
      return ok({ success: true });
    }
    if (p[0] === 'community' && p[1] === 'groups' && p[2]) {
      const g = await db.collection('groups').findOne({ id: p[2] });
      if (!g) return ok({ success: true });
      if (!canManageGroup(ctx, g)) return forbidden();
      const gPosts = await db.collection('posts').find({ groupId: g.id }, { projection: { id: 1 } }).toArray();
      await db.collection('comments').deleteMany({ postId: { $in: gPosts.map(x => x.id) } });
      await db.collection('posts').deleteMany({ groupId: g.id });
      await db.collection('groups').deleteOne({ id: g.id });
      return ok({ success: true });
    }
    if (p[0] === 'community' && p[1] === 'posts' && p[2]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      const post = await db.collection('posts').findOne({ id: p[2] });
      if (!post) return err('Not found', 404);
      const grp = post.groupId ? await db.collection('groups').findOne({ id: post.groupId }) : null;
      if (post.authorId !== me.id && me.role !== 'super_admin' && !(grp && canManageGroup(ctx, grp))) return err('Forbidden', 403);
      await db.collection('posts').deleteOne({ id: p[2] });
      await db.collection('comments').deleteMany({ postId: p[2] });
      return ok({ success: true });
    }
    if (p[0] === 'expenses' && p[1]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      if (me.role !== 'super_admin') return err('Forbidden', 403);
      await db.collection('expenses').deleteOne({ id: p[1] });
      return ok({ success: true });
    }
    // DELETE PAYMENT (Super Admin only - reverses the installment too)
    if (p[0] === 'payments' && p[1]) {
      const me = await currentUser(request); if (!me) return err('Unauthorized', 401);
      if (me.role !== 'super_admin') return err('Forbidden', 403);
      const payment = await db.collection('payments').findOne({ id: p[1] });
      if (payment?.feeId) {
        const fee = await db.collection('fees').findOne({ id: payment.feeId });
        if (fee && Number.isInteger(payment.installmentIndex) && fee.installments?.[payment.installmentIndex]) {
          fee.installments[payment.installmentIndex].paid = false;
          delete fee.installments[payment.installmentIndex].paidDate;
          delete fee.installments[payment.installmentIndex].method;
          const recomputed = recomputeFee(fee);
          await db.collection('fees').updateOne({ id: fee.id }, { $set: { installments: recomputed.installments, paidAmount: recomputed.paidAmount, pendingAmount: recomputed.pendingAmount, status: recomputed.status } });
        }
      }
      await db.collection('payments').deleteOne({ id: p[1] });
      return ok({ success: true });
    }
    return err('Not found', 404);
  } catch (e) {
    console.error('DELETE error', e);
    return err(e.message || 'Server error', 500);
  }
}
