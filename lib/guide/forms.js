// Answer forms for every Activity Guide assignment and weekly challenge.
// Students fill these inside the LMS; the same file runs in the browser (form + live checks) and on the server (clean + checks).

const text = (k, label, o = {}) => ({ k, t: 'text', label, ...o });
const char = (k, label, max, o = {}) => ({ k, t: 'char', label, max, ...o });
const long = (k, label, o = {}) => ({ k, t: 'long', label, ...o });
const num = (k, label, o = {}) => ({ k, t: 'num', label, ...o });
const sel = (k, label, opts, o = {}) => ({ k, t: 'select', label, opts, ...o });
const link = (k, label, o = {}) => ({ k, t: 'link', label, ...o });
const date = (k, label, o = {}) => ({ k, t: 'date', label, ...o });
const image = (k, label, o = {}) => ({ k, t: 'image', label, max: 6, ...o });
const table = (k, label, cols, o = {}) => ({ k, t: 'table', label, cols, ...o });
const col = (k, label, t = 'text', o = {}) => ({ k, label, t, ...o });
const sec = (title, fields, help) => ({ title, help, fields });

const INTENTS = ['Informational', 'Navigational', 'Commercial', 'Transactional'];
const FORMATS = ['Reel', 'Carousel', 'Story', 'Post', 'Live'];
const OBJECTIVES = ['Awareness', 'Traffic', 'Engagement', 'Leads', 'App Promotion', 'Sales'];
const YESNO = ['Yes', 'No'];

// ---------- helpers used by checks ----------
const s = (v) => (v === undefined || v === null ? '' : String(v)).trim();
const has = (v) => Array.isArray(v) ? v.length > 0 : s(v) !== '';
const n = (v) => { const x = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(x) ? x : null; };
const rows = (a, k) => (Array.isArray(a?.[k]) ? a[k] : []);
const filledRows = (a, k, cols) => rows(a, k).filter(r => r && (cols || Object.keys(r)).some(c => has(r[c])));
const digit = (v) => /\d/.test(s(v));
const ok = (cond, detail = '') => ({ ok: !!cond, detail });
const countOk = (got, need, what) => ok(got >= need, `${got}/${need} ${what}`);

