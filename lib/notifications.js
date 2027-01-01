// Zero to Skill — notification engine
// In-app notifications (stored in MongoDB) + Web Push to phones / desktops (even when the app is closed).
// VAPID keys are generated once on the server and kept in the `settings` collection.
import webpush from 'web-push';
import { v4 as uuidv4 } from 'uuid';

let vapidCache = null;
export async function getVapid(db) {
  if (vapidCache) return vapidCache;
  let doc = await db.collection('settings').findOne({ key: 'vapid' });
  if (!doc?.value?.publicKey) {
    const keys = webpush.generateVAPIDKeys();
    // upsert only if still missing (two servers starting at once keep the first pair)
    await db.collection('settings').updateOne({ key: 'vapid' }, { $setOnInsert: { key: 'vapid', value: keys, createdAt: new Date().toISOString() } }, { upsert: true });
    doc = await db.collection('settings').findOne({ key: 'vapid' });
  }
  vapidCache = doc.value;
  webpush.setVapidDetails('mailto:info@zerotoskill.in', vapidCache.publicKey, vapidCache.privateKey);
  return vapidCache;
}

const uniq = (arr) => [...new Set((arr || []).filter(Boolean))];

// ---------- audiences ----------
export async function studentsOfBatches(db, batchIds) {
  const ids = uniq(batchIds);
  if (!ids.length) return [];
  return (await db.collection('users').find({ role: 'student', batchId: { $in: ids } }, { projection: { id: 1 } }).toArray()).map(u => u.id);
}
export async function studentsOfCourse(db, courseName) {
  if (!courseName) return [];
  return (await db.collection('users').find({ role: 'student', course: courseName }, { projection: { id: 1 } }).toArray()).map(u => u.id);
}
export async function allUsers(db, roles = null) {
  const f = roles ? { role: { $in: roles } } : {};
  return (await db.collection('users').find(f, { projection: { id: 1 } }).toArray()).map(u => u.id);
}
// Staff who look after a batch: its faculty + academic managers
export async function staffOfBatch(db, batchId) {
  const out = [];
  if (batchId) { const b = await db.collection('batches').findOne({ id: batchId }); if (b?.facultyId) out.push(b.facultyId); }
  return out;
}
export async function groupAudience(db, g) {
  if (!g) return [];
  if (g.everyone) return allUsers(db);
  return uniq([...(g.memberIds || []), ...(await studentsOfBatches(db, g.batchIds || [])), g.createdBy]);
}

// ---------- send ----------
// payload: { type, title, body, page, refId, actor: { id, name }, key? }  key = dedupe key per user
export async function notify(db, userIds, payload) {
  const actorId = payload.actor?.id;
  const ids = uniq(userIds).filter(id => id !== actorId);
  if (!ids.length) return 0;
  const now = new Date().toISOString();
  const docs = ids.map(userId => ({
    id: uuidv4(), userId, type: payload.type || 'info', title: String(payload.title || '').slice(0, 160),
    body: String(payload.body || '').slice(0, 300), page: payload.page || 'dashboard', refId: payload.refId || null,
    actorName: payload.actor?.name || '', key: payload.key ? `${payload.key}:${userId}` : null, read: false, createdAt: now,
  }));
  let toPush = docs;
  if (payload.key) {
    // skip users who already received this exact reminder
    const existing = new Set((await db.collection('notifications').find({ key: { $in: docs.map(d => d.key) } }, { projection: { key: 1 } }).toArray()).map(d => d.key));
    toPush = docs.filter(d => !existing.has(d.key));
  }
  if (!toPush.length) return 0;
  await db.collection('notifications').insertMany(toPush);
  // Web push in the background — never slows down or breaks the main action
  sendPush(db, toPush).catch(() => {});
  return toPush.length;
}

async function sendPush(db, docs) {
  const subs = await db.collection('pushSubs').find({ userId: { $in: docs.map(d => d.userId) } }).toArray();
  if (!subs.length) return;
  await getVapid(db);
  const byUser = Object.fromEntries(docs.map(d => [d.userId, d]));
  await Promise.allSettled(subs.map(async (s) => {
    const d = byUser[s.userId];
    const unread = await db.collection('notifications').countDocuments({ userId: s.userId, read: false });
    const data = JSON.stringify({ title: d.title, body: d.body, page: d.page, id: d.id, badge: unread });
    try {
      await webpush.sendNotification(s.subscription, data, { TTL: 60 * 60 * 24 * 3, urgency: 'high' });
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.collection('pushSubs').deleteOne({ endpoint: s.endpoint });
    }
  }));
}

// Fee reminders for a student: 3 days before, on the due date, and when overdue (each sent once)
export async function feeReminders(db, student) {
  if (!student || student.role !== 'student') return;
  const fees = await db.collection('fees').find({ studentId: student.id }).toArray();
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const today = ist.toISOString().slice(0, 10);
  const in3 = new Date(ist.getTime() + 3 * 86400000).toISOString().slice(0, 10);
  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
  for (const f of fees) {
    const insts = f.installments || [];
    for (let idx = 0; idx < insts.length; idx++) {
      const i = insts[idx];
      if (i.paid || !i.dueDate) continue;
      let stage = null, title = '', body = '';
      if (i.dueDate < today) { stage = 'overdue'; title = `Fee overdue: ${fmt(i.amount)}`; body = `${i.label} was due on ${i.dueDate}. Please pay at the Zero to Skill office.`; }
      else if (i.dueDate === today) { stage = 'today'; title = `Fee due today: ${fmt(i.amount)}`; body = `${i.label} is due today.`; }
      else if (i.dueDate <= in3) { stage = 'soon'; title = `Fee due on ${i.dueDate}`; body = `${i.label} of ${fmt(i.amount)} is due soon.`; }
      if (stage) await notify(db, [student.id], { type: 'fee', title, body, page: 'fees', refId: f.id, key: `fee:${f.id}:${idx}:${i.dueDate}:${stage}` });
    }
  }
}

// Assignment reminders for a student: due within 24 hours and not yet submitted (sent once)
export async function assignmentReminders(db, student) {
  if (!student?.batchId) return;
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const today = ist.toISOString().slice(0, 10);
  const tomorrow = new Date(ist.getTime() + 86400000).toISOString().slice(0, 10);
  const asgs = await db.collection('assignments').find({ batchId: student.batchId, dueDate: { $in: [today, tomorrow] }, hidden: { $ne: true } }).toArray();
  for (const a of asgs) {
    const done = await db.collection('submissions').countDocuments({ assignmentId: a.id, studentId: student.id });
    if (done) continue;
    const when = a.dueDate === today ? 'today' : 'tomorrow';
    await notify(db, [student.id], { type: 'assignment', title: `Reminder: "${a.title}" is due ${when}`, body: `${a.dueTime ? `Deadline ${a.dueTime} · ` : ''}${a.maxScore} points — submit it before the deadline`, page: 'assignments', refId: a.id, key: `asgdue:${a.id}:${a.dueDate}:${when}` });
  }
}
