// AI check of a student's submission with Google Gemini (free tier). Server only.
// Only the assignment and the student's answers are sent: never the student's name, phone or email.
import { formFor, tableRowCount } from '@/lib/guide/forms';

// Free-tier models, tried in order. Each model has its own daily limit, so when one is used up the next one is tried.
const MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
const modelList = () => [...new Set([process.env.GEMINI_MODEL, ...MODELS].filter(Boolean))];
export const aiEnabled = () => !!process.env.GEMINI_API_KEY;
const BASE = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';

const s = (v) => (v === undefined || v === null ? '' : String(v)).replace(/\s+/g, ' ').trim();

// The student's form answers as plain text, section by section
export function answersToText(code, answers) {
  const form = formFor(code); const a = answers || {};
  if (!form) return '';
  const out = [];
  for (const sec of form.sections) {
    out.push(`## ${sec.title}`);
    for (const f of sec.fields) {
      const v = a[f.k];
      if (f.t === 'table') {
        if (f.label) out.push(`(${f.label})`);
        const count = tableRowCount(f, v);
        for (let i = 0; i < count; i++) {
          const r = (Array.isArray(v) && v[i]) || {};
          const cells = f.cols.map(c => { let x = r[c.k]; if (c.t === 'calc') { try { x = c.calc(r); } catch { x = ''; } } return s(x) ? `${c.label}: ${s(x)}` : ''; }).filter(Boolean);
          if (!cells.length && !f.rows) continue;
          out.push(`- ${f.rows ? f.rows[i] : `Row ${i + 1}`}: ${cells.join(' | ') || '(empty)'}`);
        }
      } else if (f.t === 'image') {
        out.push(`${f.label}: ${(v || []).length} screenshot(s) attached${(v || []).length ? ' (shown as images)' : ''}`);
      } else {
        out.push(`${f.label}: ${s(v) || '(empty)'}`);
      }
    }
  }
  return out.join('\n');
}