export const FORMS = {
  // ================= M01 =================
  'M01-A1': {
    sections: [
      sec('Business', [text('business', 'Business name', { req: true, ph: 'e.g. Swad Namkeen House' }), text('area', 'Category and area', { ph: 'Namkeen shop · Kalawad Road, Rajkot' }), date('date', 'Date of the audit', { req: true })]),
      sec('What you found in 6 places', [table('places', 'Use numbers: rating, reviews, followers, last post date', [col('good', 'What is good'), col('weak', 'What is weak'), col('numbers', 'Numbers you saw')], { rows: ['Google Search', 'Google Maps', 'Instagram', 'Facebook', 'Justdial', 'WhatsApp'], rowLabel: 'Place' })]),
      sec('5 fixes, most important first', [table('fixes', '', [col('fix', 'Fix'), col('why', 'Why it matters for the customer')], { rows: ['Fix 1', 'Fix 2', 'Fix 3', 'Fix 4', 'Fix 5'], rowLabel: '#' })]),
      sec('Proof', [image('shots', 'Screenshots (Google, Maps, Instagram…)')]),
    ],
    checks: [
      { label: 'Business name and date are on top', fn: a => ok(has(a.business) && has(a.date)) },
      { label: 'Every point has a number', fn: a => { const r = rows(a, 'places'); const okRows = r.filter(x => digit(x?.numbers)).length; return countOk(okRows, 6, 'places with numbers'); } },
      { label: '5 fixes, in order', fn: a => countOk(filledRows(a, 'fixes', ['fix']).length, 5, 'fixes') },
    ],
    self: ['Fits on 1 page when printed (short and clear)'],
  },
  'M01-A2': {
    sections: [
      sec('Your persona', [text('pname', 'Persona name', { req: true, ph: 'Busy Homemaker Hetal' }), text('photo', 'Photo idea'), num('age', 'Age', { req: true }), sel('gender', 'Gender', ['Female', 'Male', 'Other']), text('areaP', 'Area', { req: true }), text('job', 'Occupation', { req: true }), text('budget', 'Budget / income', { req: true, ph: '₹300–₹800 per order' })]),
      sec('ChatGPT version vs after 3 real talks', [table('persona', '', [col('before', 'ChatGPT version (before)'), col('after', 'After 3 real talks')], { rows: ['Biggest problem / pain', 'What they want (goal)', 'What stops them from buying', 'Where they spend time online', 'Who influences their decision', 'Budget & how they pay', 'Words they use', 'Best channel to reach them'], rowLabel: 'Question' })]),
      sec('The 3 customer talks', [table('talks', '5 minutes each: problem, why they buy here, where they see ads', [col('who', 'Who'), col('said', 'What they said (their words)')], { rows: ['Talk 1', 'Talk 2', 'Talk 3'], rowLabel: '#' })]),
      sec('What changed', [long('changes', '2 things you changed in your persona', { req: true })]),
    ],
    checks: [
      { label: 'Name, age, area, job, budget', fn: a => ok(['pname', 'age', 'areaP', 'job', 'budget'].every(k => has(a[k]))) },
      { label: 'Real customer words used', fn: a => ok(has(rows(a, 'persona')[6]?.after) && filledRows(a, 'talks', ['said']).length >= 3, `${filledRows(a, 'talks', ['said']).length}/3 talks written`) },
      { label: "'Before vs After' shown", fn: a => { const r = rows(a, 'persona'); const c = r.filter(x => has(x?.before) && has(x?.after)).length; return countOk(c, 8, 'rows with before and after'); } },
    ],
  },
  'M01-CH': {
    sections: [sec('First 50 Followers', [link('page', 'Instagram page link', { req: true }), num('followers', 'Real followers now', { req: true }), long('how', 'How you got them'), image('shots', 'Screenshot of the follower count', { req: true, max: 3 })])],
    checks: [{ label: '50 real followers', fn: a => { const f = n(a.followers) || 0; return ok(f >= 50, `${f} followers`); } }],
  },

  // ================= M02 =================
  'M02-A1': {
    sections: [
      sec('Website and profile', [text('business', 'Business name', { req: true }), link('site', 'Website link', { req: true }), link('gbp', 'Google Business Profile link')]),
      sec('1. Speed (PageSpeed Insights)', [num('speedMobile', 'Mobile score (0–100)', { req: true }), num('speedDesktop', 'Desktop score (0–100)'), image('speedShot', 'Screenshot of the score', { req: true, max: 2 })]),
      sec('2. On-page: 5 pages', [table('onpage', 'Title, headings and image names', [col('page', 'Page'), col('title', 'Title now'), col('headings', 'Headings OK?', 'select', { opts: YESNO }), col('images', 'Image names OK?', 'select', { opts: YESNO }), col('note', 'Problem')], { rows: ['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5'], rowLabel: '#' })]),
      sec('3. Off-page', [num('backlinks', 'Backlinks (Ubersuggest)'), text('offNote', 'What you noticed')]),
      sec('4. Problems and fixes (10 or more)', [table('problems', 'Local (GBP) problems too, using the WS-06 checklist', [col('problem', 'Problem'), col('fix', 'Fix'), col('priority', 'Priority', 'select', { opts: ['High', 'Medium', 'Low'] })], { minRows: 10, maxRows: 40, addLabel: 'Add problem' })]),
      sec('5. 30-day plan', [table('plan', '', [col('todo', 'What to fix')], { rows: ['Week 1', 'Week 2', 'Week 3', 'Week 4'], rowLabel: 'Week' })]),
    ],
    checks: [
      { label: 'Speed score with screenshot', fn: a => ok(has(a.speedMobile) && has(a.speedShot)) },
      { label: 'At least 10 problems found', fn: a => countOk(filledRows(a, 'problems', ['problem']).length, 10, 'problems') },
      { label: 'Each problem has a fix', fn: a => { const p = filledRows(a, 'problems', ['problem']); const f = p.filter(r => has(r.fix)).length; return ok(p.length > 0 && f === p.length, `${f}/${p.length} with a fix`); } },
      { label: '30-day plan, week by week', fn: a => countOk(filledRows(a, 'plan', ['todo']).length, 4, 'weeks') },
    ],
    self: ['Clean and clear enough for a client to read'],
  },
  'M02-A2': {
    sections: [
      sec('Tool', [sel('tool', 'Where you found the keywords', ['Ubersuggest', 'Google Keyword Planner', 'Both'], { req: true })]),
      sec('Keyword map', [table('kw', 'Take real numbers from the tool', [col('keyword', 'Keyword'), col('intent', 'Intent', 'select', { opts: INTENTS }), col('searches', 'Monthly searches', 'num'), col('difficulty', 'Difficulty', 'select', { opts: ['Low', 'Medium', 'High'] }), col('page', 'Page or GBP')], { minRows: 30, maxRows: 60, addLabel: 'Add keyword' })]),
    ],
    checks: [
      { label: '30 keywords', fn: a => countOk(filledRows(a, 'kw', ['keyword']).length, 30, 'keywords') },
      { label: 'Intent for every keyword', fn: a => { const r = filledRows(a, 'kw', ['keyword']); const c = r.filter(x => has(x.intent)).length; return ok(r.length > 0 && c === r.length, `${c}/${r.length}`); } },
      { label: '10+ local keywords', fn: a => countOk(filledRows(a, 'kw', ['keyword']).filter(x => /rajkot|near me|nearby|gujarat|kalawad|\bin [a-z]+ road/i.test(s(x.keyword))).length, 10, "with 'Rajkot' or 'near me'") },
      { label: 'Every keyword has a page', fn: a => { const r = filledRows(a, 'kw', ['keyword']); const c = r.filter(x => has(x.page)).length; return ok(r.length > 0 && c === r.length, `${c}/${r.length}`); } },
    ],
  },
  'M02-Bonus': {
    sections: [sec('Your blog', [text('keyword', 'Keyword from your map', { req: true }), text('title', 'Blog title', { req: true }), link('url', 'Live blog link', { req: true }), long('edits', 'What you changed from the ChatGPT draft (local details, prices, photos)', { req: true }), image('shots', 'Screenshot of the published blog', { max: 3 })])],
    checks: [
      { label: 'Keyword in title', fn: a => ok(has(a.keyword) && s(a.title).toLowerCase().includes(s(a.keyword).toLowerCase())) },
      { label: 'Your own edits visible', fn: a => ok(s(a.edits).length >= 40, `${s(a.edits).length} characters`) },
      { label: 'Published', fn: a => ok(/^https?:\/\//i.test(s(a.url))) },
    ],
  },
  'M02-CH': {
    sections: [sec('Rank Race', [table('kw', '3 local keywords for your practice business', [col('keyword', 'Keyword'), col('start', 'Position Week 2, Day 1', 'num'), col('now', 'Position now', 'num')], { rows: ['Keyword 1', 'Keyword 2', 'Keyword 3'], rowLabel: '#' }), long('what', 'What you did to move up'), image('shots', 'Screenshots of the search results', { req: true })])],
    checks: [{ label: '3 keywords tracked', fn: a => countOk(rows(a, 'kw').filter(r => has(r?.keyword) && has(r?.start) && has(r?.now)).length, 3, 'keywords') }],
  },

  // ================= M03 =================
  'M03-A1': {
    sections: [
      sec('Your 4 content pillars', [text('p1', 'Pillar 1', { req: true, ph: 'Taste' }), text('p2', 'Pillar 2', { req: true, ph: 'Fresh' }), text('p3', 'Pillar 3', { req: true, ph: 'Customers' }), text('p4', 'Pillar 4', { req: true, ph: 'Offers' }), text('festival', 'Festival or special day you planned for')]),
      sec('30-day calendar', [table('cal', 'Keep about half as reels. Don\'t post 3 offers in a row.', [col('pillar', 'Pillar', 'select', { optsFrom: a => ['p1', 'p2', 'p3', 'p4'].map(k => s(a?.[k])).filter(Boolean) }), col('format', 'Format', 'select', { opts: FORMATS }), col('hook', 'Hook'), col('caption', 'Caption'), col('hashtags', 'Hashtags'), col('cta', 'CTA'), col('time', 'Time')], { minRows: 30, maxRows: 31, rowLabel: 'Day', numbered: true, addLabel: 'Add day' })]),
    ],
    checks: [
      { label: '30 rows filled', fn: a => countOk(filledRows(a, 'cal', ['hook', 'caption']).length, 30, 'days') },
      { label: 'All 4 pillars used', fn: a => { const used = new Set(filledRows(a, 'cal').map(r => s(r.pillar)).filter(Boolean)); return countOk(used.size, 4, 'pillars'); } },
      { label: 'Every post has a hook and CTA', fn: a => { const r = filledRows(a, 'cal'); const c = r.filter(x => has(x.hook) && has(x.cta)).length; return ok(r.length > 0 && c === r.length, `${c}/${r.length}`); } },
      { label: 'About half are reels', fn: a => { const r = filledRows(a, 'cal'); const reels = r.filter(x => x.format === 'Reel').length; const pct = r.length ? Math.round(reels / r.length * 100) : 0; return ok(pct >= 40 && pct <= 65, `${pct}% reels`); } },
      { label: 'No 3 offers in a row', fn: a => { const offer = s(a.p4).toLowerCase() || 'offer'; let run = 0, worst = 0; for (const r of rows(a, 'cal')) { if (s(r?.pillar).toLowerCase() === offer || /offer/i.test(s(r?.pillar))) { run++; worst = Math.max(worst, run); } else run = 0; } return ok(worst < 3, worst >= 3 ? `${worst} offers in a row` : ''); } },
    ],
  },
  'M03-A2': {
    sections: [
      sec('5 creatives', [table('items', 'Link each one (Drive, Canva or the live post)', [col('type', 'Type', 'select', { opts: ['Reel', 'Carousel', 'Post', 'Story'] }), col('link', 'Link', 'link'), col('caption', 'Caption'), col('hashtags', 'Hashtags'), col('cta', 'CTA')], { rows: ['Creative 1', 'Creative 2', 'Creative 3', 'Creative 4', 'Creative 5'], rowLabel: '#' })]),
      sec('Brand look and previews', [text('brand', 'Colours and font used on all 5', { req: true }), image('shots', 'Previews of your creatives', { max: 10 })]),
    ],
    checks: [
      { label: '5 creatives', fn: a => countOk(rows(a, 'items').filter(r => has(r?.type) && has(r?.link)).length, 5, 'with type and link') },
      { label: 'Captions + CTA', fn: a => countOk(rows(a, 'items').filter(r => has(r?.caption) && has(r?.cta)).length, 5, 'with caption and CTA') },
      { label: 'Same brand look', fn: a => ok(has(a.brand)) },
    ],
  },
  'M03-CH': {
    sections: [sec('7-Day Posting Streak', [table('days', 'Engagement rate = (likes + comments + shares) ÷ reach', [col('link', 'Post link', 'link'), col('reach', 'Reach', 'num'), col('likes', 'Likes', 'num'), col('comments', 'Comments', 'num'), col('shares', 'Shares', 'num'), col('er', 'Engagement %', 'calc', { calc: r => { const reach = n(r.reach); return reach ? (((n(r.likes) || 0) + (n(r.comments) || 0) + (n(r.shares) || 0)) / reach * 100).toFixed(1) + '%' : ''; } })], { rows: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7'], rowLabel: 'Day' }), image('shots', 'Insights screenshots', { max: 7 })])],
    checks: [{ label: 'Posted all 7 days', fn: a => countOk(rows(a, 'days').filter(r => has(r?.link)).length, 7, 'days') }],
  },

  // ================= M04 =================
  'M04-A1': {
    sections: [
      sec('Setup', [sel('tool', 'Tool', ['Brevo', 'Mailchimp'], { req: true }), link('form', 'Signup form link', { req: true })]),
      sec('The 5 emails', [table('emails', '', [col('delay', 'Sent after'), col('subject', 'Subject line'), col('body', 'Email text', 'long'), col('button', 'Button text')], { rows: ['Day 0 · Welcome', 'Day 1 · Story', 'Day 3 · Bestsellers', 'Day 5 · Reviews', 'Day 7 · Offer'], rowLabel: 'Email' })]),
      sec('Proof', [image('autoShot', 'Screenshot of the automation', { req: true, max: 3 }), image('testShot', 'Screenshot of the test email in your inbox', { req: true, max: 3 })]),
    ],
    checks: [
      { label: '5 emails with delays', fn: a => countOk(rows(a, 'emails').filter(r => has(r?.delay) && has(r?.subject) && has(r?.body)).length, 5, 'emails') },
      { label: 'Each has 1 clear button', fn: a => countOk(rows(a, 'emails').filter(r => has(r?.button)).length, 5, 'buttons') },
      { label: 'Tested on your own email', fn: a => ok(has(a.testShot)) },
    ],
  },
  'M04-A2': {
    sections: [
      sec('WhatsApp Business', [text('business', 'Business name', { req: true }), num('products', 'Products in the catalog with prices', { req: true }), image('catalogShot', 'Screenshot of the catalog', { req: true, max: 4 })]),
      sec('3 messages that lead to a sale', [table('msgs', 'Only to people who opted in. Identify the business and offer STOP.', [col('when', 'Day and time'), col('text', 'Message', 'long'), col('reply', 'Reply option')], { rows: ['Message 1', 'Message 2', 'Message 3'], rowLabel: '#' })]),
    ],
    checks: [
      { label: 'Catalog with prices', fn: a => ok((n(a.products) || 0) > 0 && has(a.catalogShot)) },
      { label: '3 messages', fn: a => countOk(rows(a, 'msgs').filter(r => has(r?.text)).length, 3, 'messages') },
      { label: 'STOP option', fn: a => ok(rows(a, 'msgs').some(r => /\bstop\b/i.test(s(r?.text)))) },
    ],
  },
  'M04-CH': {
    sections: [sec('100 Genuine Subscribers', [num('count', 'Genuine subscribers', { req: true }), long('how', 'How you got them (no bought lists)', { req: true }), image('shots', 'Screenshot of the list count', { req: true, max: 3 })])],
    checks: [{ label: '50 or more subscribers', fn: a => { const c = n(a.count) || 0; return ok(c >= 50, `${c} subscribers`); } }],
  },

  // ================= M05 =================
  'M05-A1': {
    sections: [
      sec('Goal and objective', [text('business', 'Business', { req: true }), text('goal', 'Goal (with a number)', { req: true, ph: '50 WhatsApp enquiries in 5 days' }), sel('objective', 'Campaign objective', OBJECTIVES, { req: true }), long('why', 'Why this objective fits the goal')]),
      sec('3 audiences', [table('aud', '', [col('location', 'Location & radius'), col('age', 'Age & gender'), col('interests', 'Interests / behaviour'), col('size', 'Estimated size')], { rows: ['Audience 1', 'Audience 2', 'Audience 3'], rowLabel: '#' })]),
      sec('Creatives', [table('creatives', '2–3 designs with a clear offer', [col('format', 'Format', 'select', { opts: ['Image', 'Video / Reel', 'Carousel'] }), col('hook', 'Hook'), col('offer', 'Offer'), col('cta', 'CTA button')], { minRows: 2, maxRows: 5, addLabel: 'Add creative' })]),
      sec('Budget, KPI and tracking', [num('daily', 'Daily budget (₹)', { req: true }), num('days', 'Days', { req: true }), sel('kpi', 'Main KPI', ['CPL', 'CTR', 'CPM', 'Cost per message', 'ROAS'], { req: true }), text('target', 'KPI target', { req: true, ph: 'CPL under ₹30' }), text('tracking', 'Tracking (Pixel, UTM, WhatsApp…)')]),
    ],
    checks: [
      { label: 'Objective matches goal', fn: a => ok(has(a.goal) && has(a.objective) && has(a.why)) },
      { label: '3 audiences', fn: a => countOk(rows(a, 'aud').filter(r => has(r?.location) && has(r?.age)).length, 3, 'audiences') },
      { label: 'Budget written', fn: a => ok((n(a.daily) || 0) > 0 && (n(a.days) || 0) > 0, (n(a.daily) && n(a.days)) ? `₹${n(a.daily) * n(a.days)} total` : '') },
      { label: 'KPI written', fn: a => ok(has(a.kpi) && has(a.target)) },
    ],
    self: ['Mentor approved this plan before any money was spent'],
  },
  'M05-A2': {
    sections: [
      sec('5 days of numbers', [table('days', 'Copy from Ads Manager', [col('spend', 'Spend ₹', 'num'), col('impr', 'Impressions', 'num'), col('clicks', 'Clicks', 'num'), col('leads', 'Leads', 'num'), col('ctr', 'CTR', 'calc', { calc: r => n(r.impr) ? ((n(r.clicks) || 0) / n(r.impr) * 100).toFixed(2) + '%' : '' }), col('cpm', 'CPM ₹', 'calc', { calc: r => n(r.impr) ? ((n(r.spend) || 0) / n(r.impr) * 1000).toFixed(1) : '' }), col('cpl', 'CPL ₹', 'calc', { calc: r => n(r.leads) ? ((n(r.spend) || 0) / n(r.leads)).toFixed(0) : '' })], { rows: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'], rowLabel: 'Day' }), image('shots', 'Real screenshots from Ads Manager', { req: true })]),
      sec('What it means', [long('explain', 'Explain the numbers in simple words', { req: true })]),
      sec('3 changes you made', [table('changes', '', [col('what', 'What you changed'), col('why', 'Why'), col('result', 'Result (with a number)')], { rows: ['Change 1', 'Change 2', 'Change 3'], rowLabel: '#' })]),
    ],
    checks: [
      { label: 'Real screenshots', fn: a => ok(has(a.shots)) },
      { label: 'Numbers explained in simple words', fn: a => ok(s(a.explain).length >= 100, `${s(a.explain).length} characters`) },
      { label: '3 changes with results', fn: a => countOk(rows(a, 'changes').filter(r => has(r?.what) && digit(r?.result)).length, 3, 'changes with a number') },
    ],
  },
  'M05-CH': {
    sections: [sec('Lowest CPL', [num('spend', 'Total spend (₹)', { req: true }), num('leads', 'Leads', { req: true }), image('shots', 'Ads Manager screenshot', { req: true, max: 3 })])],
    checks: [{ label: 'CPL worked out', fn: a => { const sp = n(a.spend), l = n(a.leads); return ok(sp && l, sp && l ? `CPL ₹${(sp / l).toFixed(0)}` : ''); } }],
  },

  // ================= M06 =================
  'M06-A1': {
    sections: [
      sec('Keywords with match types', [text('service', 'Business / service', { req: true, ph: 'AC repair, Rajkot' }), table('kw', 'Exact [..], Phrase "..", Broad', [col('keyword', 'Keyword'), col('match', 'Match type', 'select', { opts: ['Exact', 'Phrase', 'Broad'] }), col('group', 'Ad group')], { minRows: 12, maxRows: 60, addLabel: 'Add keyword' })]),
      sec('Negative keywords', [table('neg', 'Add as broad single words where you can (job, course, free)', [col('word', 'Negative keyword'), col('why', 'Why')], { minRows: 20, maxRows: 60, addLabel: 'Add negative' })]),
      sec('1-page note', [long('note', 'Why you set it up this way', { req: true })]),
    ],
    checks: [
      { label: 'All 3 match types used', fn: a => countOk(new Set(filledRows(a, 'kw', ['keyword']).map(r => r.match).filter(Boolean)).size, 3, 'match types') },
      { label: '20 negatives', fn: a => countOk(filledRows(a, 'neg', ['word']).length, 20, 'negatives') },
      { label: 'Ad groups make sense', fn: a => { const g = {}; filledRows(a, 'kw', ['keyword']).forEach(r => { const k = s(r.group).toLowerCase(); if (k) g[k] = (g[k] || 0) + 1; }); const groups = Object.values(g); return ok(groups.length >= 2 && groups.every(c => c >= 2), `${groups.length} ad groups`); } },
    ],
  },
  'M06-A2': {
    sections: [
      sec('Results of your live Search ad', [num('impr', 'Impressions', { req: true }), num('clicks', 'Clicks', { req: true }), num('cost', 'Cost (₹)', { req: true }), num('conv', 'Conversions / leads'), image('trackShot', 'Screenshot showing tracking works', { req: true, max: 3 })]),
      sec('Quality Score', [table('qs', '', [col('keyword', 'Keyword'), col('before', 'QS before', 'num'), col('after', 'QS after', 'num'), col('change', 'What you changed')], { minRows: 1, maxRows: 10, addLabel: 'Add keyword' })]),
      sec('What you learnt', [long('learn', 'Explain the numbers and what you learnt', { req: true })]),
    ],
    checks: [
      { label: 'Tracking working', fn: a => ok(has(a.trackShot)) },
      { label: 'Numbers explained', fn: a => ok(has(a.impr) && has(a.clicks) && s(a.learn).length >= 80, n(a.impr) ? `CTR ${((n(a.clicks) || 0) / n(a.impr) * 100).toFixed(2)}%` : '') },
      { label: 'QS change shown', fn: a => ok(filledRows(a, 'qs', ['keyword']).some(r => n(r.before) !== null && n(r.after) !== null && n(r.before) !== n(r.after))) },
    ],
  },
  'M06-CH': {
    sections: [sec('Quality Score Climb', [text('keyword', 'Keyword', { req: true }), num('start', 'QS at start', { req: true }), num('now', 'QS now', { req: true }), long('how', 'What you changed'), image('shots', 'Screenshot', { req: true, max: 3 })])],
    checks: [{ label: 'QS climbed', fn: a => { const d = (n(a.now) || 0) - (n(a.start) || 0); return ok(d > 0, `${d >= 0 ? '+' : ''}${d}`); } }],
  },

  // ================= M07 =================
  'M07-A1': {
    sections: [sec('5 reels on one topic', [text('topic', 'Your topic', { req: true }), table('reels', 'You on camera, captions on screen', [col('link', 'Reel link', 'link'), col('hook', 'Hook (first 3 seconds)'), col('captions', 'Captions on screen?', 'select', { opts: YESNO }), col('views', 'Views', 'num')], { rows: ['Reel 1', 'Reel 2', 'Reel 3', 'Reel 4', 'Reel 5'], rowLabel: '#' })])],
    checks: [
      { label: 'Hook in first 3 seconds', fn: a => countOk(rows(a, 'reels').filter(r => has(r?.link) && has(r?.hook)).length, 5, 'reels with a hook') },
      { label: 'Captions on screen', fn: a => countOk(rows(a, 'reels').filter(r => r?.captions === 'Yes').length, 5, 'with captions') },
    ],
    self: ['Same theme in all 5'],
  },
  'M07-A2': {
    sections: [
      sec('20 small influencers', [table('inf', '', [col('handle', 'Handle'), col('followers', 'Followers'), col('views', 'Avg views'), col('er', 'Engagement %'), col('deliver', 'Deliverables'), col('cost', 'Cost ₹', 'num')], { minRows: 20, maxRows: 40, addLabel: 'Add influencer' })]),
      sec('Campaign plan', [text('goal', 'Campaign goal', { req: true }), num('budget', 'Total budget (₹)', { req: true }), text('tracking', 'Tracking method (code, UTM link…)', { req: true }), link('deck', 'Canva deck link')]),
    ],
    checks: [
      { label: '20 names', fn: a => countOk(filledRows(a, 'inf', ['handle']).length, 20, 'influencers') },
      { label: 'Realistic budget', fn: a => { const total = filledRows(a, 'inf', ['handle']).reduce((t, r) => t + (n(r.cost) || 0), 0); const b = n(a.budget) || 0; return ok(b > 0, total ? `listed costs ₹${total} · budget ₹${b}` : ''); } },
      { label: 'Tracking method', fn: a => ok(has(a.tracking)) },
    ],
  },
  'M07-CH': {
    sections: [sec('Glow-Up Award', [link('before', 'Before video link', { req: true }), link('after', 'After video link', { req: true }), long('better', 'What got better')])],
    checks: [{ label: 'Both videos done', fn: a => ok(has(a.before) && has(a.after)) }],
  },

  // ================= M08 =================
  'M08-A1': {
    sections: [
      sec('Your store', [sel('platform', 'Platform', ['Shopify trial', 'WhatsApp Catalog', 'Other'], { req: true }), link('store', 'Store link', { req: true })]),
      sec('5 products', [table('products', '', [col('name', 'Product'), col('price', 'Price ₹', 'num'), col('desc', 'Description', 'long')], { rows: ['Product 1', 'Product 2', 'Product 3', 'Product 4', 'Product 5'], rowLabel: '#' }), image('photos', 'Product photos', { req: true, max: 10 })]),
      sec('Trust and test order', [long('trust', 'Trust details on the store (reviews, address, return/refund promise)', { req: true }), image('orderShot', 'Screenshot of a test order', { req: true, max: 3 })]),
    ],
    checks: [
      { label: '5 products with photos', fn: a => ok(rows(a, 'products').filter(r => has(r?.name)).length >= 5 && (a.photos || []).length >= 5, `${rows(a, 'products').filter(r => has(r?.name)).length} products · ${(a.photos || []).length} photos`) },
      { label: 'Price on every product', fn: a => countOk(rows(a, 'products').filter(r => has(r?.name) && n(r?.price)).length, 5, 'prices') },
      { label: 'Order works', fn: a => ok(has(a.orderShot)) },
      { label: 'Trust details', fn: a => ok(has(a.trust)) },
    ],
  },
  'M08-A2': {
    sections: [sec('How affiliates earn', [text('commission', 'Commission', { req: true, ph: '10% of every order with your code' }), long('tracking', 'How sales are tracked (code / link)', { req: true }), text('payment', 'When and how they are paid', { req: true, ph: 'UPI on the 1st of every month' }), text('who', 'Who can join'), long('message', 'Example message for affiliates')])],
    checks: [
      { label: 'Commission is clear', fn: a => ok(has(a.commission)) },
      { label: 'Tracking is clear', fn: a => ok(has(a.tracking)) },
      { label: 'Payment date is clear', fn: a => ok(has(a.payment)) },
    ],
  },
  'M08-CH': {
    sections: [sec('First Sale Sprint', [num('amount', 'Sale amount (₹)', { req: true }), long('how', 'How you made the sale', { req: true }), image('proof', 'Proof (order or payment screenshot)', { req: true, max: 3 })])],
    checks: [{ label: 'Real sale with proof', fn: a => ok((n(a.amount) || 0) > 0 && has(a.proof)) }],
  },

  // ================= M09 =================
  'M09-A1': {
    sections: [
      sec('Dashboard', [link('dash', 'Shareable Looker Studio link', { req: true }), sel('source', 'Data source', ['GA4', 'GA4 + Meta Ads', 'GA4 + Google Ads', 'Other'], { req: true }), image('shot', 'Screenshot of the dashboard', { req: true, max: 3 })]),
      sec('KPIs on top', [table('kpis', '', [col('kpi', 'KPI'), col('value', 'Value now')], { minRows: 4, maxRows: 8, addLabel: 'Add KPI' })]),
    ],
    checks: [
      { label: 'KPIs on top', fn: a => countOk(filledRows(a, 'kpis', ['kpi']).length, 4, 'KPIs') },
      { label: 'Shareable link and screenshot', fn: a => ok(has(a.dash) && has(a.shot)) },
    ],
    self: ['Numbers are correct', 'Easy to read'],
  },
  'M09-A2': {
    sections: [
      sec('For the business owner', [long('what', 'What happened', { req: true }), long('why', 'Why it happened', { req: true }), table('numbers', 'Key numbers', [col('metric', 'Number'), col('value', 'Value')], { minRows: 3, maxRows: 8, addLabel: 'Add number' })]),
      sec('What next', [table('next', '', [col('action', 'Action')], { rows: ['Action 1', 'Action 2', 'Action 3'], rowLabel: '#' })]),
    ],
    checks: [
      { label: 'Numbers used', fn: a => ok(filledRows(a, 'numbers', ['value']).filter(r => digit(r.value)).length >= 3 || (digit(a.what) && digit(a.why))) },
      { label: '3 next actions', fn: a => countOk(filledRows(a, 'next', ['action']).length, 3, 'actions') },
    ],
    self: ['Simple language, no jargon'],
  },
  'M09-CH': {
    sections: [sec('The So-What Challenge', [table('items', 'For every number, say what the owner should do', [col('insight', 'Number / insight'), col('sowhat', 'So what? (action)')], { rows: ['1', '2', '3', '4', '5'], rowLabel: '#' })])],
    checks: [{ label: 'All 5 actionable', fn: a => countOk(rows(a, 'items').filter(r => has(r?.insight) && has(r?.sowhat)).length, 5, 'insights') }],
  },

  // ================= M10 =================
  'M10-A1': {
    sections: [
      sec('Your automation', [text('task', 'The real task it solves', { req: true }), text('tools', 'Tools used', { req: true, ph: 'Google Form → Sheet → WhatsApp alert' }), table('steps', 'How it works', [col('step', 'Step'), col('tool', 'Tool'), col('happens', 'What happens')], { minRows: 3, maxRows: 10, addLabel: 'Add step' }), num('saved', 'Minutes saved per day', { req: true })]),
      sec('Proof', [link('video', '2-minute demo video link', { req: true }), image('shot', 'Screenshot of the workflow', { req: true, max: 3 })]),
    ],
    checks: [
      { label: 'It actually runs', fn: a => ok(has(a.video) && has(a.shot)) },
      { label: 'Solves a real task', fn: a => ok(has(a.task) && (n(a.saved) || 0) > 0, n(a.saved) ? `${n(a.saved)} min a day` : '') },
    ],
    self: ['Video is clear'],
  },
  'M10-A2': {
    sections: [sec('30 tested prompts', [table('prompts', 'RTCF: Role, Task, Context, Format', [col('use', 'Use', 'select', { opts: ['Meta Ads', 'Google Ads', 'SEO', 'Content', 'Email / WhatsApp', 'Reporting', 'Other'] }), col('role', 'Role'), col('task', 'Task'), col('context', 'Context'), col('format', 'Format'), col('sample', 'Sample result', 'long')], { minRows: 30, maxRows: 60, numbered: true, addLabel: 'Add prompt' }), link('library', 'Notion / Doc link (optional)')])],
    checks: [
      { label: '30 prompts', fn: a => countOk(filledRows(a, 'prompts', ['task']).length, 30, 'prompts') },
      { label: 'RTCF used', fn: a => { const r = filledRows(a, 'prompts', ['task']); const c = r.filter(x => ['role', 'task', 'context', 'format'].every(k => has(x[k]))).length; return ok(r.length > 0 && c === r.length, `${c}/${r.length} with all 4 parts`); } },
      { label: 'Sample results', fn: a => { const r = filledRows(a, 'prompts', ['task']); const c = r.filter(x => has(x.sample)).length; return ok(r.length > 0 && c === r.length, `${c}/${r.length}`); } },
    ],
  },
  'M10-CH': {
    sections: [sec('Save One Hour', [text('what', 'What you automated', { req: true }), num('minutes', 'Minutes saved per day', { req: true }), link('proof', 'Proof link (video or workflow)', { req: true })])],
    checks: [{ label: 'Working automation', fn: a => ok(has(a.proof) && (n(a.minutes) || 0) > 0, `${n(a.minutes) || 0} min a day`) }],
  },

  // ================= M11 =================
  'M11-A1': {
    sections: [
      sec('Your landing page', [sel('tool', 'Tool', ['Carrd', 'Systeme.io', 'Other'], { req: true }), link('url', 'Live link', { req: true }), text('headline', 'Headline', { req: true }), text('button', 'Button text', { req: true }), image('mobileShot', 'Screenshot on a phone', { req: true, max: 3 })]),
      sec('5-second test (ask someone who has never seen it)', [table('test', '', [col('answer', 'Their answer')], { rows: ['What does this page sell?', 'Who is it for?', 'What should I do next?', 'Would I trust it? Why?'], rowLabel: 'Question' })]),
      sec('What you improved', [table('ba', '', [col('what', 'What'), col('before', 'Before'), col('after', 'After')], { minRows: 3, maxRows: 10, addLabel: 'Add change' })]),
    ],
    checks: [
      { label: 'Passes 5-second test', fn: a => countOk(rows(a, 'test').filter(r => has(r?.answer)).length, 4, 'answers') },
      { label: 'Works on mobile', fn: a => ok(has(a.mobileShot)) },
      { label: 'Before/after shown', fn: a => countOk(filledRows(a, 'ba', ['before', 'after']).filter(r => has(r.before) && has(r.after)).length, 3, 'changes') },
    ],
  },
  'M11-A2': {
    sections: [
      sec('Your full funnel', [table('funnel', '', [col('what', 'What happens here')], { rows: ['Ad', 'Landing page', 'WhatsApp', 'Order', 'Review request'], rowLabel: 'Step' })]),
      sec('10 review replies', [table('replies', 'Name + sincere sorry + own it + fix with a date + private channel', [col('review', 'Review'), col('reply', 'Your reply', 'long')], { rows: ['Positive 1', 'Positive 2', 'Positive 3', 'Positive 4', 'Negative 1', 'Negative 2', 'Negative 3', 'Negative 4', 'Neutral 1', 'Neutral 2'], rowLabel: 'Type' })]),
    ],
    checks: [
      { label: 'Every funnel step shown', fn: a => countOk(rows(a, 'funnel').filter(r => has(r?.what)).length, 5, 'steps') },
      { label: '10 replies', fn: a => countOk(rows(a, 'replies').filter(r => has(r?.reply)).length, 10, 'replies') },
    ],
    self: ['Polite tone in every reply'],
  },
  'M11-CH': {
    sections: [sec('Conversion Climb', [num('visitors', 'Visitors', { req: true }), num('orders', 'Orders / leads', { req: true }), image('shots', 'Analytics screenshot', { req: true, max: 3 })])],
    checks: [{ label: 'At least 50 visitors', fn: a => { const v = n(a.visitors) || 0, o = n(a.orders) || 0; return ok(v >= 50, v ? `${v} visitors · ${(o / v * 100).toFixed(1)}% conversion` : ''); } }],
  },

  // ================= M12 =================
  'M12-A1': {
    sections: [
      sec('Client', [text('client', 'Client', { req: true }), text('goal', 'Goal (with a number)', { req: true })]),
      sec('What you did', [table('work', '', [col('channel', 'Channel'), col('done', 'Work done'), col('result', 'Result (with a number)')], { minRows: 4, maxRows: 12, addLabel: 'Add work' }), long('summary', 'Results summary', { req: true }), image('shots', 'Screenshots', { req: true, max: 10 })]),
      sec('Client and Demo Day', [long('quote', 'Client quote', { req: true }), link('slides', 'Demo Day slides link')]),
    ],
    checks: [
      { label: 'Real numbers', fn: a => countOk(filledRows(a, 'work', ['done']).filter(r => digit(r.result)).length, 4, 'results with numbers') },
      { label: 'Screenshots', fn: a => ok(has(a.shots)) },
      { label: 'Client quote', fn: a => ok(s(a.quote).length >= 15) },
    ],
  },
  'M12-A2': {
    sections: [sec('Portfolio', [link('url', 'Portfolio link', { req: true }), table('proofs', 'All 9 proofs of work, each with its result', [col('work', 'Work'), col('result', 'Result'), col('link', 'Link', 'link')], { rows: ['Proof 1', 'Proof 2', 'Proof 3', 'Proof 4', 'Proof 5', 'Proof 6', 'Proof 7', 'Proof 8', 'Proof 9'], rowLabel: '#' })])],
    checks: [
      { label: 'All 9 items', fn: a => countOk(rows(a, 'proofs').filter(r => has(r?.work)).length, 9, 'items') },
      { label: 'Result for each', fn: a => countOk(rows(a, 'proofs').filter(r => has(r?.work) && has(r?.result)).length, 9, 'results') },
    ],
    self: ['Opens fast on a phone'],
  },
  'M12-A3': {
    sections: [sec('Career profiles', [link('resume', 'Resume link (Drive or PDF link)', { req: true }), text('resumeLine', 'Best line from your resume', { req: true, ph: 'Ran Meta lead ads for a Rajkot shop — 112 leads at ₹27 CPL' }), link('linkedin', 'LinkedIn profile', { req: true }), sel('platform', 'Freelance platform', ['Fiverr', 'Upwork', 'Other'], { req: true }), link('gig', 'Live gig link', { req: true })])],
    checks: [
      { label: 'Results in resume', fn: a => ok(digit(a.resumeLine)) },
      { label: 'LinkedIn complete', fn: a => ok(/linkedin\.com/i.test(s(a.linkedin))) },
      { label: 'Gig live', fn: a => ok(/^https?:\/\//i.test(s(a.gig))) },
    ],
  },
  'M12-CH': {
    sections: [sec('Client Hunter Streak', [table('days', '10 helpful DMs a day', [col('sent', 'DMs sent', 'num'), col('replies', 'Replies', 'num')], { rows: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6'], rowLabel: 'Day' }), link('sheet', 'Tracking sheet link'), image('shots', 'Screenshots', { max: 6 })])],
    checks: [{ label: 'Full 6 days', fn: a => { const d = rows(a, 'days').filter(r => (n(r?.sent) || 0) >= 10).length; const rep = rows(a, 'days').reduce((t, r) => t + (n(r?.replies) || 0), 0); return ok(d >= 6, `${d}/6 days · ${rep} replies`); } }],
  },
};

// ---------- shared logic ----------
export const formFor = (code) => FORMS[code] || null;
export const formFields = (form) => (form?.sections || []).flatMap(x => x.fields);
export const tableRowCount = (f, v) => f.rows ? f.rows.length : Math.max(f.minRows || 1, Array.isArray(v) ? v.length : 0);
export const selectOpts = (c, answers) => (c.optsFrom ? c.optsFrom(answers || {}) : c.opts) || [];

// Which required fields are still empty, and the result of every automatic check
export function checkAnswers(code, answers) {
  const form = formFor(code); const a = answers || {};
  if (!form) return { missing: [], checks: [] };
  const missing = formFields(form).filter(f => f.req && !has(a[f.k])).map(f => f.label);
  const checks = (form.checks || []).map(c => { let r; try { r = c.fn(a); } catch { r = { ok: false, detail: '' }; } return { label: c.label, ok: !!r.ok, detail: r.detail || '' }; });
  return { missing, checks };
}

// Server side: keep only known fields, trimmed and size-limited. Image fields are returned separately for the file check.
export function cleanAnswers(code, answers) {
  const form = formFor(code); const a = answers && typeof answers === 'object' ? answers : {};
  const out = {}; const images = {};
  const str = (v, max) => String(v ?? '').slice(0, max);
  for (const f of formFields(form)) {
    const v = a[f.k];
    if (f.t === 'image') { images[f.k] = Array.isArray(v) ? v.slice(0, f.max || 6) : []; continue; }
    if (f.t === 'table') {
      const list = Array.isArray(v) ? v : [];
      const count = f.rows ? f.rows.length : Math.min(list.length, f.maxRows || 60);
      out[f.k] = Array.from({ length: count }, (_, i) => { const r = list[i] && typeof list[i] === 'object' ? list[i] : {}; const o = {}; for (const c of f.cols) if (c.t !== 'calc') o[c.k] = str(r[c.k], c.t === 'long' ? 2000 : 400); return o; });
      continue;
    }
    out[f.k] = str(v, f.t === 'long' ? 5000 : f.t === 'char' ? (f.max || 200) : 500);
  }
  return { answers: out, images };
}