const SYSTEM = `You are a senior mentor at Zero to Skill, a practical digital marketing institute in Rajkot, Gujarat, India. You check one student assignment and give marks and feedback, the way a fair, experienced teacher would.

Marks: give each of these 4 a whole number from 1 to 5.
- correct: did the student do what the brief asked, with the right method and facts?
- smart: good thinking, reasons, local understanding, practical choices.
- quality: complete, specific, uses real numbers and details, looks professional.
- clear: easy to read and well organised.
5 = excellent, 4 = good, 3 = okay with gaps, 2 = weak, 1 = missing or wrong.
Numbers in the brief's example are only examples: students use real data, so judge the method, not exact values. Empty or missing parts lower the marks.

Feedback, in simple English a Gujarati student understands (short sentences, no jargon):
- stars: exactly 2 specific good things ("Your hook names a real moment" — never just "nice work").
- wish: exactly 1 doable improvement.
- mistakes: up to 5 concrete mistakes, each with the fix. Empty list if none.
- summary: one sentence for the teacher.
aiCopySuspected: true only if the work reads like unedited generic AI text with no specific or local details. Do not use the student's name. Reply with JSON only.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    correct: { type: 'INTEGER' }, smart: { type: 'INTEGER' }, quality: { type: 'INTEGER' }, clear: { type: 'INTEGER' },
    stars: { type: 'ARRAY', items: { type: 'STRING' } }, wish: { type: 'STRING' },
    mistakes: { type: 'ARRAY', items: { type: 'STRING' } }, summary: { type: 'STRING' }, aiCopySuspected: { type: 'BOOLEAN' },
  },
  required: ['correct', 'smart', 'quality', 'clear', 'stars', 'wish', 'mistakes', 'summary', 'aiCopySuspected'],
};

export function buildPrompt(asg, sub) {
  const b = asg.brief || {};
  const lines = [`ASSIGNMENT: ${asg.title}`, `Points: ${asg.maxScore}`];
  if (b.moduleTitle) lines.push(`Module: ${b.module} · ${b.moduleTitle}`);
  if (b.kind === 'challenge') lines.push(`Weekly challenge: ${s(b.what)}`, b.reward ? `Reward rule: ${s(b.reward)}` : '');
  if (b.make) lines.push(`What the student must make: ${s(b.make)}`);
  if (b.steps?.length) lines.push('Steps:', ...b.steps.map((x, i) => `${i + 1}. ${s(x)}`));
  if (!b.make && asg.description) lines.push(`Description: ${s(asg.description)}`);
  if (!b.steps?.length && asg.instructions) lines.push(`Instructions: ${String(asg.instructions).slice(0, 3000)}`);
  if (b.example) lines.push(`Example of a good answer (quality reference only, not to copy): ${s(b.example)}`);
  if (b.checklist?.length) lines.push(`Checklist: ${b.checklist.map(s).join(' · ')}`);
  if (sub.checks?.length) lines.push(`Automatic checks: ${sub.checks.map(c => `${c.ok ? 'PASS' : 'FAIL'} ${c.label}${c.detail ? ` (${c.detail})` : ''}`).join(' · ')}`);
  if (sub.late) lines.push(`Submitted ${Math.ceil((Number(sub.lateHours) || 1) / 24)} day(s) late (the late rule is applied separately; do not lower marks for it).`);
  lines.push('', "STUDENT'S WORK:");
  if (sub.answers && asg.guideCode) lines.push(answersToText(asg.guideCode, sub.answers));
  if (sub.notes) lines.push(`Notes from the student: ${String(sub.notes).slice(0, 4000)}`);
  const links = (sub.links || []).map(l => l.url).filter(Boolean);
  if (links.length) lines.push(`Links given: ${links.join(' , ')} (you cannot open links; judge only what is written and shown)`);
  return lines.filter(x => x !== '').join('\n').slice(0, 60000);
}

async function callGemini(model, key, system, text, images) {
  const parts = [{ text }, ...images.map(im => ({ inlineData: { mimeType: im.type, data: im.data } }))];
  const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA } }),
    signal: AbortSignal.timeout(90000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data?.error?.message || `Gemini error ${res.status}`); e.status = res.status; throw e; }
  const out = (data?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
  if (!out) { const e = new Error(data?.promptFeedback?.blockReason ? `Blocked: ${data.promptFeedback.blockReason}` : 'Empty answer from Gemini'); e.status = 502; throw e; }
  return JSON.parse(out.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}

// Tries the free models in turn. Returns { result, model } or throws with e.kind = 'limit' | 'error'.
export async function geminiCheck({ asg, sub, images = [] }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) { const e = new Error('GEMINI_API_KEY is not set'); e.kind = 'off'; throw e; }
  const text = buildPrompt(asg, sub);
  let last = null, allLimited = true;
  for (const model of modelList()) {
    try {
      const r = await callGemini(model, key, SYSTEM, text, images);
      const clamp = (x) => Math.max(1, Math.min(5, Math.round(Number(x) || 1)));
      const result = {
        correct: clamp(r.correct), smart: clamp(r.smart), quality: clamp(r.quality), clear: clamp(r.clear),
        stars: (Array.isArray(r.stars) ? r.stars : []).map(s).filter(Boolean).slice(0, 2),
        wish: s(r.wish), mistakes: (Array.isArray(r.mistakes) ? r.mistakes : []).map(s).filter(Boolean).slice(0, 5),
        summary: s(r.summary), aiCopySuspected: !!r.aiCopySuspected,
      };
      result.total20 = result.correct + result.smart + result.quality + result.clear;
      return { result, model };
    } catch (e) {
      last = e;
      if (e.status === 429) continue;              // this model's free limit is used up: try the next one
      allLimited = false;
      if (e.status === 404 || e.status === 400) continue; // model not available for this key: try the next one
      break;
    }
  }
  const e = new Error(last?.message || 'AI check failed'); e.kind = allLimited ? 'limit' : 'error'; throw e;
}

// Quick test that the key works (used by the Super Admin status check)
export async function geminiPing() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, error: 'GEMINI_API_KEY is not set' };
  let lastErr = '';
  for (const model of modelList()) {
    try {
      const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }] }), signal: AbortSignal.timeout(30000) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, model };
      lastErr = `${model}: ${d?.error?.message || res.status}`;
    } catch (e) { lastErr = `${model}: ${e.message}`; }
  }
  return { ok: false, error: lastErr.slice(0, 300) };
}

// Feedback text the student receives
export function feedbackText(r) {
  const lines = [];
  (r.stars || []).forEach(x => lines.push(`⭐ ${x}`));
  if (r.wish) lines.push(`🙏 Wish: ${r.wish}`);
  if (r.mistakes?.length) { lines.push('', 'What to fix:'); r.mistakes.forEach(m => lines.push(`• ${m}`)); }
  return lines.join('\n');
}
