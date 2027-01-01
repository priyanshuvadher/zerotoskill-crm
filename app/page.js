'use client';

import { useState, useEffect, useCallback, useRef, Fragment } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import { browserNotify, requestNotifPermission } from '@/lib/notify';
import { can, PERMISSION_GROUPS, CONFIGURABLE_ROLES } from '@/lib/permissions';
import { formFor, formFields, checkAnswers, tableRowCount, selectOpts } from '@/lib/guide/forms';
import { downloadInstallmentReceipt, downloadFullReceipt, paymentForInstallment } from '@/lib/receipt';
import {
  LayoutDashboard, Users, UserPlus, GraduationCap, IndianRupee, BookOpen,
  LogOut, Plus, Menu, X, Search, Sparkles, Bell, ArrowUpRight,
  TrendingUp, Wallet, CheckCircle2, Clock, AlertCircle, Folder, FolderOpen,
  Phone, Mail, Star, ChevronRight, Kanban, List, Sheet, ArrowLeft,
  Edit3, Trash2, Eye, Download, CalendarDays, Settings, MessageSquare,
  Trophy, Heart, MessageCircle, Send, KeyRound, ShieldCheck, EyeOff,
  Receipt, Printer, HelpCircle, ThumbsUp, Flame, Award, UserCog,
  ChevronLeft, PanelLeftClose, PanelLeftOpen, Layers, Video, FileText,
  PlayCircle, ClipboardList, Upload, Zap, Percent, FolderPlus, Library,
  TrendingDown, PiggyBank, Tag, Building2, MapPin, Lock, RotateCcw, ArrowRight,
  Paperclip, Link2, Pin, Image as ImageIcon, FileArchive, FileSpreadsheet, FileVideo, CloudUpload,
  ExternalLink, CalendarClock, Globe, Hash, Pencil, Activity, Target, UsersRound,
  ChevronDown, Timer, Flag, Lightbulb, CheckSquare, Square, ListChecks,
} from 'lucide-react';

const API = '/api';

const ROLE_META = {
  super_admin: { label: 'Super Admin', chip: 'bg-orange-100 text-orange-800' },
  academic_manager: { label: 'Academic Manager', chip: 'bg-blue-100 text-blue-800' },
  faculty: { label: 'Faculty', chip: 'bg-emerald-100 text-emerald-800' },
  counselor: { label: 'Counselor', chip: 'bg-purple-100 text-purple-800' },
  sales_manager: { label: 'Sales Manager', chip: 'bg-amber-100 text-amber-800' },
  student: { label: 'Student', chip: 'bg-pink-100 text-pink-800' },
};

const STAGES = [
  { key: 'inquiry', label: 'Inquiry', dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-700' },
  { key: 'counseling', label: 'Counseling', dot: 'bg-blue-500', chip: 'bg-blue-100 text-blue-700' },
  { key: 'followup', label: 'Follow-up', dot: 'bg-amber-500', chip: 'bg-amber-100 text-amber-700' },
  { key: 'confirmed', label: 'Confirmed', dot: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-700' },
  { key: 'fees_pending', label: 'Fees Pending', dot: 'bg-orange-500', chip: 'bg-orange-100 text-orange-700' },
  { key: 'onboarded', label: 'Onboarded', dot: 'bg-lime-500', chip: 'bg-lime-100 text-lime-700' },
];

const api = async (path, opts = {}) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
};

const formatINR = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
const initials = (name) => (name || '').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

// ---------------- FILES: upload, preview & download (stored securely on the server) ----------------
const fmtSize = (b) => !b ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;
const isImageFile = (f) => /^image\//.test(f?.type || '') || /\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(f?.name || '');
const isPdfFile = (f) => (f?.type || '') === 'application/pdf' || /\.pdf$/i.test(f?.name || '');
const isVideoFile = (f) => /^video\//.test(f?.type || '') || /\.(mp4|mov|webm|mkv)$/i.test(f?.name || '');
function fileIcon(f) {
  if (isImageFile(f)) return ImageIcon;
  if (isVideoFile(f)) return FileVideo;
  if (/\.(xlsx?|csv|ods)$/i.test(f?.name || '')) return FileSpreadsheet;
  if (/\.(zip|rar|7z|tar|gz)$/i.test(f?.name || '')) return FileArchive;
  return FileText;
}
const blobCache = new Map();
async function fileBlobUrl(f) {
  if (blobCache.has(f.id)) return blobCache.get(f.id);
  const token = localStorage.getItem('token');
  const res = await fetch(`${API}/files/${f.id}?inline=1`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Could not open file'); }
  const url = URL.createObjectURL(await res.blob());
  blobCache.set(f.id, url);
  return url;
}
async function downloadAttachment(f) {
  try { const url = await fileBlobUrl(f); const a = document.createElement('a'); a.href = url; a.download = f.name || 'file'; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { toast.error(e.message); }
}
function uploadFiles(files, purpose, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    fd.append('purpose', purpose || 'general');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API}/files`);
    const token = localStorage.getItem('token');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => { let d = {}; try { d = JSON.parse(xhr.responseText); } catch {} if (xhr.status >= 200 && xhr.status < 300) resolve(d.files || []); else reject(new Error(d.error || (xhr.status === 413 ? 'File too large for the server' : 'Upload failed'))); };
    xhr.onerror = () => reject(new Error('Upload failed — check your internet connection'));
    xhr.send(fd);
  });
}

// Drag & drop / click-to-pick uploader. value = [{id,name,size,type}]
function FilePicker({ value = [], onChange, purpose = 'general', max = 10, hint = 'Images, PDF, Word, Excel, PPT, ZIP, video — up to 25 MB each' }) {
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [drag, setDrag] = useState(false);
  const pick = async (list) => {
    const arr = Array.from(list || []);
    if (!arr.length) return;
    if (value.length + arr.length > max) return toast.error(`Maximum ${max} files`);
    const big = arr.find(f => f.size > 25 * 1024 * 1024);
    if (big) return toast.error(`"${big.name}" is bigger than 25 MB`);
    setBusy(true); setPct(0);
    try { const up = await uploadFiles(arr, purpose, setPct); onChange([...value, ...up]); }
    catch (e) { toast.error(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <label onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}
        className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition ${drag ? 'border-[#EE5A28] bg-[#FFF0E9]' : 'border-[#E4E2DC] bg-[#F7F6F3] hover:border-[#EE5A28]/60'}`}>
        <input type="file" multiple className="hidden" disabled={busy} onChange={e => { pick(e.target.files); e.target.value = ''; }} />
        {busy ? <>
          <div className="text-sm font-extrabold">Uploading… {pct}%</div>
          <div className="w-full max-w-xs h-2 rounded-full bg-white overflow-hidden"><div className="h-full bg-[#EE5A28] transition-all" style={{ width: `${pct}%` }} /></div>
        </> : <>
          <span className="w-10 h-10 rounded-2xl bg-white flex items-center justify-center text-[#EE5A28]"><CloudUpload className="w-5 h-5" /></span>
          <span className="text-sm font-extrabold">Drop files here or <span className="text-[#EE5A28] underline">browse</span></span>
          <span className="text-[11px] text-[#6E6F76]">{hint}</span>
        </>}
      </label>
      {value.length > 0 && <AttachmentList files={value} onRemove={(id) => onChange(value.filter(f => f.id !== id))} />}
    </div>
  );
}

function AttachmentThumb({ f, onOpen }) {
  const [url, setUrl] = useState(blobCache.get(f.id) || null);
  useEffect(() => { let on = true; if (!url && isImageFile(f)) fileBlobUrl(f).then(u => on && setUrl(u)).catch(() => {}); return () => { on = false; }; }, [f.id]);
  return (
    <button type="button" onClick={onOpen} className="block w-full aspect-[4/3] rounded-xl overflow-hidden bg-[#F2F1EE]">
      {url ? <img src={url} alt={f.name} className="w-full h-full object-cover hover:scale-105 transition" /> : <span className="w-full h-full flex items-center justify-center"><ImageIcon className="w-6 h-6 text-[#A9AAB1]" /></span>}
    </button>
  );
}

// Shows files as chips (images as thumbnails). Click = preview (image / PDF / video) or download.
function AttachmentList({ files = [], onRemove, compact }) {
  const [preview, setPreview] = useState(null); // { f, url }
  if (!files?.length) return null;
  const open = async (f) => {
    if (isImageFile(f) || isPdfFile(f) || isVideoFile(f)) {
      try { setPreview({ f, url: await fileBlobUrl(f) }); } catch (e) { toast.error(e.message); }
    } else downloadAttachment(f);
  };
  const images = files.filter(isImageFile);
  const others = files.filter(f => !isImageFile(f));
  return (
    <div className="space-y-2">
      {images.length > 0 && (
        <div className={`grid gap-2 ${compact ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-4'}`}>
          {images.map(f => (
            <div key={f.id} className="relative group">
              <AttachmentThumb f={f} onOpen={() => open(f)} />
              {onRemove && <button type="button" onClick={() => onRemove(f.id)} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#17181C]/80 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>}
            </div>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {others.map(f => { const I = fileIcon(f); return (
            <div key={f.id} className="flex items-center gap-2.5 rounded-xl bg-[#F7F6F3] px-3 py-2">
              <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#EE5A28] flex-shrink-0"><I className="w-4 h-4" /></span>
              <button type="button" onClick={() => open(f)} className="flex-1 min-w-0 text-left"><span className="block text-sm font-bold truncate">{f.name}</span><span className="block text-[11px] text-[#6E6F76]">{fmtSize(f.size)}{isPdfFile(f) || isVideoFile(f) ? ' · tap to preview' : ''}</span></button>
              <button type="button" title="Download" onClick={() => downloadAttachment(f)} className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center"><Download className="w-4 h-4" /></button>
              {onRemove && <button type="button" title="Remove" onClick={() => onRemove(f.id)} className="w-8 h-8 rounded-lg hover:bg-white text-red-500 flex items-center justify-center"><X className="w-4 h-4" /></button>}
            </div>
          ); })}
        </div>
      )}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-4xl max-h-[94vh] overflow-hidden p-3">
          {preview && <>
            <DialogHeader className="px-2 pt-1"><DialogTitle className="text-base truncate pr-8">{preview.f.name}</DialogTitle></DialogHeader>
            <div className="rounded-xl bg-[#17181C] flex items-center justify-center overflow-hidden" style={{ height: '72vh' }}>
              {isImageFile(preview.f) && <img src={preview.url} alt={preview.f.name} className="max-w-full max-h-full object-contain" />}
              {isPdfFile(preview.f) && <iframe src={preview.url} title={preview.f.name} className="w-full h-full bg-white" />}
              {isVideoFile(preview.f) && <video src={preview.url} controls className="max-w-full max-h-full" />}
            </div>
            <DialogFooter className="px-2"><Button variant="outline" onClick={() => downloadAttachment(preview.f)}><Download className="w-4 h-4 mr-1" /> Download</Button><Button onClick={() => setPreview(null)}>Close</Button></DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LinkList({ links = [] }) {
  if (!links?.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {links.map((l, i) => (
        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-xl bg-[#F7F6F3] hover:bg-[#FFF0E9] px-3 py-2 transition">
          <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-[#2A4BB8] flex-shrink-0"><Link2 className="w-4 h-4" /></span>
          <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{l.label || l.url.replace(/^https?:\/\//, '')}</span>{l.label && <span className="block text-[11px] text-[#6E6F76] truncate">{l.url}</span>}</span>
          <ExternalLink className="w-4 h-4 text-[#84858C]" />
        </a>
      ))}
    </div>
  );
}

function LinkEditor({ value = [], onChange, placeholder = 'https://drive.google.com/…' }) {
  const [url, setUrl] = useState(''); const [label, setLabel] = useState('');
  const add = () => { const u = url.trim(); if (!/^https?:\/\//i.test(u)) return toast.error('Link must start with http:// or https://'); onChange([...value, { url: u, label: label.trim() }]); setUrl(''); setLabel(''); };
  return (
    <div className="space-y-2">
      <div className="flex gap-2 flex-wrap">
        <Input value={url} onChange={e => setUrl(e.target.value)} placeholder={placeholder} className="flex-[2] min-w-[180px]" onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())} />
        <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="Label (optional)" className="flex-1 min-w-[120px]" onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())} />
        <Button type="button" variant="outline" onClick={add}><Plus className="w-4 h-4" /> Add</Button>
      </div>
      {value.length > 0 && <div className="flex flex-col gap-1.5">{value.map((l, i) => (
        <div key={i} className="flex items-center gap-2 rounded-xl bg-[#F7F6F3] px-3 py-1.5 text-sm"><Link2 className="w-4 h-4 text-[#2A4BB8] flex-shrink-0" /><span className="flex-1 min-w-0 truncate font-semibold">{l.label || l.url}</span><button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} className="text-red-500"><X className="w-4 h-4" /></button></div>
      ))}</div>}
    </div>
  );
}

// Which sidebar page a user may open (decided by Super Admin in Roles & Permissions)
function canOpen(user, key) {
  if (!user) return false;
  switch (key) {
    case 'settings': return true;
    case 'users': case 'roles': return user.role === 'super_admin';
    case 'dashboard': return can(user, 'dashboard.view');
    case 'admissions': return can(user, 'admissions.view');
    case 'students': return can(user, 'students.view');
    case 'fees': return can(user, 'finance.view') || can(user, 'finance.collect') || can(user, 'finance.own_fees');
    case 'payments': return (can(user, 'finance.view') || can(user, 'finance.collect')) && can(user, 'finance.payments');
    case 'faculty': return can(user, 'faculty.view');
    case 'batches': return can(user, 'batches.view');
    case 'courses': return can(user, 'courses.view');
    case 'lms': return can(user, 'lms.view');
    case 'assignments': return can(user, 'assignments.view');
    case 'community': return can(user, 'community.view');
    case 'certificates': return can(user, 'certificates.issue') || can(user, 'certificates.own');
    default: return false;
  }
}

// Notify + toast helper
function notify(title, body) {
  toast.success(title, { description: body });
  // Only fire browser notification if user opted-in (default ON) AND permission granted
  if (typeof window !== 'undefined') {
    const pref = localStorage.getItem('zts_notif_pref');
    const optedIn = pref === null ? true : pref === 'on'; // default ON
    if (optedIn) browserNotify(title, body || '');
  }
}

// WhatsApp send helper
function openWhatsApp(phone, message) {
  const clean = (phone || '').replace(/\D/g, '');
  if (!clean) return toast.error('No phone number');
  const num = clean.length === 10 ? '91' + clean : clean;
  const url = `https://wa.me/${num}?text=${encodeURIComponent(message || '')}`;
  window.open(url, '_blank');
}

// ---------------- LOGIN ----------------
const ZTS_SKILLS = ['Meta Ads', 'Google Ads', 'SEO', 'Content Creation', 'Social Media', 'Branding', 'Copywriting', 'Analytics', 'Video Editing', 'Lead Generation', 'Canva', 'AI Tools'];

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [level, setLevel] = useState(0);

  useEffect(() => { api('/seed').catch(() => {}); }, []);

  // "Zero to Skill" level-up counter: 0 -> 100
  useEffect(() => {
    let raf; const start = performance.now(); const dur = 2200;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / dur);
      setLevel(Math.round(100 * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    const id = setTimeout(() => { raf = requestAnimationFrame(tick); }, 400);
    return () => { clearTimeout(id); cancelAnimationFrame(raf); };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem('token', r.token);
      localStorage.setItem('user', JSON.stringify(r.user));
      requestNotifPermission();
      onLogin(r.user);
    } catch (e) { toast.error(e.message); }
    setLoading(false);
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const rank = level < 25 ? 'Beginner' : level < 60 ? 'Learner' : level < 100 ? 'Practitioner' : 'Job-ready';
  const field = 'h-[56px] w-full rounded-[18px] border-[1.5px] border-[#ECEBE7] bg-[#F7F6F3] pl-[50px] pr-4 text-[15px] font-semibold text-[#17181C] placeholder:text-[#84858C] placeholder:font-medium outline-none transition focus:bg-white focus:border-[#EE5A28] focus:shadow-[0_0_0_3px_rgba(238,90,40,0.22)]';

  const Tape = ({ reverse, className, starClass }) => (
    <div className={`flex w-max ${reverse ? 'zts-marquee-rev' : 'zts-marquee'} ${className || ''}`}>
      {[0, 1].map(k => (
        <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
          {ZTS_SKILLS.map(sk => (
            <span key={sk} className="flex items-center gap-4 px-4 text-sm font-extrabold uppercase tracking-[0.14em] whitespace-nowrap">{sk}<span className={starClass}>✦</span></span>
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F2F1EE] text-[#17181C] p-3 sm:p-5 flex flex-col lg:flex-row gap-4 lg:gap-5">
      {/* Brand stage */}
      <section className="relative lg:flex-[1.3] min-h-[420px] lg:min-h-0 rounded-[32px] bg-[#17181C] text-white overflow-hidden flex flex-col" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)', backgroundSize: '22px 22px' }}>
        <span className="pointer-events-none absolute w-[460px] h-[460px] rounded-full bg-[#EE5A28] opacity-20 blur-[40px] -right-40 -top-44" />
        <span className="pointer-events-none absolute w-[380px] h-[380px] rounded-full bg-[#EE5A28] opacity-[0.12] blur-[60px] -left-36 bottom-10" />
        <header className="relative flex items-center gap-3 px-6 sm:px-9 pt-7">
          <span className="bg-white rounded-[15px] p-[3px] flex shadow-[4px_4px_0_#EE5A28]"><Image src="/logo.png" alt="Zero to Skill" width={46} height={46} className="w-[46px] h-[46px] rounded-xl object-contain" priority /></span>
          <span className="flex flex-col gap-0.5"><span className="font-extrabold text-lg tracking-tight">Zero to Skill</span><span className="text-[10px] font-extrabold text-[#FF7E4F] tracking-[0.24em]">LEARNING PLATFORM</span></span>
        </header>

        <div className="relative flex-1 flex flex-col justify-center px-6 sm:px-9 pt-6 pb-2">
          <span className="zts-rise text-xs font-extrabold tracking-[0.3em] text-[#A9AAB1]">YOUR JOURNEY STARTS HERE</span>
          <h1 className="mt-3.5 font-extrabold tracking-[-0.05em] leading-[0.86]">
            <span className="zts-rise block text-[clamp(64px,10vw,150px)] text-[#17181C]" style={{ textShadow: '2px 0 #fff, -2px 0 #fff, 0 2px #fff, 0 -2px #fff, 1.5px 1.5px #fff, -1.5px -1.5px #fff, 1.5px -1.5px #fff, -1.5px 1.5px #fff', animationDelay: '.05s' }}>ZERO</span>
            <span className="zts-rise flex items-center gap-4 my-2.5" style={{ animationDelay: '.15s' }}><span className="text-[clamp(28px,3vw,42px)] font-bold italic text-[#A9AAB1] tracking-tight">to</span><span className="h-[3px] w-[min(320px,40%)] rounded-full" style={{ background: 'linear-gradient(90deg,#EE5A28,transparent)' }} /></span>
            <span className="zts-rise block text-[clamp(64px,10vw,150px)] text-[#EE5A28]" style={{ textShadow: '1px 1px 0 #000, 2px 2px 0 #000, 3px 3px 0 #000, 4px 4px 0 #000, 5px 5px 0 #000, 6px 6px 0 #000, 7px 7px 0 #000, 8px 8px 0 #000', animationDelay: '.25s' }}>SKILL</span>
          </h1>

          <div className="zts-rise mt-7 max-w-[560px] rounded-3xl bg-white/[0.06] px-5 py-[18px] flex flex-col gap-2.5" style={{ animationDelay: '.4s' }}>
            <div className="flex justify-between items-end">
              <div className="flex flex-col gap-0.5"><span className="text-[11px] font-extrabold tracking-[0.22em] text-[#A9AAB1]">SKILL LEVEL</span><span className="text-[15px] font-extrabold">{rank}</span></div>
              <span className="text-[38px] font-extrabold tracking-[-0.04em] leading-none tabular-nums">{level}<span className="text-[#EE5A28]">%</span></span>
            </div>
            <div className="h-3.5 rounded-full bg-[#34363D] overflow-hidden"><div className="zts-bar h-full rounded-full" style={{ width: `${level}%` }} /></div>
            <div className="flex justify-between text-[10px] font-extrabold tracking-[0.14em] text-[#A9AAB1]"><span>DAY 1</span><span>PRACTICE</span><span>PROJECTS</span><span>JOB-READY</span></div>
          </div>
        </div>

        <div aria-hidden="true" className="relative h-[118px] mb-2 overflow-hidden">
          <div className="absolute -left-[5%] -right-[5%] top-3.5 -rotate-[2.5deg] bg-[#EE5A28] py-[11px] overflow-hidden"><Tape starClass="text-[#17181C]" /></div>
          <div className="absolute -left-[5%] -right-[5%] top-16 rotate-[1.5deg] bg-white text-[#17181C] py-[11px] overflow-hidden"><Tape reverse starClass="text-[#EE5A28]" /></div>
        </div>
      </section>

      {/* Form */}
      <section className="lg:flex-1 bg-white rounded-[32px] px-6 sm:px-8 py-10 flex items-center justify-center">
        <form onSubmit={submit} className="w-full max-w-[420px] flex flex-col gap-5 relative">
          <span className="absolute right-0 -top-3.5 rotate-6 flex items-center gap-1.5 bg-[#FFC93C] text-[#17181C] text-xs font-extrabold tracking-[0.06em] rounded-xl px-3 py-[7px] shadow-[0_6px_16px_rgba(224,161,0,0.3)]"><Zap className="w-3.5 h-3.5 fill-[#17181C]" />LEVEL UP</span>
          <span className="self-start flex items-center gap-2 text-xs font-extrabold bg-[#FFF0E9] text-[#8A3414] rounded-full px-3 py-[7px]"><span className="w-[7px] h-[7px] rounded-full bg-[#EE5A28]" />{greet}</span>
          <div className="flex flex-col gap-2">
            <h2 className="text-[44px] sm:text-[50px] font-extrabold tracking-[-0.045em] leading-[0.98]">Welcome<br />back.</h2>
            <p className="text-[15px] text-[#5C5D64]">Sign in to continue your learning dashboard.</p>
          </div>

          <label className="flex flex-col gap-2 text-xs font-extrabold tracking-[0.12em] text-[#3B3D45] mt-1.5">EMAIL ADDRESS
            <span className="relative flex">
              <Mail className="absolute left-[18px] top-[19px] w-[18px] h-[18px] text-[#6E6F76]" />
              <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@zerotoskill.in" className={field} />
            </span>
          </label>

          <label className="flex flex-col gap-2 text-xs font-extrabold tracking-[0.12em] text-[#3B3D45]">PASSWORD
            <span className="relative flex">
              <Lock className="absolute left-[18px] top-[19px] w-[18px] h-[18px] text-[#6E6F76]" />
              <input type={showPw ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" className={`${field} pr-[84px]`} />
              <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-[9px] top-[9px] text-xs font-extrabold tracking-normal px-3 py-2.5 rounded-xl bg-white text-[#17181C] shadow-[0_1px_3px_rgba(0,0,0,0.08)]">{showPw ? 'Hide' : 'Show'}</button>
            </span>
          </label>

          <button type="submit" disabled={loading} className="h-[58px] rounded-[18px] bg-[#EE5A28] hover:bg-[#D94A1A] disabled:opacity-80 text-white text-base font-extrabold flex items-center justify-center gap-2.5 shadow-[0_10px_24px_-8px_rgba(238,90,40,0.6)] transition">
            {loading ? <><span className="w-[18px] h-[18px] rounded-full border-[2.5px] border-white/35 border-t-white animate-spin" />Signing in…</> : <>Sign in <ArrowRight className="w-[18px] h-[18px]" strokeWidth={2.4} /></>}
          </button>

          <div className="flex justify-between items-center text-xs font-bold text-[#84858C] border-t border-[#ECEBE7] pt-4 mt-2">
            <span className="flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />Secure login</span>
            <span>© {new Date().getFullYear()} Zero to Skill</span>
          </div>
        </form>
      </section>
    </div>
  );
}

// ---------------- SIDEBAR ----------------
function Sidebar({ user, active, setActive, onLogout, open, setOpen, collapsed, setCollapsed }) {
  const groups = [
    { head: 'Overview', items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ] },
    { head: 'Growth', items: [
      { key: 'admissions', label: 'Admission CRM', icon: UserPlus },
      { key: 'students', label: 'Students', icon: GraduationCap },
    ] },
    { head: 'Money', items: [
      { key: 'fees', label: user.role === 'student' ? 'My Fees' : 'Fees & Finance', icon: IndianRupee },
      { key: 'payments', label: 'Payment History', icon: Wallet },
    ] },
    { head: 'Academics', items: [
      { key: 'faculty', label: 'Faculty', icon: Users },
      { key: 'batches', label: 'Batches', icon: BookOpen },
      { key: 'courses', label: 'Courses', icon: Library },
      { key: 'lms', label: user.role === 'student' ? 'My Courses' : 'LMS', icon: PlayCircle },
      { key: 'assignments', label: 'Assignments', icon: ClipboardList },
      { key: 'certificates', label: user.role === 'student' ? 'My Certificate' : 'Certificates', icon: Award },
    ] },
    { head: 'Admin', items: [
      { key: 'users', label: 'User Management', icon: UserCog },
      { key: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
      { key: 'community', label: 'Community', icon: MessageSquare },
      { key: 'settings', label: 'Settings', icon: Settings },
    ] },
  ].map(g => ({ ...g, items: g.items.filter(i => canOpen(user, i.key)) })).filter(g => g.items.length);
  const showHeads = groups.reduce((a, g) => a + g.items.length, 0) > 7;
  const width = collapsed ? 'lg:w-[84px]' : 'lg:w-[264px]';
  const avatarBg = { super_admin: 'bg-[#FFD9C8]', faculty: 'bg-[#D6F5E3]', counselor: 'bg-[#E5DEFF]', sales_manager: 'bg-[#FFF3C4]', academic_manager: 'bg-[#DCEBFF]', student: 'bg-[#FFE7DB]' }[user.role] || 'bg-[#FFE7DB]';

  return (
    <>
      {open && <div className="lg:hidden fixed inset-0 bg-[#17181C]/40 z-30" onClick={() => setOpen(false)} />}
      <aside className={`fixed lg:sticky top-0 lg:top-4 z-40 h-screen lg:h-[calc(100vh-2rem)] w-[272px] ${width} lg:ml-4 flex-shrink-0 transition-all duration-300 ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="h-full bg-white lg:rounded-[28px] border-r lg:border border-black/[0.04] flex flex-col py-5 px-3 text-[#17181C]">
          <div className={`flex items-center ${collapsed ? 'lg:justify-center' : 'justify-between'} px-2`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center flex-shrink-0 overflow-hidden ring-1 ring-black/5"><Image src="/logo.png" alt="Zero to Skill" width={40} height={40} className="w-full h-full object-contain" /></div>
              {!collapsed && (<div className="min-w-0 leading-tight"><div className="font-extrabold text-[15px] tracking-tight">Zero to Skill</div><div className="text-[11px] font-semibold text-[#6E6F76] truncate">{ROLE_META[user.role]?.label} workspace</div></div>)}
            </div>
            <button className="lg:hidden w-9 h-9 rounded-xl bg-[#F2F1EE] flex items-center justify-center" onClick={() => setOpen(false)} aria-label="Close menu"><X className="w-4 h-4" /></button>
          </div>

          <nav className="mt-4 flex-1 overflow-y-auto zts-scroll -mx-1 px-1" aria-label="Main">
            {groups.map(g => (
              <div key={g.head} className="mb-1">
                {showHeads && !collapsed && <div className="text-[10px] font-extrabold tracking-[0.16em] uppercase text-[#84858C] px-3.5 pt-3 pb-1.5">{g.head}</div>}
                {showHeads && collapsed && <div className="hidden lg:block h-px bg-[#F2F1EE] mx-3 my-2" />}
                <div className="space-y-0.5">
                  {g.items.map(({ key, label, icon: Icon }) => (
                    <button key={key} onClick={() => { setActive(key); setOpen(false); }} title={collapsed ? label : ''}
                      className={`w-full flex items-center gap-3 ${collapsed ? 'lg:justify-center lg:px-0' : ''} px-3.5 py-2.5 rounded-[14px] text-sm font-bold transition ${active === key ? 'bg-[#17181C] text-white' : 'text-[#5C5D64] hover:bg-[#F2F1EE] hover:text-[#17181C]'}`}>
                      <Icon className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.9} /><span className={`flex-1 text-left truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </nav>

          <button onClick={() => setCollapsed(c => !c)} className={`hidden lg:flex items-center gap-2 ${collapsed ? 'justify-center' : 'px-3.5'} py-2 mt-2 rounded-[14px] text-xs font-bold text-[#6E6F76] hover:bg-[#F2F1EE] hover:text-[#17181C]`}>
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <><PanelLeftClose className="w-4 h-4" /> Collapse menu</>}
          </button>

          <div className={`mt-2 pt-3 border-t border-[#F2F1EE] flex items-center gap-2.5 px-1.5 ${collapsed ? 'lg:flex-col' : ''}`}>
            <div className={`w-10 h-10 rounded-full ${avatarBg} flex items-center justify-center text-xs font-extrabold flex-shrink-0`}>{initials(user.name)}</div>
            <div className={`flex-1 min-w-0 ${collapsed ? 'lg:hidden' : ''}`}><div className="font-bold text-sm truncate">{user.name}</div><div className="text-xs text-[#6E6F76] truncate">{ROLE_META[user.role]?.label}</div></div>
            <button onClick={onLogout} aria-label="Log out" title="Log out" className="w-9 h-9 rounded-xl bg-[#F2F1EE] hover:bg-[#FFE7DB] flex items-center justify-center flex-shrink-0"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>
      </aside>
    </>
  );
}

// ---------------- FIELD HELPERS ----------------
const Section = ({ title, children }) => (<div className="mt-3"><div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">{title}</div><div className="grid grid-cols-2 gap-3">{children}</div></div>);
const Field = ({ label, children, full }) => (<div className={`space-y-1.5 ${full ? 'col-span-2' : ''}`}><Label className="text-xs">{label}</Label>{children}</div>);
const InfoCard = ({ title, items, full }) => (<div className={`p-4 rounded-xl border bg-white ${full ? 'md:col-span-2' : ''}`}><div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">{title}</div><div className="space-y-1.5 text-sm">{items.map(([k, v]) => v && <div key={k} className="flex gap-2"><span className="text-slate-500 min-w-24">{k}:</span><span className="font-medium">{v}</span></div>)}</div></div>);

// ---------------- useCourses hook ----------------
function useCourses() {
  const [courses, setCourses] = useState([]);
  useEffect(() => { api('/courses').then(r => setCourses(r.courses)).catch(() => {}); }, []);
  return courses;
}

// ---------------- DASHBOARD (Interactive & Creative) ----------------
function DonutChart({ collected, pending, total }) {
  const size = 180, stroke = 22, r = (size - stroke) / 2, C = 2 * Math.PI * r;
  const pct = total > 0 ? collected / total : 0;
  const dash = C * pct;
  return (
    <div className="relative flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#fee2e2" strokeWidth={stroke} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="url(#g1)" strokeWidth={stroke} strokeDasharray={`${dash} ${C-dash}`} strokeLinecap="round" style={{transition:'stroke-dasharray 1s ease-out'}} />
        <defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#f97316"/><stop offset="100%" stopColor="#ef4444"/></linearGradient></defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-[10px] uppercase text-slate-500 tracking-widest">Collected</div>
        <div className="text-2xl font-black bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-transparent">{Math.round(pct*100)}%</div>
        <div className="text-[10px] text-slate-500 mt-1">of {formatINR(total)}</div>
      </div>
    </div>
  );
}

function SparkLine({ data, color = '#f97316' }) {
  if (!data?.length) return null;
  const w = 100, h = 30, max = Math.max(...data), min = Math.min(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / range) * h}`).join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={color} opacity="0.15" />
    </svg>
  );
}

// ---------------- STUDENT HOME (student sees only their own info) ----------------
function StudentHome({ user, stats, goTo }) {
  const m = stats.mySummary || {};
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const [myAsg, setMyAsg] = useState([]);
  useEffect(() => { if (can(user, 'assignments.view')) api('/assignments/my').then(r => setMyAsg(r.assignments || [])).catch(() => {}); }, []);
  const pendingAsg = myAsg.filter(a => !a.mySubmission).sort((x, y) => String(x.dueDate).localeCompare(String(y.dueDate)));
  const feesClear = m.showFees ? (m.totalFee > 0 && m.pending <= 0) : null;
  const asgDone = (m.assignmentsTotal || 0) > 0 && (m.assignmentsSubmitted || 0) >= (m.assignmentsTotal || 0);
  const steps = [
    { label: 'Enrolled', sub: m.batchName || 'Welcome aboard', done: true, icon: GraduationCap },
    { label: 'Learning', sub: `${m.lessonsDone || 0} lessons done`, done: (m.lessonsDone || 0) > 0, icon: PlayCircle, go: 'lms' },
    { label: 'Assignments', sub: `${m.assignmentsSubmitted || 0}/${m.assignmentsTotal || 0} submitted`, done: asgDone, icon: ClipboardList, go: 'assignments' },
    ...(m.showFees ? [{ label: 'Fees', sub: feesClear ? 'All paid' : `${formatINR(m.pending)} pending`, done: feesClear, icon: IndianRupee, go: 'fees' }] : []),
    { label: 'Certificate', sub: 'After course completion', done: false, icon: Award, locked: true },
  ];
  const currentIdx = Math.max(0, steps.findIndex(st => !st.done));
  const level = Math.floor((m.xp || 0) / 100) + 1;
  const xpInLevel = (m.xp || 0) % 100;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-[28px] bg-white p-6 md:p-8 flex flex-col justify-between gap-6 min-h-[220px]">
          <div>
            <span className="inline-flex items-center gap-2 text-xs font-extrabold bg-[#FFF0E9] text-[#8A3414] rounded-full px-3 py-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#EE5A28]" />{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            <h1 className="mt-4 text-3xl md:text-[44px] font-extrabold tracking-[-0.04em] leading-[1.02]">{greeting}, {user.name.split(' ')[0]}.</h1>
            <p className="text-[#5C5D64] mt-2 text-[15px]">{m.course || 'Your course'}{m.batchName ? ` · ${m.batchName}` : ''}{m.mentorName ? ` · Mentor: ${m.mentorName}` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {canOpen(user, 'lms') && <Button onClick={() => goTo('lms')} className="bg-[#EE5A28] hover:bg-[#D94A1A] h-11 px-6"><PlayCircle className="w-4 h-4" /> Continue learning</Button>}
            {canOpen(user, 'assignments') && <Button variant="outline" onClick={() => goTo('assignments')} className="h-11 px-5"><ClipboardList className="w-4 h-4" /> My assignments</Button>}
          </div>
        </div>
        <button onClick={() => canOpen(user, 'community') && goTo('community')} className="text-left rounded-[28px] bg-[#17181C] text-white p-6 md:p-7 relative overflow-hidden flex flex-col justify-between min-h-[220px]">
          <span className="pointer-events-none absolute w-64 h-64 rounded-full bg-[#EE5A28] opacity-25 blur-[50px] -right-20 -top-20" />
          <div className="relative flex items-center justify-between"><span className="text-[11px] font-extrabold tracking-[0.2em] text-[#A9AAB1]">YOUR LEVEL</span><Trophy className="w-5 h-5 text-[#FFC93C]" /></div>
          <div className="relative"><div className="text-6xl font-extrabold tracking-[-0.05em] leading-none">L{level}</div><div className="mt-2 text-sm text-[#A9AAB1] font-semibold">{m.xp || 0} XP earned</div></div>
          <div className="relative"><div className="h-2.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-[#EE5A28]" style={{ width: `${xpInLevel}%` }} /></div><div className="mt-2 text-[11px] font-bold text-[#A9AAB1]">{100 - xpInLevel} XP to level {level + 1}</div></div>
        </button>
      </div>

      <div className="rounded-[28px] bg-white p-6 md:p-7">
        <div className="flex items-center justify-between mb-5"><div><div className="text-[11px] font-extrabold tracking-[0.18em] text-[#84858C]">YOUR JOURNEY</div><div className="text-lg font-extrabold tracking-tight mt-1">Zero → Skill roadmap</div></div><span className="text-xs font-extrabold bg-[#F2F1EE] rounded-full px-3 py-1.5">Step {Math.min(currentIdx + 1, steps.length)} of {steps.length}</span></div>
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((st, i) => {
            const current = i === currentIdx && !st.done;
            return (
              <button key={st.label} disabled={!st.go || !canOpen(user, st.go)} onClick={() => st.go && goTo(st.go)} className="text-left group disabled:cursor-default self-start min-w-0">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${st.done ? 'bg-[#1F8A5B] text-white' : current ? 'bg-[#EE5A28] text-white ring-4 ring-[#FFE7DB]' : 'bg-[#F2F1EE] text-[#84858C]'}`}>{st.done ? <CheckCircle2 className="w-4 h-4" /> : st.locked ? <Lock className="w-4 h-4" /> : <st.icon className="w-4 h-4" />}</span>
                  {i < steps.length - 1 && <span className={`h-1 flex-1 rounded-full ${st.done ? 'bg-[#1F8A5B]' : 'bg-[#F2F1EE]'}`} />}
                </div>
                <div className={`text-sm font-extrabold ${st.done || current ? 'text-[#17181C]' : 'text-[#6E6F76]'}`}>{st.label}</div>
                <div className="text-xs text-[#6E6F76] mt-0.5 hidden sm:block truncate">{st.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {m.showFees && (
          <button onClick={() => goTo('fees')} className="text-left rounded-3xl bg-white p-5 hover:-translate-y-0.5 transition">
            <span className="w-10 h-10 rounded-2xl bg-[#FDE8E8] text-[#B42318] flex items-center justify-center"><Wallet className="w-5 h-5" /></span>
            <div className={`mt-4 text-2xl md:text-3xl font-extrabold tracking-tight ${m.pending > 0 ? 'text-[#B42318]' : 'text-[#1F7A50]'}`}>{formatINR(m.pending)}</div>
            <div className="text-xs text-[#5C5D64] font-bold mt-0.5">My pending fees</div>
            {m.nextDue && <div className="text-[11px] text-[#6E6F76] mt-1.5">Next: {formatINR(m.nextDue.amount)} · due {m.nextDue.dueDate}</div>}
          </button>
        )}
        <button onClick={() => goTo('assignments')} className="text-left rounded-3xl bg-white p-5 hover:-translate-y-0.5 transition">
          <span className="w-10 h-10 rounded-2xl bg-[#FFF3C4] text-[#7A5A00] flex items-center justify-center"><ClipboardList className="w-5 h-5" /></span>
          <div className="mt-4 text-2xl md:text-3xl font-extrabold tracking-tight">{m.assignmentsSubmitted || 0}<span className="text-[#84858C]">/{m.assignmentsTotal || 0}</span></div>
          <div className="text-xs text-[#5C5D64] font-bold mt-0.5">Assignments submitted</div>
        </button>
        <button onClick={() => goTo('lms')} className="text-left rounded-3xl bg-white p-5 hover:-translate-y-0.5 transition">
          <span className="w-10 h-10 rounded-2xl bg-[#FFE7DB] text-[#B53C14] flex items-center justify-center"><PlayCircle className="w-5 h-5" /></span>
          <div className="mt-4 text-2xl md:text-3xl font-extrabold tracking-tight">{m.lessonsDone || 0}</div>
          <div className="text-xs text-[#5C5D64] font-bold mt-0.5">Lessons completed</div>
        </button>
        <button onClick={() => goTo('community')} className="text-left rounded-3xl bg-white p-5 hover:-translate-y-0.5 transition">
          <span className="w-10 h-10 rounded-2xl bg-[#E6F4EC] text-[#1F7A50] flex items-center justify-center"><Trophy className="w-5 h-5" /></span>
          <div className="mt-4 text-2xl md:text-3xl font-extrabold tracking-tight">{m.xp || 0}</div>
          <div className="text-xs text-[#5C5D64] font-bold mt-0.5">XP points</div>
        </button>
      </div>

      {pendingAsg.length > 0 && (
        <div className="rounded-[28px] bg-white p-6">
          <div className="flex items-center justify-between mb-3"><div className="text-lg font-extrabold tracking-tight">Up next</div><button onClick={() => goTo('assignments')} className="text-xs font-extrabold text-[#EE5A28] flex items-center gap-1">All assignments <ArrowRight className="w-3.5 h-3.5" /></button></div>
          <div className="divide-y divide-[#F2F1EE]">
            {pendingAsg.slice(0, 4).map(a => (
              <button key={a.id} onClick={() => goTo('assignments')} className="w-full flex items-center gap-4 py-3 text-left">
                <span className="w-10 h-10 rounded-2xl bg-[#F2F1EE] flex items-center justify-center flex-shrink-0"><FileText className="w-4 h-4" /></span>
                <span className="flex-1 min-w-0"><span className="block font-bold text-sm truncate">{a.title}</span><span className="block text-xs text-[#6E6F76] truncate">{a.batchName || 'Assignment'}{a.maxScore ? ` · ${a.maxScore} pts` : ''}</span></span>
                {a.dueDate && <span className="text-xs font-extrabold bg-[#FFF0E9] text-[#B4401A] rounded-full px-3 py-1 flex-shrink-0">Due {a.dueDate}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- MY FEES (student: only own pending amount) ----------------
function MyFees() {
  const [fees, setFees] = useState(null);
  const [payments, setPayments] = useState([]);
  useEffect(() => {
    api('/fees').then(r => setFees(r.fees)).catch(e => { toast.error(e.message); setFees([]); });
    api('/payments').then(r => setPayments(r.payments || [])).catch(() => setPayments([]));
  }, []);
  if (!fees) return <div className="text-slate-500 flex items-center justify-center h-64"><div className="animate-pulse">Loading...</div></div>;
  const total = fees.reduce((a, f) => a + (f.totalAmount || 0), 0);
  const paid = fees.reduce((a, f) => a + (f.paidAmount || 0), 0);
  const pending = fees.reduce((a, f) => a + (f.pendingAmount || 0), 0);
  const pct = total > 0 ? Math.round((paid / total) * 100) : 0;
  const allInst = fees.flatMap(f => (f.installments || []).map((i, idx) => ({ ...i, idx, course: f.course })));
  const nextInst = allInst.filter(i => !i.paid).sort((x, y) => String(x.dueDate).localeCompare(String(y.dueDate)))[0];
  const daysTo = nextInst?.dueDate ? Math.ceil((new Date(nextInst.dueDate) - new Date(new Date().toDateString())) / 86400000) : null;
  const statusLabel = total > 0 && pending <= 0 ? 'Fully paid' : paid > 0 ? 'Partially paid' : 'Not paid yet';
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="text-sm font-bold text-[#6E6F76]">{fees[0] ? `${fees[0].course}${fees[0].batchName ? ` · ${fees[0].batchName}` : ''}` : 'Your fee status'}</div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">My Fees</h1></div>
        <span className={`text-sm font-extrabold rounded-full px-4 py-2 ${pending <= 0 && total > 0 ? 'bg-[#E6F4EC] text-[#1F7A50]' : 'bg-[#FFF3C4] text-[#7A5A00]'}`}>Status: {statusLabel}</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 rounded-[28px] bg-white p-6 flex flex-wrap items-center gap-6">
          <div className="relative w-[132px] h-[132px] flex-shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90"><circle cx="60" cy="60" r={R} fill="none" stroke="#F2F1EE" strokeWidth="12" /><circle cx="60" cy="60" r={R} fill="none" stroke="#1F8A5B" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} /></svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-3xl font-extrabold tracking-tight">{pct}%</span><span className="text-xs font-bold text-[#6E6F76]">paid</span></div>
          </div>
          <div className="flex-1 min-w-[200px]">
            <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#6E6F76]">PENDING</div>
            <div className={`text-4xl font-extrabold tracking-[-0.03em] ${pending > 0 ? 'text-[#B42318]' : 'text-[#1F7A50]'}`}>{formatINR(pending)}</div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#F7F6F3] px-4 py-3"><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#6E6F76]">TOTAL FEE</div><div className="text-lg font-extrabold">{formatINR(total)}</div></div>
              <div className="rounded-2xl bg-[#F7F6F3] px-4 py-3"><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#6E6F76]">PAID SO FAR</div><div className="text-lg font-extrabold text-[#1F7A50]">{formatINR(paid)}</div></div>
            </div>
          </div>
        </div>
        <div className="lg:col-span-2 rounded-[28px] bg-[#17181C] text-white p-6 flex flex-col gap-3 relative overflow-hidden">
          <span className="pointer-events-none absolute w-56 h-56 rounded-full bg-[#EE5A28] opacity-25 blur-[50px] -right-16 -top-16" />
          {nextInst ? <>
            <div className="relative flex items-center justify-between"><span className="text-sm font-extrabold">Next installment</span>{daysTo !== null && <span className={`text-xs font-extrabold rounded-full px-3 py-1 ${daysTo < 0 ? 'bg-[#D64545]' : 'bg-white/10'}`}>{daysTo < 0 ? `${-daysTo} days overdue` : daysTo === 0 ? 'due today' : `in ${daysTo} days`}</span>}</div>
            <div className="relative"><div className="text-4xl font-extrabold tracking-[-0.03em]">{formatINR(nextInst.amount)}</div><div className="text-sm text-[#A9AAB1] mt-1">{nextInst.label} · due {nextInst.dueDate}</div></div>
            <div className="relative mt-auto text-xs text-[#A9AAB1] leading-relaxed">Pay at the Zero to Skill office (cash, UPI or card) and your counselor will update it here.</div>
          </> : <>
            <div className="relative text-sm font-extrabold">All clear</div>
            <div className="relative text-2xl font-extrabold tracking-tight">{total > 0 ? 'Every installment is paid. 🎉' : 'No fee plan yet'}</div>
            <div className="relative mt-auto text-xs text-[#A9AAB1]">Download your receipts below anytime.</div>
          </>}
        </div>
      </div>
      {allInst.length > 0 && (
        <div className="rounded-[28px] bg-white p-6">
          <div className="text-[17px] font-extrabold tracking-tight">Installment plan</div>
          <div className="mt-5 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(allInst.length, 6)}, minmax(0, 1fr))` }}>
            {allInst.slice(0, 6).map((i, k) => { const isNext = nextInst && i === nextInst; return (
              <div key={k} className="min-w-0">
                <div className="flex items-center gap-2"><span className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-extrabold flex-shrink-0 ${i.paid ? 'bg-[#1F8A5B] text-white' : isNext ? 'bg-[#EE5A28] text-white ring-4 ring-[#FFE7DB]' : 'bg-[#F2F1EE] text-[#6E6F76]'}`}>{i.paid ? <CheckCircle2 className="w-4 h-4" /> : k + 1}</span>{k < Math.min(allInst.length, 6) - 1 && <span className={`h-1 flex-1 rounded-full ${i.paid ? 'bg-[#1F8A5B]' : 'bg-[#F2F1EE]'}`} />}</div>
                <div className="mt-2 text-sm font-extrabold truncate">{i.label}</div>
                <div className="text-xs font-bold">{formatINR(i.amount)}</div>
                <div className="text-[11px] text-[#6E6F76]">{i.paid ? `Paid ${i.paidDate || ''}` : `Due ${i.dueDate}`}</div>
              </div>
            ); })}
          </div>
        </div>
      )}
      {fees.length === 0 && <Card className="rounded-3xl border-0 shadow-none"><CardContent className="p-8 text-center text-slate-500">No fee plan found yet.</CardContent></Card>}
      {fees.map(f => (
        <Card key={f.id} className="rounded-3xl border-0 shadow-none">
          <CardHeader className="flex-row items-center justify-between space-y-0 gap-2 flex-wrap"><div><CardTitle className="text-base">{f.course}</CardTitle><CardDescription>{f.batchName || ''}</CardDescription></div><div className="flex items-center gap-2"><Badge className={`border-0 ${f.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : f.status === 'partial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{f.status}</Badge>{(f.installments || []).some(i => i.paid) && <Button size="sm" onClick={() => downloadFullReceipt({ fee: f, payments })} className="bg-orange-500 hover:bg-orange-600 text-white"><Download className="w-4 h-4 mr-1" /> {f.status === 'paid' ? 'Full Receipt' : 'Fee Statement'}</Button>}</div></CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50"><TableRow><TableHead>Installment</TableHead><TableHead>Due Date</TableHead><TableHead>Amount</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Receipt</TableHead></TableRow></TableHeader>
              <TableBody>{(f.installments || []).map((i, idx) => (
                <TableRow key={idx}><TableCell className="text-sm">{i.label}</TableCell><TableCell className="text-sm">{i.dueDate}</TableCell><TableCell className="font-semibold">{formatINR(i.amount)}</TableCell><TableCell>{i.paid ? <Badge className="bg-emerald-100 text-emerald-800 border-0">Paid {i.paidDate || ''}</Badge> : <Badge className="bg-red-100 text-red-800 border-0">Pending</Badge>}</TableCell><TableCell className="text-right">{i.paid ? <Button size="sm" variant="outline" onClick={() => downloadInstallmentReceipt({ fee: f, payment: paymentForInstallment(payments, f, idx), installment: i })}><Download className="w-3.5 h-3.5 mr-1" /> Receipt</Button> : <span className="text-xs text-slate-400">—</span>}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ---------------- SUPER ADMIN INSIGHTS (visual dashboard) ----------------
const shortINRv = (n) => { n = Number(n) || 0; return n >= 10000000 ? `₹${(n / 10000000).toFixed(1)}Cr` : n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${Math.round(n / 1000)}k` : `₹${Math.round(n)}`; };
const INSIGHT_PALETTE = ['#EE5A28', '#17181C', '#1F8A5B', '#6D4AD6', '#E0A100', '#3561E0', '#D64545', '#0E9AA7'];

function TrendChart({ data }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = 300, P = { l: 8, r: 8, t: 24, b: 28 };
  const max = Math.max(1, ...data.map(d => d.amount));
  const maxAdm = Math.max(1, ...data.map(d => d.admissions));
  const x = (i) => P.l + (i * (W - P.l - P.r)) / Math.max(1, data.length - 1);
  const y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);
  const pts = data.map((d, i) => [x(i), y(d.amount)]);
  const path = pts.map((p, i) => {
    if (i === 0) return `M${p[0]},${p[1]}`;
    const [px, py] = pts[i - 1]; const cx = (px + p[0]) / 2;
    return `C${cx},${py} ${cx},${p[1]} ${p[0]},${p[1]}`;
  }).join(' ');
  const area = `${path} L${x(data.length - 1)},${H - P.b} L${x(0)},${H - P.b} Z`;
  const bw = (W - P.l - P.r) / data.length * 0.42;
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="ztsArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#EE5A28" stopOpacity="0.35" /><stop offset="100%" stopColor="#EE5A28" stopOpacity="0" /></linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map(g => <line key={g} x1={P.l} x2={W - P.r} y1={P.t + (1 - g) * (H - P.t - P.b)} y2={P.t + (1 - g) * (H - P.t - P.b)} stroke="#F2F1EE" strokeWidth="1" />)}
        {data.map((d, i) => d.admissions > 0 && <rect key={'a' + i} x={x(i) - bw / 2} y={H - P.b - (d.admissions / maxAdm) * 48} width={bw} height={(d.admissions / maxAdm) * 48} rx="4" fill="#17181C" opacity={hover === i ? 0.22 : 0.08} />)}
        <path d={area} fill="url(#ztsArea)" />
        <path d={path} fill="none" stroke="#EE5A28" strokeWidth="3" strokeLinecap="round" />
        {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={hover === i ? 6 : i === pts.length - 1 ? 5 : 0} fill="#fff" stroke="#EE5A28" strokeWidth="3" />)}
        {data.map((d, i) => <text key={'t' + i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fontWeight="700" fill={i === data.length - 1 ? '#EE5A28' : '#84858C'}>{d.label}</text>)}
        {data.map((d, i) => <rect key={'h' + i} x={x(i) - (W / data.length) / 2} y={0} width={W / data.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={P.t - 6} y2={H - P.b} stroke="#17181C" strokeDasharray="3 4" opacity="0.4" />}
      </svg>
      {h && <div className="absolute top-0 pointer-events-none rounded-2xl bg-[#17181C] text-white px-3 py-2 text-xs shadow-xl" style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 70px), calc(100% - 150px))` }}><div className="font-extrabold">{h.label} · {formatINR(h.amount)}</div><div className="text-[#A9AAB1]">{h.count} payments · {h.admissions} admissions</div></div>}
    </div>
  );
}

function RingStat({ pct, color = '#1F8A5B', track = '#F2F1EE', size = 150, stroke = 16, children }) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(Math.min(100, pct) / 100) * C} ${C}`} style={{ transition: 'stroke-dasharray 1s ease-out' }} /></svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

function AdminInsights({ data, showFinance, goTo }) {
  if (!data) return null;
  const bf = data.batchFinance || { rows: [], totals: {} };
  const T = bf.totals || {};
  const collectedPct = T.total > 0 ? Math.floor((T.paid / T.total) * 100) : 0;
  const modes = Object.entries(data.byMode || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const modeTotal = modes.reduce((a, [, v]) => a + v, 0) || 1;
  const modeLabel = { cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank', card: 'Card', cheque: 'Cheque' };
  const courses = Object.entries(data.byCourse || {}).sort((a, b) => b[1] - a[1]);
  const courseMax = Math.max(1, ...courses.map(([, v]) => v));
  const sources = Object.entries(data.leadSources || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const srcMax = Math.max(1, ...sources.map(([, v]) => v));
  const ac = data.academics || {};
  const gradedPct = ac.submissions ? Math.round((ac.graded / ac.submissions) * 100) : 0;
  const thisMonth = data.monthly?.[data.monthly.length - 1]?.amount || 0;
  const lastMonth = data.monthly?.[data.monthly.length - 2]?.amount || 0;
  const growth = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : null;
  const topBatches = (bf.rows || []).filter(r => r.total > 0).slice(0, 6);
  const bMax = Math.max(1, ...topBatches.map(r => r.total));
  const box = 'rounded-[28px] p-5 md:p-6';
  const card = `${box} bg-white`;
  const head = (eyebrow, title, action) => (<div className="flex items-start justify-between gap-3 mb-4"><div><div className="text-[11px] font-extrabold tracking-[0.18em] text-[#84858C]">{eyebrow}</div><div className="text-[17px] font-extrabold tracking-tight mt-0.5">{title}</div></div>{action}</div>);

  return (
    <div className="space-y-5">
      {showFinance && (
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className={`${card} lg:col-span-3 flex flex-col`}>
            {head('COLLECTIONS · LAST 12 MONTHS', 'Money coming in', <div className="text-right"><div className="text-2xl font-extrabold tracking-tight">{formatINR(thisMonth)}</div><div className={`text-xs font-extrabold ${growth === null ? 'text-[#84858C]' : growth >= 0 ? 'text-[#1F7A50]' : 'text-[#B42318]'}`}>{growth === null ? 'this month' : `${growth >= 0 ? '▲' : '▼'} ${Math.abs(growth)}% vs last month`}</div></div>)}
            <TrendChart data={data.monthly || []} />
            <div className="mt-2 flex items-center gap-4 text-[11px] font-bold text-[#6E6F76]"><span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded-full bg-[#EE5A28]" />Fees collected</span><span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#17181C]/20" />New admissions</span><span className="ml-auto">Tap a month for details</span></div>
            {(() => { const m = data.monthly || []; const sum = m.reduce((a, x) => a + x.amount, 0); const active = m.filter(x => x.amount > 0); const best = m.reduce((a, x) => x.amount > (a?.amount || 0) ? x : a, null); const adm = m.reduce((a, x) => a + x.admissions, 0); return (
              <div className="mt-auto pt-5 grid grid-cols-2 xl:grid-cols-4 gap-2.5">
                {[['12-MONTH TOTAL', shortINRv(sum)], ['AVG / MONTH', shortINRv(active.length ? sum / active.length : 0)], ['BEST MONTH', best ? `${best.label} · ${shortINRv(best.amount)}` : '—'], ['ADMISSIONS', adm]].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-[#F7F6F3] px-3.5 py-3"><div className="text-[10px] font-extrabold tracking-[0.12em] text-[#84858C]">{k}</div><div className="text-[15px] font-extrabold mt-0.5 truncate">{v}</div></div>
                ))}
              </div>
            ); })()}
          </div>
          <div className={`${box} lg:col-span-2 bg-[#17181C] text-white relative overflow-hidden`}>
            <span className="pointer-events-none absolute w-64 h-64 rounded-full bg-[#EE5A28] opacity-20 blur-[50px] -right-16 -top-16" />
            <div className="relative text-[11px] font-extrabold tracking-[0.18em] text-[#A9AAB1]">FEE HEALTH</div>
            <div className="relative mt-4 flex items-center gap-5 flex-wrap">
              <RingStat pct={collectedPct} color="#7EE2A8" track="rgba(255,255,255,0.1)"><div className="text-3xl font-extrabold tracking-tight">{collectedPct}%</div><div className="text-[11px] font-bold text-[#A9AAB1]">collected</div></RingStat>
              <div className="flex-1 min-w-[140px] space-y-2.5">
                <div><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#A9AAB1]">RECEIVED</div><div className="text-xl font-extrabold text-[#7EE2A8]">{formatINR(T.paid)}</div></div>
                <div><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#A9AAB1]">PENDING</div><div className="text-xl font-extrabold text-[#FF9A8A]">{formatINR(T.pending)}</div></div>
                <div><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#A9AAB1]">TOTAL FEES</div><div className="text-base font-extrabold">{formatINR(T.total)}</div></div>
              </div>
            </div>
            <div className="relative mt-5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#D64545]/25 px-3.5 py-3"><div className="text-[10px] font-extrabold tracking-[0.12em] text-[#FFB4A8]">OVERDUE</div><div className="text-lg font-extrabold">{formatINR(data.overdue)}</div></div>
              <div className="rounded-2xl bg-white/[0.08] px-3.5 py-3"><div className="text-[10px] font-extrabold tracking-[0.12em] text-[#A9AAB1]">DUE IN 30 DAYS</div><div className="text-lg font-extrabold">{formatINR(data.dueSoon)}</div></div>
            </div>
            <div className="relative mt-3 flex gap-1.5 text-[11px] font-extrabold">
              <span className="rounded-full bg-[#1F8A5B] px-2.5 py-1">{data.feeStatus?.paid || 0} fully paid</span>
              <span className="rounded-full bg-[#E0A100] text-[#17181C] px-2.5 py-1">{data.feeStatus?.partial || 0} partial</span>
              <span className="rounded-full bg-white/15 px-2.5 py-1">{data.feeStatus?.pending || 0} not paid</span>
            </div>
          </div>
        </section>
      )}

      {showFinance && (
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className={`${card} lg:col-span-3`}>
            {head('BATCH-WISE FINANCE', 'Paid vs pending by batch', <button onClick={() => goTo('fees')} className="text-xs font-extrabold text-[#EE5A28]">Full report →</button>)}
            {topBatches.length === 0 ? <div className="text-sm text-[#6E6F76] py-8 text-center">No fee plans yet</div> : (
              <div className="space-y-3.5">
                {topBatches.map(r => { const pct = r.total ? Math.floor((r.paid / r.total) * 100) : 0; return (
                  <div key={r.batchId || 'none'}>
                    <div className="flex items-center justify-between gap-2 text-sm"><span className="font-extrabold truncate">{r.name}</span><span className="text-xs font-extrabold text-[#5C5D64] flex-shrink-0">{shortINRv(r.paid)} / {shortINRv(r.total)} · <span className={pct >= 75 ? 'text-[#1F7A50]' : pct >= 40 ? 'text-[#7A5A00]' : 'text-[#B42318]'}>{pct}%</span></span></div>
                    <div className="mt-1.5 h-3 rounded-full bg-[#F2F1EE] overflow-hidden" style={{ width: `${Math.max(25, (r.total / bMax) * 100)}%` }}><div className="h-full flex"><div className="h-full bg-[#1F8A5B]" style={{ width: `${pct}%` }} /><div className="h-full bg-[#F4B4A6]" style={{ width: `${100 - pct}%` }} /></div></div>
                    <div className="mt-1 text-[11px] font-semibold text-[#6E6F76]">{r.students} students · {shortINRv(r.pending)} pending{r.overdue ? ` · ${shortINRv(r.overdue)} overdue` : ''}</div>
                  </div>
                ); })}
              </div>
            )}
          </div>
          <div className={`${card} lg:col-span-2`}>
            {head('PAYMENT MODES', 'How students pay')}
            {modes.length === 0 ? <div className="text-sm text-[#6E6F76] py-8 text-center">No payments yet</div> : <>
              <div className="h-5 rounded-full overflow-hidden flex">{modes.map(([m, v], i) => <div key={m} style={{ width: `${(v / modeTotal) * 100}%`, background: INSIGHT_PALETTE[i % INSIGHT_PALETTE.length] }} title={`${modeLabel[m] || m}: ${formatINR(v)}`} />)}</div>
              <div className="mt-4 space-y-2.5">{modes.map(([m, v], i) => (
                <div key={m} className="flex items-center gap-3"><span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: INSIGHT_PALETTE[i % INSIGHT_PALETTE.length] }} /><span className="flex-1 text-sm font-bold">{modeLabel[m] || m}</span><span className="text-sm font-extrabold">{formatINR(v)}</span><span className="w-11 text-right text-xs font-extrabold text-[#6E6F76]">{Math.round((v / modeTotal) * 100)}%</span></div>
              ))}</div>
            </>}
            {(data.dueList || []).length > 0 && <div className="mt-5 pt-4 border-t border-[#F2F1EE]">
              <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] mb-2">UPCOMING DUES</div>
              <div className="space-y-2">{data.dueList.slice(0, 4).map((d, i) => (
                <div key={i} className="flex items-center gap-2.5 text-sm"><span className="text-[11px] font-extrabold rounded-lg bg-[#FFF0E9] text-[#B4401A] px-2 py-1 w-[58px] text-center flex-shrink-0">{new Date(d.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span><span className="flex-1 min-w-0 truncate font-bold">{d.studentName}<span className="text-[#84858C] font-semibold"> · {d.batchName}</span></span><span className="font-extrabold">{shortINRv(d.amount)}</span></div>
              ))}</div>
            </div>}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className={card}>
          {head('STUDENTS', 'Enrolment by course', <span className="text-2xl font-extrabold tracking-tight">{data.totals?.students || 0}</span>)}
          <div className="space-y-3">{courses.map(([c, n], i) => (
            <div key={c}><div className="flex justify-between text-sm"><span className="font-bold truncate pr-2">{c}</span><span className="font-extrabold">{n}</span></div><div className="mt-1 h-2.5 rounded-full bg-[#F2F1EE] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(n / courseMax) * 100}%`, background: INSIGHT_PALETTE[i % INSIGHT_PALETTE.length] }} /></div></div>
          ))}{!courses.length && <div className="text-sm text-[#6E6F76] text-center py-6">No students yet</div>}</div>
        </div>
        <div className={card}>
          {head('ADMISSIONS', 'Where leads come from', <span className="text-2xl font-extrabold tracking-tight">{data.totals?.leads || 0}</span>)}
          <div className="flex flex-wrap gap-2">{sources.map(([src, n], i) => { const w = 0.55 + (n / srcMax) * 0.45; return (
            <span key={src} className="rounded-2xl px-3 py-2 font-extrabold flex items-center gap-2" style={{ background: i === 0 ? '#17181C' : '#F2F1EE', color: i === 0 ? '#fff' : '#17181C', fontSize: `${Math.round(11 + w * 6)}px` }}>{src}<span className={`text-[11px] rounded-full px-1.5 ${i === 0 ? 'bg-[#EE5A28]' : 'bg-white'}`}>{n}</span></span>
          ); })}{!sources.length && <div className="text-sm text-[#6E6F76] text-center py-6 w-full">No leads yet</div>}</div>
        </div>
        <div className={card}>
          {head('ACADEMICS', 'Assignments & grading', <button onClick={() => goTo('assignments')} className="text-xs font-extrabold text-[#EE5A28]">Open →</button>)}
          <div className="flex items-center gap-5">
            <RingStat pct={gradedPct} color="#6D4AD6" size={96} stroke={11}><div className="text-2xl font-extrabold">{gradedPct}%</div><div className="text-[10px] font-bold text-[#6E6F76]">graded</div></RingStat>
            <div className="space-y-1.5 text-sm min-w-0">
              <div><span className="text-2xl font-extrabold">{ac.assignments || 0}</span> <span className="font-bold text-[#6E6F76]">assignments</span></div>
              <div><span className="text-2xl font-extrabold">{ac.submissions || 0}</span> <span className="font-bold text-[#6E6F76]">submissions</span></div>
              <div><span className="text-2xl font-extrabold">{(ac.submissions || 0) - (ac.graded || 0)}</span> <span className="font-bold text-[#6E6F76]">to grade</span></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Dashboard({ user, goTo }) {
  const [stats, setStats] = useState(null);
  const [payments, setPayments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [asgs, setAsgs] = useState([]);
  const [showFees, setShowFees] = useState(false);
  const [insights, setInsights] = useState(null);
  useEffect(() => { api('/dashboard/stats').then(setStats).catch(() => {}); }, []);
  useEffect(() => { if (user?.role === 'super_admin') api('/dashboard/insights').then(setInsights).catch(() => {}); }, [user?.id]);
  useEffect(() => {
    if (!user || user.role === 'student') return;
    if (can(user, 'batches.view') || can(user, 'finance.view')) api('/batches').then(r => setBatches(r.batches || [])).catch(() => {});
    if (can(user, 'finance.view') && can(user, 'finance.payments')) api('/payments').then(r => setPayments(r.payments || [])).catch(() => {});
    if (can(user, 'assignments.view')) api('/assignments').then(r => setAsgs(r.assignments || [])).catch(() => {});
  }, [user?.id]);
  if (!stats) return <div className="text-slate-500 flex items-center justify-center h-96"><div className="animate-pulse font-bold">Loading dashboard…</div></div>;
  if (user.role === 'student') return <StudentHome user={user} stats={stats} goTo={goTo} />;
  const hasFinance = !!stats.access?.finance;
  // Super Admin: fee figures stay hidden on the dashboard until they tap "Show fees"
  const feesHidden = user.role === 'super_admin' && hasFinance && !showFees;
  const showFinance = hasFinance && !feesHidden;
  const showLeads = !!stats.access?.leads;
  const today = new Date();
  const hour = today.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const nameParts = String(user.name || '').split(' ');
  const firstName = /^(prof|dr|mr|ms|mrs)\.?$/i.test(nameParts[0]) ? nameParts.slice(0, 2).join(' ') : nameParts[0];
  const roleLine = { super_admin: 'Institute overview', academic_manager: 'Academics overview', counselor: 'Admissions & collections', sales_manager: 'Your pipeline', faculty: 'Your teaching day' }[user.role] || 'Overview';

  // Last 6 months of collections from real payments
  const months = Array.from({ length: 6 }).map((_, i) => { const d = new Date(today.getFullYear(), today.getMonth() - 5 + i, 1); return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleString('en-US', { month: 'short' }), amt: 0 }; });
  for (const p of payments) { const k = String(p.paidAt || p.date || '').slice(0, 7); const m = months.find(x => x.key === k); if (m) m.amt += Number(p.amount) || 0; }
  const maxMonth = Math.max(1, ...months.map(m => m.amt));
  const shortINR = (n) => n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1)}L` : n >= 1000 ? `₹${Math.round(n / 1000)}k` : formatINR(n);
  const collectedPct = (stats.totalRevenue + stats.pendingRevenue) > 0 ? Math.round((stats.totalRevenue / (stats.totalRevenue + stats.pendingRevenue)) * 100) : 0;

  const kpis = [
    { label: 'Total students', value: stats.totalStudents, sub: `${stats.totalBatches || 0} batches running`, go: 'students', show: true },
    { label: 'Active leads', value: stats.totalLeads, sub: `${stats.todaysFollowups || 0} follow-ups today`, go: 'admissions', show: showLeads },
    { label: 'Collected', value: formatINR(stats.totalRevenue), sub: `${collectedPct}% of total fees`, go: 'fees', show: showFinance, tone: 'text-[#1F7A50]' },
    { label: 'Pending fees', value: formatINR(stats.pendingRevenue), sub: 'Across all batches', go: 'fees', show: showFinance, tone: 'text-[#B42318]' },
    { label: user.role === 'faculty' ? 'My batches' : 'Batches', value: stats.totalBatches || 0, sub: user.role === 'faculty' ? 'Assigned to you' : `${stats.totalFaculty || 0} mentors teaching`, go: 'batches', show: !showFinance },
    { label: 'Assignments', value: asgs.length, sub: `${asgs.reduce((a, x) => a + (x.submissionsCount || 0), 0)} submissions received`, go: 'assignments', show: !showFinance && asgs.length > 0 },
    { label: 'Courses', value: stats.totalCourses || 0, sub: 'Live programs', go: 'courses', show: !showFinance && !showLeads },
  ].filter(k => k.show).slice(0, 4);
  const funnelMax = Math.max(1, ...STAGES.map(s => stats.pipelineCount?.[s.key] || 0));
  const recentPays = payments.slice(0, 5);
  const methodLabel = (m) => ({ cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank', card: 'Card', cheque: 'Cheque' }[m] || m || '—');
  const avatarTones = ['bg-[#FFE7DB] text-[#B53C14]', 'bg-[#E6F4EC] text-[#1F7A50]', 'bg-[#E5DEFF] text-[#4B3BA8]', 'bg-[#FFF3C4] text-[#7A5A00]', 'bg-[#DCEBFF] text-[#1D4E89]'];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-sm font-bold text-[#6E6F76]">{today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · {roleLine}</div>
          <h1 className="mt-1 text-3xl md:text-[40px] font-extrabold tracking-[-0.04em] leading-tight">{greeting}, <span className="text-[#EE5A28]">{firstName}</span></h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          {showLeads && <Button variant="outline" onClick={() => goTo('admissions')} className="h-11 px-5"><UserPlus className="w-4 h-4" /> New lead</Button>}
          {user.role === 'super_admin' && hasFinance && <Button variant="outline" onClick={() => setShowFees(v => !v)} className="h-11 px-5">{showFees ? <><EyeOff className="w-4 h-4" /> Hide fees</> : <><Eye className="w-4 h-4" /> Show fees</>}</Button>}
          {can(user, 'students.manage') && <Button onClick={() => goTo('students')} className="h-11 px-5 bg-[#EE5A28] hover:bg-[#D94A1A] text-white"><Plus className="w-4 h-4" /> Add student</Button>}
        </div>
      </header>

      {feesHidden && (
        <button onClick={() => setShowFees(true)} className="w-full text-left rounded-[24px] bg-white px-5 py-4 flex items-center gap-4 flex-wrap hover:ring-2 hover:ring-[#EE5A28]/30 transition">
          <span className="w-11 h-11 rounded-2xl bg-[#FFE7DB] text-[#B53C14] flex items-center justify-center flex-shrink-0"><IndianRupee className="w-5 h-5" /></span>
          <span className="flex-1 min-w-[200px]"><span className="block font-extrabold">Fees & collections are hidden</span><span className="block text-sm text-[#6E6F76]">Collected, pending, monthly chart and recent payments — tap to show</span></span>
          <span className="flex items-center gap-2 text-sm font-extrabold text-[#EE5A28]"><Eye className="w-4 h-4" /> Show fees</span>
        </button>
      )}

      {showLeads && stats.todaysFollowups > 0 && (
        <button onClick={() => goTo('admissions')} className="w-full text-left rounded-[24px] bg-[#17181C] text-white px-5 py-4 flex items-center gap-4 flex-wrap">
          <span className="w-11 h-11 rounded-2xl bg-[#EE5A28] flex items-center justify-center flex-shrink-0"><Zap className="w-5 h-5" /></span>
          <span className="flex-1 min-w-[200px]"><span className="block font-extrabold text-[17px]">{stats.todaysFollowups} follow-ups due today</span><span className="block text-sm text-[#A9AAB1]">Call them from the Admission CRM before the day ends</span></span>
          <span className="text-sm font-extrabold text-[#FF9A73]">Open follow-ups →</span>
        </button>
      )}

      <section className={`grid grid-cols-2 gap-4 ${{ 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' }[kpis.length] || 'lg:grid-cols-4'}`}>
        {kpis.map((k, i) => (
          <button key={k.label} onClick={() => canOpen(user, k.go) && goTo(k.go)} className="text-left rounded-[24px] bg-white p-5 hover:-translate-y-0.5 transition">
            <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-[#5C5D64]">{k.label}</span><ArrowUpRight className="w-4 h-4 text-[#84858C]" /></div>
            <div className={`mt-3 text-2xl md:text-[30px] font-extrabold tracking-[-0.03em] ${k.tone || ''}`}>{k.value}</div>
            <div className="mt-1 text-xs font-semibold text-[#6E6F76]">{k.sub}</div>
          </button>
        ))}
      </section>

      {insights && <AdminInsights data={insights} showFinance={showFinance} goTo={goTo} />}

      <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {showFinance && !insights && (
          <div className="lg:col-span-3 rounded-[28px] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="text-[17px] font-extrabold tracking-tight">Fee collection</div><div className="text-sm text-[#6E6F76]">Collected per month, last 6 months</div></div>
              <div className="flex gap-2 text-xs font-bold"><span className="rounded-full bg-[#E6F4EC] text-[#1F7A50] px-3 py-1.5">Collected {formatINR(stats.totalRevenue)}</span><span className="rounded-full bg-[#FDE8E8] text-[#B42318] px-3 py-1.5">Pending {formatINR(stats.pendingRevenue)}</span></div>
            </div>
            <div className="mt-6 flex items-end gap-3 h-52">
              {months.map((m, i) => (
                <button key={m.key} onClick={() => canOpen(user, 'payments') && goTo('payments')} className="flex-1 h-full flex flex-col items-center justify-end gap-2 group">
                  <span className="text-[11px] font-extrabold text-[#55565C]">{m.amt ? shortINR(m.amt) : '—'}</span>
                  <span className={`w-full max-w-[56px] rounded-[14px] transition ${!m.amt ? 'bg-[#F2F1EE]' : i === months.length - 1 ? 'bg-[#EE5A28]' : 'bg-[#17181C] group-hover:bg-[#3D3E44]'}`} style={{ height: `${Math.max(6, (m.amt / maxMonth) * 100)}%` }} />
                  <span className={`text-xs font-bold ${i === months.length - 1 ? 'text-[#EE5A28]' : 'text-[#6E6F76]'}`}>{m.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {showLeads && (
          <div className={`${showFinance && !insights ? 'lg:col-span-2' : 'lg:col-span-5'} rounded-[28px] bg-white p-6 flex flex-col`}>
            <div className="flex items-center justify-between"><div className="text-[17px] font-extrabold tracking-tight">Admissions funnel</div><button onClick={() => goTo('admissions')} className="text-xs font-extrabold text-[#EE5A28]">Open CRM →</button></div>
            <div className="mt-4 space-y-2.5 flex-1">
              {STAGES.map(s => { const n = stats.pipelineCount?.[s.key] || 0; return (
                <button key={s.key} onClick={() => goTo('admissions')} className="w-full flex items-center gap-3 text-left">
                  <span className="w-24 text-xs font-bold text-[#55565C] truncate">{s.label}</span>
                  <span className="flex-1 h-8 rounded-[10px] bg-[#F2F1EE] overflow-hidden flex items-center">{n > 0 ? <span className="h-full rounded-[10px] bg-[#17181C] flex items-center justify-end px-2.5 text-[11px] font-extrabold text-white" style={{ width: `${Math.max(12, (n / funnelMax) * 100)}%` }}>{n}</span> : <span className="px-3 text-[11px] font-bold text-[#84858C]">0</span>}</span>
                </button>
              ); })}
            </div>
            <div className="mt-4 pt-4 border-t border-[#F2F1EE] text-sm text-[#5C5D64]">Inquiry → Onboarded conversion: <b className="text-[#17181C]">{stats.conversionRate || 0}%</b></div>
          </div>
        )}
      </section>

      <section className={`grid grid-cols-1 gap-5 ${{ 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-2' }[1 + (batches.length > 0 ? 1 : 0) + (asgs.length > 0 ? 1 : 0) + (showFinance && can(user, 'finance.payments') ? 1 : 0)]}`}>
        {showFinance && can(user, 'finance.payments') && (
          <div className="rounded-[28px] bg-white p-6">
            <div className="flex items-center justify-between mb-3"><div className="text-[17px] font-extrabold tracking-tight">Recent payments</div><button onClick={() => goTo('payments')} className="text-xs font-extrabold text-[#EE5A28]">All →</button></div>
            {recentPays.length === 0 ? <div className="text-sm text-[#6E6F76] py-6 text-center">No payments yet</div> : (
              <div className="divide-y divide-[#F2F1EE]">
                {recentPays.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-extrabold flex-shrink-0 ${avatarTones[i % avatarTones.length]}`}>{initials(p.studentName)}</span>
                    <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{p.studentName}</span><span className="block text-xs text-[#6E6F76] truncate">{methodLabel(p.method)} · {String(p.paidAt || '').slice(0, 10)}</span></span>
                    <span className="text-sm font-extrabold text-[#1F7A50]">{formatINR(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {batches.length > 0 && (
          <div className="rounded-[28px] bg-white p-6">
            <div className="flex items-center justify-between mb-3"><div className="text-[17px] font-extrabold tracking-tight">Batches</div>{canOpen(user, 'batches') && <button onClick={() => goTo('batches')} className="text-xs font-extrabold text-[#EE5A28]">All →</button>}</div>
            <div className="space-y-4">
              {batches.slice(0, 4).map(b => { const cap = Number(b.capacity) || 0; const pct = cap ? Math.min(100, Math.round(((b.studentsCount || 0) / cap) * 100)) : 0; return (
                <div key={b.id}>
                  <div className="flex items-center justify-between gap-3"><span className="text-sm font-bold truncate">{b.name}</span><span className="text-xs font-extrabold text-[#5C5D64] flex-shrink-0">{b.studentsCount || 0}{cap ? `/${cap}` : ''} seats</span></div>
                  <div className="mt-1.5 h-2 rounded-full bg-[#F2F1EE] overflow-hidden"><div className="h-full rounded-full bg-[#EE5A28]" style={{ width: `${cap ? pct : 100}%`, opacity: cap ? 1 : 0.25 }} /></div>
                  <div className="mt-1 text-[11px] font-semibold text-[#6E6F76] truncate">{b.facultyName || 'No mentor'}{b.timing ? ` · ${b.timing}` : ''}</div>
                </div>
              ); })}
            </div>
          </div>
        )}
        {asgs.length > 0 && (
          <div className="rounded-[28px] bg-white p-6">
            <div className="flex items-center justify-between mb-3"><div className="text-[17px] font-extrabold tracking-tight">Assignments</div><button onClick={() => goTo('assignments')} className="text-xs font-extrabold text-[#EE5A28]">Open →</button></div>
            <div className="divide-y divide-[#F2F1EE]">
              {asgs.slice(0, 5).map(a => (
                <button key={a.id} onClick={() => goTo('assignments')} className="w-full flex items-center gap-3 py-2.5 text-left">
                  <span className="w-9 h-9 rounded-2xl bg-[#FFF3C4] text-[#7A5A00] flex items-center justify-center flex-shrink-0"><ClipboardList className="w-4 h-4" /></span>
                  <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{a.title}</span><span className="block text-xs text-[#6E6F76] truncate">{a.batchName || '—'}{a.dueDate ? ` · due ${a.dueDate}` : ''}</span></span>
                  <span className="text-xs font-extrabold rounded-full bg-[#F2F1EE] px-2.5 py-1 flex-shrink-0">{a.submissionsCount || 0} in</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="rounded-[28px] bg-white p-6">
          <div className="flex items-center justify-between mb-3"><div className="text-[17px] font-extrabold tracking-tight">Recent admissions</div>{canOpen(user, 'students') && <button onClick={() => goTo('students')} className="text-xs font-extrabold text-[#EE5A28]">All →</button>}</div>
          {(stats.recentStudents || []).length === 0 ? <div className="text-sm text-[#6E6F76] py-6 text-center">No students yet</div> : (
            <div className="divide-y divide-[#F2F1EE]">
              {stats.recentStudents.map((s, i) => (
                <div key={s.id} className="flex items-center gap-3 py-2.5">
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-extrabold flex-shrink-0 ${avatarTones[(i + 2) % avatarTones.length]}`}>{initials(s.name)}</span>
                  <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{s.name}</span><span className="block text-xs text-[#6E6F76] truncate">{s.batch || s.course}</span></span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              { k: 'admissions', l: 'New lead', i: UserPlus }, { k: 'students', l: 'New student', i: GraduationCap },
              { k: 'fees', l: 'Collect fees', i: IndianRupee }, { k: 'lms', l: 'LMS', i: PlayCircle },
            ].filter(a => canOpen(user, a.k)).map(a => (
              <button key={a.k} onClick={() => goTo(a.k)} className="flex items-center gap-2 rounded-2xl bg-[#F2F1EE] hover:bg-[#FFE7DB] px-3 py-2.5 text-xs font-extrabold transition"><a.i className="w-4 h-4" />{a.l}</button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

// ---------------- STUDENT FORM ----------------
function StudentFormDialog({ open, setOpen, existing, batches, courses, folders, onSaved, currentUser }) {
  const empty = { firstName: '', lastName: '', dob: '', gender: 'Male', aadhaar: '', email: '', phone: '', address: '', city: '', state: '', pincode: '', parentName: '', parentPhone: '', parentOccupation: '', source: 'Instagram', course: courses[0]?.name || '', batchId: '', installmentCount: 3, folderId: '', password: 'student@123', totalAmount: '', certificateName: '', pronoun: 'he' };
  const [form, setForm] = useState(empty);
  const [certTouched, setCertTouched] = useState(false);
  const [pronounTouched, setPronounTouched] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const autoCertName = (f) => `${f.firstName || ''} ${f.lastName || ''}`.trim().toUpperCase();
  const autoPronoun = (g) => (String(g || '').toLowerCase() === 'female' ? 'she' : 'he');
  const setNamePart = (k, v) => setForm(f => { const n = { ...f, [k]: v }; if (!certTouched) n.certificateName = autoCertName(n); return n; });
  const setGender = (v) => setForm(f => ({ ...f, gender: v, ...(pronounTouched ? {} : { pronoun: autoPronoun(v) }) }));
  useEffect(() => {
    if (existing) {
      setForm({ ...empty, installmentCount: 3, ...existing, password: '', certificateName: existing.certificateName || autoCertName(existing), pronoun: existing.pronoun || autoPronoun(existing.gender) });
      setCertTouched(!!existing.certificateName); setPronounTouched(!!existing.pronoun);
    } else { setForm({ ...empty, course: courses[0]?.name || '' }); setCertTouched(false); setPronounTouched(false); }
  }, [existing, open, courses]);
  const showFinance = can(currentUser, 'finance.view') || can(currentUser, 'finance.collect');

  const submit = async () => {
    if (!form.firstName || !form.lastName || !form.email || !form.course) return toast.error('Name, email and course required');
    try {
      if (existing) { await api(`/students/${existing.id}`, { method: 'PATCH', body: JSON.stringify(form) }); notify('Student updated', form.firstName + ' ' + form.lastName); }
      else { await api('/students', { method: 'POST', body: JSON.stringify(form) }); notify('New student added', `${form.firstName} enrolled in ${form.course}`); }
      setOpen(false); onSaved();
    } catch (e) { toast.error(e.message); }
  };

  const filteredBatches = batches.filter(b => b.course === form.course);
  const canSeePw = can(currentUser, 'students.view_passwords');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{existing ? 'Edit Student' : 'Add New Student'}</DialogTitle><DialogDescription>Auto-generates fee based on course + installment plan.</DialogDescription></DialogHeader>
        <Section title="Personal Information">
          <Field label="First Name *"><Input value={form.firstName} onChange={e => setNamePart('firstName', e.target.value)} /></Field>
          <Field label="Last Name *"><Input value={form.lastName} onChange={e => setNamePart('lastName', e.target.value)} /></Field>
          <Field label="Date of Birth"><Input type="date" value={form.dob} onChange={e => set('dob', e.target.value)} /></Field>
          <Field label="Gender"><Select value={form.gender} onValueChange={setGender}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['Male','Female','Other'].map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Aadhaar Number" full><Input value={form.aadhaar} onChange={e => set('aadhaar', e.target.value)} /></Field>
        </Section>
        <div className="mt-3 rounded-2xl bg-[#FFF6F1] border border-[#FFE7DB] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#B53C14] uppercase tracking-widest mb-3"><Award className="w-4 h-4" /> Certificate details</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5 sm:col-span-2"><Label className="text-xs">Name on certificate</Label>
              <Input value={form.certificateName || ''} onChange={e => { setCertTouched(true); set('certificateName', e.target.value.toUpperCase()); }} placeholder="Auto from first + last name" className="font-bold tracking-wide" />
              <div className="text-[11px] text-slate-500 flex items-center gap-2">{certTouched ? <>Edited manually · <button type="button" className="font-bold text-[#EE5A28]" onClick={() => { setCertTouched(false); set('certificateName', autoCertName(form)); }}>Use full name</button></> : 'Filled automatically from the student name — edit if the spelling should differ.'}</div>
            </div>
            <div className="space-y-1.5"><Label className="text-xs">He / She on certificate</Label>
              <div className="flex gap-1.5 rounded-full bg-white border p-1">
                {['he', 'she'].map(pr => <button key={pr} type="button" onClick={() => { setPronounTouched(true); set('pronoun', pr); }} className={`flex-1 h-8 rounded-full text-sm font-bold capitalize transition ${form.pronoun === pr ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{pr}</button>)}
              </div>
              <div className="text-[11px] text-slate-500">{pronounTouched ? 'Set manually' : 'Auto from gender'}</div>
            </div>
          </div>
        </div>
        <Section title="Contact Information">
          <Field label="Email *"><Input type="email" value={form.email} onChange={e => set('email', e.target.value)} /></Field>
          <Field label="Mobile Number"><Input value={form.phone} onChange={e => set('phone', e.target.value)} /></Field>
          <Field label="Residential Address" full><Textarea rows={2} value={form.address} onChange={e => set('address', e.target.value)} /></Field>
          <Field label="City"><Input value={form.city} onChange={e => set('city', e.target.value)} /></Field>
          <Field label="State"><Input value={form.state} onChange={e => set('state', e.target.value)} /></Field>
          <Field label="Pin Code"><Input value={form.pincode} onChange={e => set('pincode', e.target.value)} /></Field>
        </Section>
        <Section title="Parent Details">
          <Field label="Full Name"><Input value={form.parentName} onChange={e => set('parentName', e.target.value)} /></Field>
          <Field label="Contact Number"><Input value={form.parentPhone} onChange={e => set('parentPhone', e.target.value)} /></Field>
          <Field label="Occupation" full><Input value={form.parentOccupation} onChange={e => set('parentOccupation', e.target.value)} /></Field>
        </Section>
        <Section title="Enrollment">
          <Field label="Source"><Select value={form.source} onValueChange={v => set('source', v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['Instagram','Facebook','YouTube','Google Ads','LinkedIn','Referral','Website','Walk-in','WhatsApp'].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Course *"><Select value={form.course} onValueChange={v => { set('course', v); set('batchId', ''); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}{c.fee !== undefined ? ` · ${formatINR(c.fee)}` : ''}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Batch"><Select value={form.batchId || 'none'} onValueChange={v => set('batchId', v === 'none' ? '' : v)}><SelectTrigger><SelectValue placeholder={filteredBatches.length ? 'Select batch' : 'Create batch first'} /></SelectTrigger><SelectContent><SelectItem value="none">— No Batch —</SelectItem>{filteredBatches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Folder (optional)"><Select value={form.folderId || 'none'} onValueChange={v => set('folderId', v === 'none' ? '' : v)}><SelectTrigger><SelectValue placeholder="No folder" /></SelectTrigger><SelectContent><SelectItem value="none">No folder</SelectItem>{folders.filter(f => f.type === 'student').map(f => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent></Select></Field>
          {showFinance && !existing && <><Field label="Total Fee Amount (₹)" full>
            <Input type="number" min="0" placeholder="Enter amount manually (e.g. 45000). Leave empty to use course default" value={form.totalAmount} onChange={e => set('totalAmount', e.target.value)} />
            <div className="text-[11px] text-slate-500 mt-1">This will be reflected in Fees & Finance module. Split into installments below.</div>
          </Field>
          <Field label="Number of Installments" full>
            <RadioGroup value={String(form.installmentCount)} onValueChange={v => set('installmentCount', Number(v))} className="flex gap-3 pt-1">
              {[1,2,3].map(n => <label key={n} className={`flex items-center gap-2 cursor-pointer border rounded-full px-4 py-1.5 ${form.installmentCount === n ? 'border-orange-500 bg-orange-50' : ''}`}><RadioGroupItem value={String(n)} /><span>{n === 1 ? 'Full (1 payment)' : `${n} Installments`}</span></label>)}
            </RadioGroup>
          </Field></>}
          {canSeePw && !existing && <Field label="Login Password" full><Input value={form.password} onChange={e => set('password', e.target.value)} /></Field>}
          {canSeePw && existing && <Field label="Reset Password (leave blank)" full><Input placeholder="New password" value={form.password || ''} onChange={e => set('password', e.target.value)} /></Field>}
        </Section>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">{existing ? 'Update' : 'Add Student'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- STUDENT DETAIL ----------------
function StudentDetailDialog({ student, open, setOpen, onEdit, onDelete, currentUser }) {
  const [fees, setFees] = useState(null);
  const showFinance = can(currentUser, 'finance.view') || can(currentUser, 'finance.collect');
  useEffect(() => { setFees(null); if (!student || !showFinance) return; api('/fees').then(r => setFees(r.fees.filter(f => f.studentId === student.id))).catch(() => {}); }, [student, showFinance]);
  if (!student) return null;
  const canSeePw = can(currentUser, 'students.view_passwords');
  const canManage = can(currentUser, 'students.manage');
  const sendWA = () => openWhatsApp(student.phone, `Hi ${student.firstName || student.name}, this is Zero to Skill Institute. How can we help you today?`);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-4">
            <Avatar className="w-16 h-16"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-lg font-bold">{initials(student.name)}</AvatarFallback></Avatar>
            <div className="flex-1"><DialogTitle className="text-2xl">{student.name}</DialogTitle><DialogDescription asChild><div className="flex items-center gap-2 mt-1"><Badge className="bg-orange-100 text-orange-800 border-0">{student.course}</Badge>{student.batchName && <Badge variant="secondary">{student.batchName}</Badge>}</div></DialogDescription></div>
            <Button onClick={sendWA} size="sm" className="bg-emerald-500 hover:bg-emerald-600 text-white"><MessageCircle className="w-4 h-4 mr-1" /> WhatsApp</Button>
          </div>
        </DialogHeader>
        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <InfoCard title="Personal Info" items={[['DOB', student.dob], ['Gender', student.gender], ['Aadhaar', student.aadhaar]]} />
          <InfoCard title="Contact" items={[['Email', student.email], ['Phone', student.phone], ['City', student.city], ['State', student.state], ['Pincode', student.pincode]]} />
          <InfoCard title="Address" items={[['Residence', student.address]]} full />
          <InfoCard title="Parent" items={[['Name', student.parentName], ['Phone', student.parentPhone], ['Occupation', student.parentOccupation]]} />
          <InfoCard title="Enrollment" items={[['Source', student.source], ['Mentor', student.mentorName], ['Enrolled', (student.enrollmentDate || '').slice(0,10)]]} />
        </div>
        {canSeePw && student.plainPassword && (
          <div className="mt-4 p-4 rounded-xl bg-orange-50 border border-orange-200">
            <div className="flex items-center gap-2 text-sm"><KeyRound className="w-4 h-4 text-orange-600" /><span className="font-semibold">Login Credentials</span></div>
            <div className="mt-2 grid grid-cols-2 gap-3 text-sm"><div><span className="text-slate-500">Email:</span> <span className="font-mono">{student.email}</span></div><div><span className="text-slate-500">Password:</span> <span className="font-mono font-bold">{student.plainPassword}</span></div></div>
          </div>
        )}
        {fees && fees.length > 0 && (<div className="mt-4"><div className="text-xs font-bold text-slate-500 uppercase mb-2">Fees</div>{fees.map(f => (<div key={f.id} className="p-4 rounded-xl border bg-slate-50 space-y-2"><div className="flex items-center justify-between"><div className="font-semibold">{formatINR(f.totalAmount)} · {f.installmentCount || 3} installment(s)</div><Badge className={`border-0 ${f.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : f.status === 'partial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{f.status}</Badge></div><div className="text-sm text-slate-600">Paid: <span className="text-emerald-600 font-medium">{formatINR(f.paidAmount)}</span> · Pending: <span className="text-red-500 font-medium">{formatINR(f.pendingAmount)}</span></div></div>))}</div>)}
        <DialogFooter className="flex-wrap gap-2">{canManage && <><Button variant="outline" onClick={() => { onEdit(student); setOpen(false); }}><Edit3 className="w-4 h-4 mr-1" /> Edit</Button><Button variant="outline" className="text-red-600" onClick={() => { onDelete(student); setOpen(false); }}><Trash2 className="w-4 h-4 mr-1" /> Delete</Button></>}<Button onClick={() => setOpen(false)}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- CREATE FOLDER DIALOG ----------------
function CreateFolderDialog({ open, setOpen, type, onCreated }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('orange');
  const submit = async () => { if (!name) return toast.error('Name required'); try { await api('/folders', { method: 'POST', body: JSON.stringify({ name, type, color }) }); notify('Folder created', name); setOpen(false); setName(''); onCreated(); } catch (e) { toast.error(e.message); } };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent><DialogHeader><DialogTitle>Create New Folder</DialogTitle></DialogHeader>
        <div className="space-y-3"><Field label="Folder Name" full><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. VIP Students / High Value Leads" /></Field>
          <Field label="Color" full><div className="flex gap-2">{['orange','blue','emerald','pink','purple','amber'].map(c => <button key={c} onClick={() => setColor(c)} className={`w-8 h-8 rounded-full bg-${c}-500 ${color === c ? 'ring-2 ring-offset-2 ring-slate-900' : ''}`} />)}</div></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">Create</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- STUDENTS ----------------
function Students({ currentUser }) {
  const [students, setStudents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [folders, setFolders] = useState([]);
  const courses = useCourses();
  const [openBatchId, setOpenBatchId] = useState(null);
  const [openFolderId, setOpenFolderId] = useState(null);
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [detailStudent, setDetailStudent] = useState(null);

  const load = async () => {
    const [s, b, f] = await Promise.all([api('/students'), api('/batches'), api('/folders?type=student').catch(() => ({ folders: [] }))]);
    setStudents(s.students); setBatches(b.batches); setFolders(f.folders);
  };
  useEffect(() => { load(); }, []);

  const del = async (s) => { if (!confirm('Delete ' + s.name + '?')) return; try { await api(`/students/${s.id}`, { method: 'DELETE' }); notify('Deleted', s.name); load(); } catch (e) { toast.error(e.message); } };
  const canManage = can(currentUser, 'students.manage');

  const filteredStudents = students.filter(s => { if (!search) return true; const q = search.toLowerCase(); return s.name?.toLowerCase().includes(q) || s.email?.toLowerCase().includes(q) || s.phone?.includes(search); });

  const openBatch = openBatchId ? batches.find(b => b.id === openBatchId) : null;
  const openFolder = openFolderId ? folders.find(f => f.id === openFolderId) : null;
  const inBatch = openBatchId ? filteredStudents.filter(s => s.batchId === openBatchId) : [];
  const inFolder = openFolderId ? filteredStudents.filter(s => s.folderId === openFolderId) : [];
  const unassigned = filteredStudents.filter(s => !s.batchId);
  const showList = openBatch || openFolder || openBatchId === '__unassigned__';
  const listData = openFolder ? inFolder : openBatch ? inBatch : openBatchId === '__unassigned__' ? unassigned : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          {showList ? (<><Button variant="ghost" size="sm" onClick={() => { setOpenBatchId(null); setOpenFolderId(null); }} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><FolderOpen className="w-7 h-7 text-orange-500" /> {openFolder?.name || openBatch?.name || 'Unassigned'}</h1><p className="text-slate-500">{listData.length} students</p></>) : (<><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Students</h1><p className="text-slate-500">{students.length} total · {batches.length} batches · {folders.length} folders</p></>)}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input placeholder="Search..." className="pl-9 w-56 rounded-full bg-white border-0 h-11" value={search} onChange={e => setSearch(e.target.value)} /></div>
          {!showList && canManage && <Button variant="outline" onClick={() => setFolderOpen(true)} className="rounded-full"><FolderPlus className="w-4 h-4 mr-1" /> New Folder</Button>}
          {canManage && <Button onClick={() => { setEditStudent(null); setAddOpen(true); }} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Student</Button>}
        </div>
      </div>

      {!showList && (
        <>
          {folders.length > 0 && (
            <div>
              <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Custom Folders</div>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {folders.map(f => { const count = students.filter(s => s.folderId === f.id).length; return (
                  <button key={f.id} onClick={() => setOpenFolderId(f.id)} className="text-left group">
                    <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden"><div className={`h-24 bg-gradient-to-br from-${f.color}-400 to-${f.color}-600 relative`}><Folder className="absolute right-4 bottom-4 w-16 h-16 text-white/20" /></div><CardContent className="p-4"><div className="font-bold text-lg">{f.name}</div><div className="mt-3 text-sm"><span className="font-bold">{count}</span> <span className="text-slate-500">students</span></div></CardContent></Card>
                  </button>
                );})}
              </div>
            </div>
          )}
          <div>
            <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Batch Folders</div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {batches.map(b => { const count = students.filter(s => s.batchId === b.id).length; return (
                <button key={b.id} onClick={() => setOpenBatchId(b.id)} className="text-left group">
                  <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden"><div className="h-24 bg-gradient-to-br from-orange-500 to-orange-600 relative"><Folder className="absolute right-4 bottom-4 w-16 h-16 text-white/20" /><div className="absolute top-4 left-4 text-white/90 text-xs font-semibold">{b.course}</div></div><CardContent className="p-4"><div className="font-bold text-lg">{b.name}</div><div className="text-xs text-slate-500 mt-0.5">Mentor: {b.facultyName || '—'}</div><div className="flex items-center justify-between mt-3"><div className="flex items-center gap-1 text-sm"><GraduationCap className="w-4 h-4 text-orange-500" /><span className="font-bold">{count}</span><span className="text-slate-500">students</span></div><ChevronRight className="w-4 h-4 text-slate-400" /></div></CardContent></Card>
                </button>
              );})}
              {unassigned.length > 0 && (<button onClick={() => setOpenBatchId('__unassigned__')} className="text-left group"><Card className="rounded-2xl border-2 border-dashed hover:shadow-md transition overflow-hidden"><div className="h-24 bg-slate-100 relative"><Folder className="absolute right-4 bottom-4 w-16 h-16 text-slate-300" /></div><CardContent className="p-4"><div className="font-bold text-lg">Unassigned</div><div className="text-xs text-slate-500 mt-0.5">No batch</div><div className="mt-3 text-sm"><span className="font-bold">{unassigned.length}</span> <span className="text-slate-500">students</span></div></CardContent></Card></button>)}
            </div>
          </div>
        </>
      )}

      {showList && (
        <Card className="rounded-3xl border-0 shadow-none"><CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50"><TableRow><TableHead>Student</TableHead><TableHead>Course</TableHead><TableHead>Batch</TableHead><TableHead>City</TableHead><TableHead>Contact</TableHead><TableHead>Source</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {listData.map(s => (
                <TableRow key={s.id} className="cursor-pointer" onClick={() => setDetailStudent(s)}>
                  <TableCell><div className="flex items-center gap-3"><Avatar className="w-9 h-9"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs font-bold">{initials(s.name)}</AvatarFallback></Avatar><div><div className="font-medium">{s.name}</div><div className="text-xs text-slate-500">{s.email}</div></div></div></TableCell>
                  <TableCell><Badge variant="secondary" className="text-[10px]">{s.course || '—'}</Badge></TableCell>
                  <TableCell className="text-sm">{s.batchName || '—'}</TableCell>
                  <TableCell className="text-sm">{s.city || '—'}</TableCell>
                  <TableCell className="text-sm">{s.phone || '—'}</TableCell>
                  <TableCell><Badge variant="outline" className="text-[10px]">{s.source || '—'}</Badge></TableCell>
                  <TableCell><div className="flex gap-1" onClick={e => e.stopPropagation()}>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-emerald-600" onClick={() => openWhatsApp(s.phone, `Hi ${s.firstName || s.name}, Zero to Skill here.`)}><MessageCircle className="w-3.5 h-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setDetailStudent(s)}><Eye className="w-3.5 h-3.5" /></Button>
                    {canManage && <><Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setEditStudent(s); setAddOpen(true); }}><Edit3 className="w-3.5 h-3.5" /></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-red-500" onClick={() => del(s)}><Trash2 className="w-3.5 h-3.5" /></Button></>}
                  </div></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <StudentFormDialog open={addOpen} setOpen={setAddOpen} existing={editStudent} batches={batches} courses={courses} folders={folders} onSaved={load} currentUser={currentUser} />
      <StudentDetailDialog student={detailStudent} open={!!detailStudent} setOpen={(o) => !o && setDetailStudent(null)} onEdit={s => { setEditStudent(s); setAddOpen(true); }} onDelete={del} currentUser={currentUser} />
      <CreateFolderDialog open={folderOpen} setOpen={setFolderOpen} type="student" onCreated={load} />
    </div>
  );
}

// ---------------- ADMISSIONS ----------------
function Admissions({ currentUser }) {
  const [leads, setLeads] = useState([]);
  const [followups, setFollowups] = useState([]);
  const [managers, setManagers] = useState([]);
  const [view, setView] = useState('kanban');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [managerFilter, setManagerFilter] = useState('all');
  const [dateQuickFilter, setDateQuickFilter] = useState('all'); // all | today | yesterday | this_week | this_month
  const [addOpen, setAddOpen] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [activeMonth, setActiveMonth] = useState('all');
  const [detailLead, setDetailLead] = useState(null);
  const [customStages, setCustomStages] = useState(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(localStorage.getItem('zts_custom_stages') || '[]'); } catch { return []; }
  });
  const courses = useCourses();
  const isSalesManager = currentUser?.role === 'sales_manager';
  const isAdminLike = ['super_admin', 'academic_manager', 'counselor'].includes(currentUser?.role);

  const ALL_STAGES = [...STAGES, ...customStages];

  const persistStages = (list) => { setCustomStages(list); localStorage.setItem('zts_custom_stages', JSON.stringify(list)); };
  const addStage = () => {
    const name = prompt('New Kanban column name (e.g. "Trial Booked", "Not Interested")');
    if (!name || !name.trim()) return;
    const key = 'custom_' + Date.now();
    const palette = [{dot:'bg-purple-500',chip:'bg-purple-100 text-purple-700'},{dot:'bg-pink-500',chip:'bg-pink-100 text-pink-700'},{dot:'bg-cyan-500',chip:'bg-cyan-100 text-cyan-700'},{dot:'bg-fuchsia-500',chip:'bg-fuchsia-100 text-fuchsia-700'},{dot:'bg-teal-500',chip:'bg-teal-100 text-teal-700'}];
    const c = palette[customStages.length % palette.length];
    persistStages([...customStages, { key, label: name.trim(), ...c }]);
    notify('Kanban column added', name.trim());
  };
  const removeStage = (key) => {
    if (!confirm('Remove this custom column? Leads in it will remain but hidden until re-added.')) return;
    persistStages(customStages.filter(s => s.key !== key));
    notify('Column removed');
  };

  const load = async () => {
    try {
      const [l, f] = await Promise.all([api('/leads'), api('/leads/today-followups')]);
      setLeads(l.leads); setFollowups(f.followups);
      if (!isSalesManager) {
        try { const m = await api('/sales-managers'); setManagers(m.managers || []); } catch {}
      }
    } catch (e) { toast.error(e.message); }
  };
  useEffect(() => { load(); }, []);

  const moveLead = async (id, status) => { setLeads(ls => ls.map(l => l.id === id ? { ...l, status } : l)); try { await api('/leads/status', { method: 'PATCH', body: JSON.stringify({ id, status }) }); notify('Lead moved', STAGES.find(s => s.key === status).label); } catch (e) { toast.error(e.message); load(); } };
  const del = async (id) => { if (!confirm('Delete this lead?')) return; await api(`/leads/${id}`, { method: 'DELETE' }); notify('Lead deleted'); load(); };

  // Group leads by month (YYYY-MM)
  const getMonthKey = (l) => (l.createdAt || l.followupDate || new Date().toISOString()).slice(0, 7);
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const formatMonth = (key) => { const [y, m] = key.split('-'); return `${monthNames[Number(m) - 1]} ${y}`; };
  const monthGroups = {};
  for (const l of leads) { const mk = getMonthKey(l); if (!monthGroups[mk]) monthGroups[mk] = []; monthGroups[mk].push(l); }
  const months = Object.entries(monthGroups).map(([key, ls]) => ({
    key, label: formatMonth(key), count: ls.length,
    confirmed: ls.filter(l => ['confirmed','fees_pending','onboarded'].includes(l.status)).length,
    hot: ls.filter(l => ['counseling','fees_pending'].includes(l.status)).length,
  })).sort((a, b) => b.key.localeCompare(a.key));

  const filtered = leads.filter(l => {
    if (activeMonth !== 'all' && activeMonth !== '__ALL__' && getMonthKey(l) !== activeMonth) return false;
    if (stageFilter !== 'all' && l.status !== stageFilter) return false;
    if (managerFilter !== 'all') {
      if (managerFilter === 'unassigned' && l.assignedTo) return false;
      if (managerFilter !== 'unassigned' && l.assignedTo !== managerFilter) return false;
    }
    if (dateQuickFilter !== 'all') {
      const d = new Date(l.createdAt);
      const today = new Date(); today.setHours(0,0,0,0);
      const dStart = new Date(d); dStart.setHours(0,0,0,0);
      if (dateQuickFilter === 'today' && dStart.getTime() !== today.getTime()) return false;
      if (dateQuickFilter === 'yesterday') { const y = new Date(today); y.setDate(y.getDate()-1); if (dStart.getTime() !== y.getTime()) return false; }
      if (dateQuickFilter === 'this_week') { const wStart = new Date(today); wStart.setDate(wStart.getDate() - wStart.getDay()); if (d < wStart) return false; }
      if (dateQuickFilter === 'this_month') { if (d.getFullYear() !== today.getFullYear() || d.getMonth() !== today.getMonth()) return false; }
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return l.name?.toLowerCase().includes(q) || l.course?.toLowerCase().includes(q) || l.phone?.includes(search);
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          {activeMonth === '__ALL__' ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setActiveMonth('all')} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Monthly Folders</Button>
              <h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><List className="w-7 h-7 text-orange-500" /> All Leads</h1>
              <p className="text-slate-500 text-sm">{filtered.length} of {leads.length} leads · across all months</p>
            </>
          ) : activeMonth !== 'all' ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setActiveMonth('all')} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Monthly Folders</Button>
              <h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><FolderOpen className="w-7 h-7 text-orange-500" /> {formatMonth(activeMonth)} · Leads</h1>
              <p className="text-slate-500 text-sm">{filtered.length} leads in this month</p>
            </>
          ) : (
            <><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Admission CRM</h1><p className="text-slate-500">{filtered.length} of {leads.length} leads · organised by month</p></>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-white rounded-full p-1">{[{k:'kanban',I:Kanban,L:'Kanban'},{k:'list',I:List,L:'List'},{k:'excel',I:Sheet,L:'Excel'},{k:'followups',I:Bell,L:'Follow-ups'}].map(v => (<button key={v.k} onClick={() => setView(v.k)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold ${view === v.k ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}><v.I className="w-3.5 h-3.5" /> {v.L}</button>))}</div>
          <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input placeholder="Search..." className="pl-9 w-56 rounded-full bg-white border-0 h-11" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <Select value={stageFilter} onValueChange={setStageFilter}><SelectTrigger className="w-36 rounded-full bg-white border-0 h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Stages</SelectItem>{STAGES.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select>
          {!isSalesManager && managers.length > 0 && (
            <Select value={managerFilter} onValueChange={setManagerFilter}><SelectTrigger className="w-44 rounded-full bg-white border-0 h-11"><SelectValue placeholder="All Sales Managers" /></SelectTrigger><SelectContent>
              <SelectItem value="all">All Sales Managers</SelectItem>
              <SelectItem value="unassigned">— Unassigned —</SelectItem>
              {managers.map(m => <SelectItem key={m.id} value={m.id}>{m.name} ({m.leadsCount || 0})</SelectItem>)}
            </SelectContent></Select>
          )}
          <AddLeadDialog open={addOpen} setOpen={setAddOpen} onCreated={load} courses={courses} managers={managers} isSalesManager={isSalesManager} />
        </div>
      </div>

      {/* Date Quick Filters + Sales Manager Workspace Badge */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex bg-white p-1 rounded-full">
          {[
            { k: 'all', label: 'All Dates' },
            { k: 'today', label: 'Today' },
            { k: 'yesterday', label: 'Yesterday' },
            { k: 'this_week', label: 'This Week' },
            { k: 'this_month', label: 'This Month' },
          ].map(t => (
            <button key={t.k} onClick={() => setDateQuickFilter(t.k)} className={`px-4 py-2 rounded-full text-xs font-bold transition ${dateQuickFilter === t.k ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}>{t.label}</button>
          ))}
        </div>
        {isSalesManager && (
          <Badge className="bg-amber-100 text-amber-800 border-0"><Users className="w-3 h-3 mr-1" /> Your private workspace · Only you can see these leads</Badge>
        )}
      </div>

      {/* Sales Manager KPI Cards (admin view only) */}
      {!isSalesManager && managers.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {managers.map(m => {
            const active = managerFilter === m.id;
            return (
              <button key={m.id} onClick={() => setManagerFilter(active ? 'all' : m.id)} className="text-left">
                <Card className={`rounded-3xl border-0 shadow-none hover:shadow-lg transition ${active ? 'ring-2 ring-orange-500' : ''}`}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="w-10 h-10"><AvatarFallback className="bg-[#FFF3C4] text-[#7A5A00] font-bold">{initials(m.name)}</AvatarFallback></Avatar>
                      <div className="flex-1 min-w-0"><div className="font-bold text-slate-900 truncate">{m.name}</div><div className="text-[10px] uppercase text-slate-400 font-bold">Sales Manager</div></div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      <div><div className="text-[10px] text-slate-500">Leads</div><div className="font-bold">{m.leadsCount || 0}</div></div>
                      <div><div className="text-[10px] text-emerald-700">Won</div><div className="font-bold text-emerald-700">{m.convertedCount || 0}</div></div>
                      <div><div className="text-[10px] text-red-600">Due</div><div className="font-bold text-red-600">{m.pendingFollowups || 0}</div></div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </div>
      )}

      {/* Monthly Folders */}
      {view !== 'followups' && activeMonth === 'all' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-lg flex items-center gap-2"><CalendarDays className="w-5 h-5 text-orange-500" /> Monthly Folders</h3>
            <Badge className="bg-slate-900 text-white border-0">{months.length} months</Badge>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {/* All Leads tile */}
            <button onClick={() => setActiveMonth('__ALL__')} className="text-left group">
              <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden bg-gradient-to-br from-slate-900 to-slate-700 text-white">
                <div className="h-24 relative">
                  <List className="absolute right-4 bottom-4 w-16 h-16 text-white/20" />
                  <div className="absolute top-4 left-4 text-white/80 text-xs font-semibold uppercase tracking-wider">All Leads · Everything</div>
                </div>
                <CardContent className="p-4">
                  <div className="font-bold text-lg">Show All Leads</div>
                  <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                    <div><div className="text-xs text-white/60">Total</div><div className="font-bold text-white">{leads.length}</div></div>
                    <div><div className="text-xs text-white/60">Confirmed</div><div className="font-bold text-emerald-300">{leads.filter(l => ['confirmed','fees_pending','onboarded'].includes(l.status)).length}</div></div>
                  </div>
                </CardContent>
              </Card>
            </button>

            {months.map(m => (
              <button key={m.key} onClick={() => setActiveMonth(m.key)} className="text-left group">
                <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden">
                  <div className="h-24 bg-gradient-to-br from-orange-500 to-red-500 relative">
                    <Folder className="absolute right-4 bottom-4 w-16 h-16 text-white/20" />
                    <div className="absolute top-4 left-4 text-white/90 text-xs font-semibold uppercase tracking-wider">{m.key}</div>
                  </div>
                  <CardContent className="p-4">
                    <div className="font-bold text-lg">{m.label}</div>
                    <div className="grid grid-cols-3 gap-2 mt-3 text-sm">
                      <div><div className="text-xs text-slate-500">Total</div><div className="font-bold">{m.count}</div></div>
                      <div><div className="text-xs text-slate-500">Hot</div><div className="font-bold text-amber-600">{m.hot}</div></div>
                      <div><div className="text-xs text-slate-500">Won</div><div className="font-bold text-emerald-600">{m.confirmed}</div></div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            ))}

            {!months.length && (
              <div className="col-span-4 py-10 text-center text-slate-400"><CalendarDays className="w-12 h-12 mx-auto mb-2 opacity-30" />No leads yet. Add your first lead to see monthly folders here.</div>
            )}
          </div>
        </div>
      )}

      {activeMonth !== 'all' && false && followups.length > 0 && (
        <Card className="rounded-3xl border-0 shadow-none bg-gradient-to-r from-orange-50 to-amber-50">
          <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Zap className="w-5 h-5 text-orange-500" /> Today's Follow-ups · {followups.length} pending</CardTitle><CardDescription>Reach out to these leads now — scheduled for today or earlier</CardDescription></CardHeader>
          <CardContent className="p-0">
            <div className="max-h-56 overflow-y-auto px-6 pb-4 space-y-2">
              {followups.map(l => (
                <div key={l.id} className="flex items-center gap-3 p-3 rounded-xl bg-white border">
                  <Avatar className="w-9 h-9"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs font-bold">{initials(l.name)}</AvatarFallback></Avatar>
                  <div className="flex-1 min-w-0"><div className="font-semibold text-sm">{l.name} <Badge className="ml-1 bg-amber-100 text-amber-800 border-0 text-[10px]">{l.status}</Badge></div><div className="text-xs text-slate-500 truncate">{l.course} · Due: {l.followupDate}</div></div>
                  <Button size="sm" onClick={() => openWhatsApp(l.phone, `Hi ${l.name}, this is Zero to Skill Institute. Is this a good time to talk about the ${l.course} program?`)} className="bg-emerald-500 hover:bg-emerald-600 text-white h-8"><MessageCircle className="w-3.5 h-3.5 mr-1" /> WhatsApp</Button>
                  <a href={`tel:${l.phone}`} className="text-blue-600 hover:bg-blue-50 rounded-full p-2"><Phone className="w-4 h-4" /></a>
                  <Button size="sm" variant="outline" onClick={() => moveLead(l.id, 'counseling')} className="h-8">Mark Counseling</Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {view === 'kanban' && activeMonth !== 'all' && (
        <div className="overflow-x-auto pb-4"><div className="flex gap-4 min-w-max">
          {ALL_STAGES.map(stage => { const stageLeads = filtered.filter(l => l.status === stage.key); const isCustom = customStages.some(s => s.key === stage.key); return (
            <div key={stage.key} onDragOver={e => e.preventDefault()} onDrop={() => { if (dragId) { moveLead(dragId, stage.key); setDragId(null); } }} className="w-[272px] flex-shrink-0 rounded-3xl bg-[#E9E8E4] p-2.5">
              <div className="flex items-center justify-between px-1.5 pt-1 pb-2.5">
                <div className="flex items-center gap-2"><div className={`w-2.5 h-2.5 rounded-full ${stage.dot}`} /><span className="font-extrabold text-sm">{stage.label}</span></div>
                <div className="flex items-center gap-1"><span className="text-xs font-extrabold bg-white rounded-full px-2.5 py-0.5">{stageLeads.length}</span>{isCustom && <button onClick={() => removeStage(stage.key)} className="text-red-400 hover:text-red-600" title="Remove column"><X className="w-3.5 h-3.5" /></button>}</div>
              </div>
              <div className="min-h-[400px] space-y-2">
                {stageLeads.map(l => (
                  <div key={l.id} draggable onDragStart={() => setDragId(l.id)} onClick={() => setDetailLead(l)} className="bg-white p-3.5 rounded-[18px] hover:ring-2 hover:ring-[#EE5A28]/40 cursor-pointer transition">
                    <div className="flex items-start justify-between gap-2"><div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{l.name}</div><div className="text-xs text-slate-500 truncate">{l.course}</div></div><Badge variant="outline" className="text-[10px] px-1.5">{l.source}</Badge></div>
                    <div className="mt-2 space-y-1 text-xs text-slate-600"><div className="flex items-center gap-1.5"><Phone className="w-3 h-3" />{l.phone}</div></div>
                    {l.notes && <div className="mt-2 text-[11px] text-slate-500 bg-amber-50 border-l-2 border-amber-400 px-2 py-1 rounded truncate italic">📝 {l.notes}</div>}
                    {l.assignedToName && <div className="mt-1.5 flex items-center gap-1 text-[10px]"><div className="w-4 h-4 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center text-[8px] font-bold">{initials(l.assignedToName)}</div><span className="text-slate-600 font-semibold truncate">{l.assignedToName}</span></div>}
                    <div className="mt-2 pt-2 border-t flex items-center justify-between gap-1" onClick={e => e.stopPropagation()}>
                      <button onClick={() => openWhatsApp(l.phone, `Hi ${l.name}, Zero to Skill here about ${l.course}`)} className="text-emerald-600 hover:bg-emerald-50 rounded p-1"><MessageCircle className="w-3.5 h-3.5" /></button>
                      <Select value={l.status} onValueChange={v => moveLead(l.id, v)}><SelectTrigger className="h-7 flex-1 text-[10px]"><SelectValue /></SelectTrigger><SelectContent>{ALL_STAGES.map(s => <SelectItem key={s.key} value={s.key} className="text-xs">{s.label}</SelectItem>)}</SelectContent></Select>
                    </div>
                  </div>
                ))}
                {!stageLeads.length && <div className="text-center text-xs text-slate-400 py-6">Drag leads here</div>}
              </div>
            </div>
          );})}
          {/* Add New Column tile */}
          <div className="w-[272px] flex-shrink-0">
            <button onClick={addStage} className="w-full h-full min-h-[460px] rounded-3xl border-2 border-dashed border-slate-300 hover:border-orange-400 bg-slate-50/50 hover:bg-orange-50/50 flex flex-col items-center justify-center gap-2 text-slate-500 hover:text-orange-600 transition">
              <div className="w-12 h-12 rounded-full bg-white shadow-sm flex items-center justify-center"><Plus className="w-6 h-6" /></div>
              <div className="font-semibold text-sm">Add Custom Column</div>
              <div className="text-xs">e.g. Trial Booked, Not Interested</div>
            </button>
          </div>
        </div></div>
      )}

      {view === 'list' && activeMonth !== 'all' && (
        <div className="grid gap-3">
          {filtered.map(l => { const stage = ALL_STAGES.find(s => s.key === l.status) || STAGES[0]; return (
            <Card key={l.id} className="rounded-3xl border-0 shadow-none hover:shadow-lg hover:ring-1 hover:ring-orange-200 cursor-pointer transition" onClick={() => setDetailLead(l)}><CardContent className="p-4 flex items-center gap-4 flex-wrap">
              <Avatar className="w-11 h-11"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-sm font-bold">{initials(l.name)}</AvatarFallback></Avatar>
              <div className="flex-1 min-w-[180px]"><div className="flex items-center gap-2"><div className="font-semibold">{l.name}</div><Badge className={`${stage.chip} border-0 text-[10px]`}>{stage.label}</Badge></div><div className="text-xs text-slate-500">{l.course} · {l.city || '—'}</div>{l.notes && <div className="text-[11px] text-amber-700 italic mt-0.5 truncate">📝 {l.notes}</div>}</div>
              <div className="text-sm"><div className="flex items-center gap-1.5 text-slate-600"><Phone className="w-3 h-3" />{l.phone}</div></div>
              <Badge variant="outline" className="text-[10px]">{l.source}</Badge>
              <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                <Button size="sm" onClick={() => openWhatsApp(l.phone, `Hi ${l.name}, Zero to Skill`)} className="bg-emerald-500 hover:bg-emerald-600 text-white h-8"><MessageCircle className="w-3.5 h-3.5" /></Button>
                <Select value={l.status} onValueChange={v => moveLead(l.id, v)}><SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger><SelectContent>{ALL_STAGES.map(s => <SelectItem key={s.key} value={s.key} className="text-xs">{s.label}</SelectItem>)}</SelectContent></Select>
                <Button size="icon" variant="ghost" onClick={() => del(l.id)} className="text-red-500 h-8 w-8"><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            </CardContent></Card>
          );})}
        </div>
      )}

      {view === 'excel' && activeMonth !== 'all' && (
        <SpreadsheetView leads={filtered} stages={ALL_STAGES} moveLead={moveLead} del={del} setDetailLead={setDetailLead} managers={managers} isSalesManager={isSalesManager} reload={load} />
      )}

      {view === 'followups' && (
        <FollowupCenter onOpen={(l) => setDetailLead(l)} reload={load} stages={ALL_STAGES} />
      )}

      <LeadDetailDialog lead={detailLead} onClose={() => setDetailLead(null)} onUpdated={load} onDelete={async (id) => { await del(id); setDetailLead(null); }} stages={ALL_STAGES} courses={courses} managers={managers} isSalesManager={isSalesManager} />
    </div>
  );
}

// ---------------- LEAD DETAIL DIALOG ----------------
function LeadDetailDialog({ lead, onClose, onUpdated, onDelete, stages, courses, managers = [], isSalesManager }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  useEffect(() => {
    if (lead) { setForm({ ...lead }); setEditing(false); }
  }, [lead?.id]);
  if (!lead) return null;
  const save = async () => {
    try {
      await api(`/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify(form) });
      notify('Lead updated', form.name);
      setEditing(false); onUpdated();
    } catch (e) { toast.error(e.message); }
  };
  const stage = stages.find(s => s.key === lead.status) || stages[0];
  return (
    <Dialog open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <Avatar className="w-14 h-14 flex-shrink-0"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-lg font-bold">{initials(lead.name)}</AvatarFallback></Avatar>
            <div className="flex-1">
              <DialogTitle className="text-2xl">{editing ? <Input value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className="text-xl font-bold" /> : lead.name}</DialogTitle>
              <div className="flex items-center gap-2 mt-1 flex-wrap"><Badge className={`${stage.chip} border-0`}>{stage.label}</Badge><Badge variant="outline" className="text-[10px]">{lead.source}</Badge><span className="text-xs text-slate-500">Created: {(lead.createdAt || '').slice(0, 10)}</span></div>
            </div>
          </div>
        </DialogHeader>

        {!editing ? (
          <>
            <div className="grid grid-cols-2 gap-3 mt-2">
              <InfoRow icon={Phone} label="Phone" value={lead.phone} />
              <InfoRow icon={Mail} label="Email" value={lead.email || '—'} />
              <InfoRow icon={GraduationCap} label="Course" value={lead.course} />
              <InfoRow icon={MapPin} label="City" value={lead.city || '—'} />
              <InfoRow icon={CalendarDays} label="Follow-up Date" value={lead.followupDate || '—'} />
              <InfoRow icon={Users} label="Parent" value={lead.parentName || '—'} />
              <InfoRow icon={UserCog} label="Assigned To" value={lead.assignedToName || '— Unassigned —'} />
            </div>
            <div className="mt-3">
              <div className="text-xs text-slate-500 font-semibold uppercase mb-1">Notes</div>
              <div className={`rounded-xl p-3 text-sm ${lead.notes ? 'bg-amber-50 border border-amber-200 text-slate-800' : 'bg-slate-50 border border-slate-200 text-slate-400 italic'}`}>{lead.notes || 'No notes yet — click Edit to add.'}</div>
            </div>
            <DialogFooter className="mt-4 flex-wrap gap-2 sm:justify-between">
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => openWhatsApp(lead.phone, `Hi ${lead.name}, this is Zero to Skill Institute about ${lead.course}`)} className="text-emerald-700 border-emerald-200 hover:bg-emerald-50"><MessageCircle className="w-4 h-4 mr-1" /> WhatsApp</Button>
                <a href={`tel:${lead.phone}`}><Button variant="outline" className="text-blue-700 border-blue-200 hover:bg-blue-50"><Phone className="w-4 h-4 mr-1" /> Call</Button></a>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => onDelete(lead.id)} className="text-red-600 border-red-200 hover:bg-red-50"><Trash2 className="w-4 h-4 mr-1" /> Delete</Button>
                <Button onClick={() => setEditing(true)} className="bg-orange-500 hover:bg-orange-600 text-white"><Edit3 className="w-4 h-4 mr-1" /> Edit Lead</Button>
              </div>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Full Name"><Input value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
              <Field label="Phone"><Input value={form.phone || ''} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></Field>
              <Field label="Email"><Input value={form.email || ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></Field>
              <Field label="City"><Input value={form.city || ''} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} /></Field>
              <Field label="Course"><Select value={form.course || ''} onValueChange={v => setForm(f => ({ ...f, course: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Source"><Select value={form.source || ''} onValueChange={v => setForm(f => ({ ...f, source: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['Website Form','Instagram Ad','YouTube Ad','Google Ad','Referral','Walk-in','LinkedIn','WhatsApp'].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Stage"><Select value={form.status || ''} onValueChange={v => setForm(f => ({ ...f, status: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{stages.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Followup Date"><Input type="date" value={form.followupDate || ''} onChange={e => setForm(f => ({ ...f, followupDate: e.target.value }))} /></Field>
              <Field label="Parent Name"><Input value={form.parentName || ''} onChange={e => setForm(f => ({ ...f, parentName: e.target.value }))} /></Field>
              <Field label="Parent Phone"><Input value={form.parentPhone || ''} onChange={e => setForm(f => ({ ...f, parentPhone: e.target.value }))} /></Field>
              {!isSalesManager && (
                <Field label="Assign To Sales Manager" full>
                  <Select value={form.assignedTo || 'none'} onValueChange={v => setForm(f => ({ ...f, assignedTo: v === 'none' ? null : v }))}>
                    <SelectTrigger><SelectValue placeholder="— Unassigned —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Unassigned —</SelectItem>
                      {managers.map(m => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field label="Notes" full><Textarea rows={4} placeholder="Anything you want to remember about this lead…" value={form.notes || ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></Field>
            </div>
            <DialogFooter className="mt-2">
              <Button variant="outline" onClick={() => { setForm({ ...lead }); setEditing(false); }}>Cancel</Button>
              <Button onClick={save} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-4 h-4 mr-1" /> Save Changes</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const InfoRow = ({ icon: Icon, label, value }) => (
  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50">
    <Icon className="w-4 h-4 text-orange-500 mt-0.5" />
    <div className="min-w-0"><div className="text-[10px] uppercase text-slate-400 font-bold">{label}</div><div className="text-sm font-medium text-slate-800 truncate">{value}</div></div>
  </div>
);

// ---------------- FOLLOW-UP CENTER ----------------
const OUTCOMES = [
  { k: 'interested', label: 'Interested', chip: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  { k: 'not_interested', label: 'Not Interested', chip: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  { k: 'no_answer', label: 'No Answer', chip: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  { k: 'call_later', label: 'Call Later', chip: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
  { k: 'busy', label: 'Busy', chip: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500' },
  { k: 'converted', label: 'Converted ✓', chip: 'bg-violet-100 text-violet-700', dot: 'bg-violet-500' },
];

function FollowupCenter({ onOpen, reload, stages }) {
  const [data, setData] = useState({ overdue: [], dueToday: [], upcoming: [], completed: [], counts: {} });
  const [tab, setTab] = useState('dueToday');
  const [logLead, setLogLead] = useState(null);
  const [logForm, setLogForm] = useState({ outcome: 'no_answer', notes: '', nextFollowupDate: '' });

  const load = async () => {
    try { const r = await api('/followups/all'); setData(r); } catch (e) { toast.error(e.message); }
  };
  useEffect(() => { load(); }, []);

  const openLog = (lead) => {
    setLogLead(lead);
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    setLogForm({ outcome: 'no_answer', notes: '', nextFollowupDate: tomorrow.toISOString().slice(0,10) });
  };
  const submitLog = async () => {
    try {
      await api('/leads/log-followup', { method: 'POST', body: JSON.stringify({ id: logLead.id, outcome: logForm.outcome, notes: logForm.notes, nextFollowupDate: logForm.nextFollowupDate }) });
      notify('Follow-up logged', `${logLead.name} · ${logForm.outcome.replace('_', ' ').toUpperCase()}`);
      setLogLead(null); load(); reload && reload();
    } catch (e) { toast.error(e.message); }
  };
  const snooze = async (lead, days) => {
    const d = new Date(); d.setDate(d.getDate() + days);
    try { await api(`/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify({ followupDate: d.toISOString().slice(0,10) }) }); notify('Snoozed', `${lead.name} → ${d.toLocaleDateString('en-GB')}`); load(); reload && reload(); } catch (e) { toast.error(e.message); }
  };

  const tabs = [
    { k: 'overdue', label: 'Overdue', icon: '🔥', count: data.counts.overdue || 0, color: 'bg-[#FDE8E8] text-[#B42318]', text: 'text-red-700' },
    { k: 'dueToday', label: 'Due Today', icon: '⏰', count: data.counts.dueToday || 0, color: 'bg-[#FFE7DB] text-[#8A3414]', text: 'text-orange-700' },
    { k: 'upcoming', label: 'Upcoming (7d)', icon: '📅', count: data.counts.upcoming || 0, color: 'bg-[#E3ECFF] text-[#2A4BB8]', text: 'text-blue-700' },
    { k: 'completed', label: 'Completed', icon: '✅', count: data.counts.completed || 0, color: 'bg-[#E6F4EC] text-[#1F7A50]', text: 'text-emerald-700' },
  ];

  const rows = data[tab] || [];
  const todayStr = new Date().toISOString().slice(0,10);

  return (
    <div className="space-y-4">
      {/* Tab KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tabs.map(t => (
          <button key={t.k} onClick={() => setTab(t.k)} className="text-left">
            <div className={`rounded-[22px] p-4 transition hover:-translate-y-0.5 ${tab === t.k ? 'bg-[#17181C] text-white' : 'bg-white'}`}>
              <div className="flex items-start justify-between">
                <span className={`w-10 h-10 rounded-2xl flex items-center justify-center text-lg ${t.color}`}>{t.icon}</span>
                <div className="text-[34px] leading-none font-extrabold tracking-tight">{t.count}</div>
              </div>
              <div className={`mt-3 text-sm font-bold ${tab === t.k ? 'text-[#A9AAB1]' : 'text-[#5C5D64]'}`}>{t.label}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Rows */}
      <Card className="rounded-3xl border-0 shadow-none">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2">{tabs.find(t => t.k === tab)?.icon} {tabs.find(t => t.k === tab)?.label} <Badge className="bg-slate-900 text-white border-0 ml-1">{rows.length}</Badge></CardTitle><CardDescription>Follow-up log, snooze, or log the call outcome</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {rows.map(l => {
            const stage = stages.find(s => s.key === l.status) || stages[0];
            const overdue = l.followupDate && l.followupDate < todayStr;
            return (
              <div key={l.id} className={`p-3.5 rounded-[18px] flex items-center gap-3 flex-wrap transition ${overdue && tab !== 'completed' ? 'bg-[#FFF4F0]' : tab === 'completed' ? 'bg-[#F0F8F3]' : 'bg-[#F7F6F3]'}`}>
                <Avatar className="w-11 h-11"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] font-bold">{initials(l.name)}</AvatarFallback></Avatar>
                <div className="flex-1 min-w-[180px]">
                  <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">{l.name}<Badge className={`${stage.chip} border-0 text-[10px]`}>{stage.label}</Badge>{l.assignedToName && <span className="text-[10px] text-slate-500">· {l.assignedToName}</span>}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-3 flex-wrap mt-0.5">
                    <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {l.phone}</span>
                    <span>{l.course}</span>
                    <span className={overdue && tab !== 'completed' ? 'text-red-600 font-bold' : ''}>Followup: <b>{l.followupDate || '—'}</b>{overdue && tab !== 'completed' && ' · OVERDUE'}</span>
                  </div>
                  {l.lastFollowup && <div className="text-[11px] text-slate-500 mt-1 italic">Last: {l.lastFollowup.outcome?.replace('_',' ')} · {l.lastFollowup.notes || 'no notes'}</div>}
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => openWhatsApp(l.phone, `Hi ${l.name}, Zero to Skill here about ${l.course}`)} className="text-emerald-700 border-emerald-200"><MessageCircle className="w-3.5 h-3.5" /></Button>
                  <a href={`tel:${l.phone}`}><Button size="sm" variant="outline" className="text-blue-700 border-blue-200"><Phone className="w-3.5 h-3.5" /></Button></a>
                  {tab !== 'completed' && <>
                    <Button size="sm" variant="outline" onClick={() => snooze(l, 1)} title="Snooze +1 day">+1d</Button>
                    <Button size="sm" variant="outline" onClick={() => snooze(l, 3)} title="Snooze +3 days">+3d</Button>
                    <Button size="sm" onClick={() => openLog(l)} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Log Call</Button>
                  </>}
                  <Button size="sm" variant="ghost" onClick={() => onOpen(l)}><Eye className="w-3.5 h-3.5" /></Button>
                </div>
              </div>
            );
          })}
          {!rows.length && <div className="text-center py-12 text-slate-400"><Bell className="w-16 h-16 mx-auto opacity-30 mb-2" /><div className="text-lg font-semibold">All clear ✨</div><div className="text-sm">Nothing in this bucket right now</div></div>}
        </CardContent>
      </Card>

      {/* Log Call Dialog */}
      <Dialog open={!!logLead} onOpenChange={(o) => !o && setLogLead(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-orange-500" /> Log Follow-up Call</DialogTitle>{logLead && <DialogDescription>{logLead.name} · {logLead.phone}</DialogDescription>}</DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-bold uppercase text-slate-500">Call Outcome *</Label>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {OUTCOMES.map(o => (
                  <button key={o.k} onClick={() => setLogForm(f => ({ ...f, outcome: o.k }))} className={`p-2 rounded-xl border-2 text-left transition ${logForm.outcome === o.k ? 'border-orange-500 bg-orange-50' : 'border-slate-200 hover:border-orange-300'}`}>
                    <div className={`flex items-center gap-2 text-xs font-bold`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${o.dot}`} /> {o.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <Field label="Notes"><Textarea rows={3} placeholder="What did they say? Any key details…" value={logForm.notes} onChange={e => setLogForm(f => ({ ...f, notes: e.target.value }))} /></Field>
            <Field label="Next Follow-up Date"><Input type="date" value={logForm.nextFollowupDate} onChange={e => setLogForm(f => ({ ...f, nextFollowupDate: e.target.value }))} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setLogLead(null)}>Cancel</Button><Button onClick={submitLog} className="bg-orange-500 hover:bg-orange-600 text-white">Save & Reschedule</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- ADVANCED SPREADSHEET VIEW (Excel-like) ----------------
const ROW_COLOR_META = {
  inquiry: 'bg-white',
  contacted: 'bg-blue-50/60',
  counseling: 'bg-amber-50/60',
  demo_scheduled: 'bg-cyan-50/60',
  fees_pending: 'bg-orange-50/80',
  confirmed: 'bg-emerald-50/60',
  onboarded: 'bg-emerald-100/60',
  dropped: 'bg-slate-100/60 text-slate-400',
};

function SpreadsheetView({ leads, stages, moveLead, del, setDetailLead, managers, isSalesManager, reload }) {
  const [sortBy, setSortBy] = useState({ col: 'createdAt', dir: 'desc' });
  const [editing, setEditing] = useState(null); // {leadId, field}
  const [editVal, setEditVal] = useState('');
  const [colFilters, setColFilters] = useState({});
  const [customRowColors, setCustomRowColors] = useState(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('zts_row_colors') || '{}'); } catch { return {}; }
  });

  const toggleSort = (col) => setSortBy(s => s.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' });

  const setColorForRow = (id, cls) => {
    const next = { ...customRowColors };
    if (!cls) delete next[id]; else next[id] = cls;
    setCustomRowColors(next);
    localStorage.setItem('zts_row_colors', JSON.stringify(next));
  };

  // Apply column filters
  const filtered = leads.filter(l => {
    for (const [k, v] of Object.entries(colFilters)) {
      if (!v) continue;
      const cell = String(l[k] || '').toLowerCase();
      if (!cell.includes(v.toLowerCase())) return false;
    }
    return true;
  });

  // Sort
  const sorted = [...filtered].sort((a, b) => {
    const va = a[sortBy.col] || ''; const vb = b[sortBy.col] || '';
    const r = String(va).localeCompare(String(vb));
    return sortBy.dir === 'asc' ? r : -r;
  });

  const startEdit = (leadId, field, current) => { setEditing({ leadId, field }); setEditVal(current || ''); };
  const commitEdit = async () => {
    if (!editing) return;
    try {
      await api(`/leads/${editing.leadId}`, { method: 'PATCH', body: JSON.stringify({ [editing.field]: editVal }) });
      toast.success('Updated');
      reload();
    } catch (e) { toast.error(e.message); }
    setEditing(null);
  };

  const exportCSV = () => {
    const headers = ['Name','Course','Source','Phone','Email','City','Stage','Notes','Followup Date','Assigned To','Created At'];
    const rows = sorted.map(l => [l.name, l.course, l.source, l.phone, l.email, l.city, l.status, (l.notes||'').replace(/,/g, ' '), l.followupDate, l.assignedToName || '', l.createdAt].map(v => `"${(v||'').toString().replace(/"/g,'""')}"`).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `leads_${new Date().toISOString().slice(0,10)}.csv`; a.click();
    URL.revokeObjectURL(url);
    toast.success(`${sorted.length} leads exported to CSV`);
  };

  const todayStr = new Date().toISOString().slice(0,10);
  const isOverdue = (l) => l.followupDate && l.followupDate < todayStr && !['confirmed','onboarded','dropped'].includes(l.status);

  const columns = [
    { k: 'name', label: 'Name', w: 'min-w-[150px]', editable: true },
    { k: 'phone', label: 'Phone', w: 'min-w-[120px]', editable: true },
    { k: 'email', label: 'Email', w: 'min-w-[180px]', editable: true },
    { k: 'city', label: 'City', w: 'min-w-[100px]', editable: true },
    { k: 'course', label: 'Course', w: 'min-w-[140px]', editable: false },
    { k: 'source', label: 'Source', w: 'min-w-[110px]', editable: false },
    { k: 'status', label: 'Stage', w: 'min-w-[140px]', editable: false },
    { k: 'followupDate', label: 'Followup', w: 'min-w-[110px]', editable: true, type: 'date' },
    { k: 'assignedToName', label: 'Owner', w: 'min-w-[120px]', editable: false },
    { k: 'notes', label: 'Notes', w: 'min-w-[200px]', editable: true },
  ];

  const colorPalette = [
    { k: 'bg-red-100', color: '#fecaca', label: 'Red' },
    { k: 'bg-orange-100', color: '#fed7aa', label: 'Orange' },
    { k: 'bg-amber-100', color: '#fde68a', label: 'Amber' },
    { k: 'bg-emerald-100', color: '#bbf7d0', label: 'Green' },
    { k: 'bg-cyan-100', color: '#a5f3fc', label: 'Cyan' },
    { k: 'bg-violet-100', color: '#ddd6fe', label: 'Violet' },
    { k: 'bg-pink-100', color: '#fbcfe8', label: 'Pink' },
  ];

  return (
    <Card className="rounded-3xl border-0 shadow-none overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-2 p-3 bg-slate-50 border-b">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge className="bg-slate-900 text-white border-0 gap-1"><Sheet className="w-3 h-3" /> Spreadsheet · {sorted.length} rows</Badge>
          <Badge className="bg-emerald-100 text-emerald-700 border-0">Click any cell to edit</Badge>
          <Badge className="bg-amber-100 text-amber-700 border-0">Click column header to sort</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => { setColFilters({}); setSortBy({ col: 'createdAt', dir: 'desc' }); setCustomRowColors({}); localStorage.removeItem('zts_row_colors'); }}>Clear</Button>
          <Button size="sm" onClick={exportCSV} className="bg-emerald-600 hover:bg-emerald-700 text-white"><Download className="w-3.5 h-3.5 mr-1" /> Export CSV</Button>
        </div>
      </div>

      {/* Spreadsheet */}
      <div className="overflow-auto max-h-[70vh]">
        <table className="w-full text-xs border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="bg-gradient-to-r from-slate-900 to-slate-800 text-white">
              <th className="px-2 py-2 border border-slate-700 w-10 text-center">#</th>
              {columns.map(c => (
                <th key={c.k} className={`px-3 py-2 border border-slate-700 text-left font-bold cursor-pointer hover:bg-slate-700 ${c.w}`} onClick={() => toggleSort(c.k)}>
                  <div className="flex items-center gap-1">{c.label}{sortBy.col === c.k && <span className="text-amber-300">{sortBy.dir === 'asc' ? '▲' : '▼'}</span>}</div>
                </th>
              ))}
              <th className="px-3 py-2 border border-slate-700 w-20 text-center">Color</th>
              <th className="px-3 py-2 border border-slate-700 w-28 text-center">Actions</th>
            </tr>
            {/* Column filter row */}
            <tr className="bg-slate-100">
              <td className="border border-slate-300 text-center text-[10px] font-bold text-slate-400">🔍</td>
              {columns.map(c => (
                <td key={c.k} className="border border-slate-300 p-0">
                  <Input placeholder="filter..." value={colFilters[c.k] || ''} onChange={e => setColFilters(f => ({ ...f, [c.k]: e.target.value }))} className="h-7 text-[11px] rounded-none border-0 bg-transparent focus:bg-white" />
                </td>
              ))}
              <td className="border border-slate-300" colSpan={2}></td>
            </tr>
          </thead>
          <tbody>
            {sorted.map((l, i) => {
              const stage = stages.find(s => s.key === l.status) || stages[0];
              const customColor = customRowColors[l.id];
              const bg = customColor || ROW_COLOR_META[l.status] || (i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50');
              const overdueCls = isOverdue(l) ? 'ring-2 ring-red-400 ring-inset' : '';
              return (
                <tr key={l.id} className={`${bg} ${overdueCls} hover:bg-orange-50 transition group`}>
                  <td className="px-2 py-1 border border-slate-200 text-center font-bold text-slate-400">{i + 1}</td>
                  {columns.map(c => {
                    const isEditing = editing?.leadId === l.id && editing?.field === c.k;
                    const value = l[c.k];
                    return (
                      <td key={c.k} className={`border border-slate-200 ${c.w}`} onDoubleClick={() => c.editable && startEdit(l.id, c.k, value)}>
                        {isEditing ? (
                          <Input type={c.type || 'text'} autoFocus value={editVal} onChange={e => setEditVal(e.target.value)} onBlur={commitEdit} onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') setEditing(null); }} className="h-7 rounded-none text-[11px] border-orange-400 border-2 bg-amber-50 font-semibold" />
                        ) : c.k === 'status' ? (
                          <div className="px-2 py-1" onClick={e => e.stopPropagation()}>
                            <Select value={l.status} onValueChange={v => moveLead(l.id, v)}><SelectTrigger className="h-6 text-[10px] rounded px-2 border-slate-300"><Badge className={`${stage.chip} border-0 text-[10px] w-full`}>{stage.label}</Badge></SelectTrigger><SelectContent>{stages.map(s => <SelectItem key={s.key} value={s.key} className="text-xs">{s.label}</SelectItem>)}</SelectContent></Select>
                          </div>
                        ) : (
                          <div className={`px-2 py-1.5 ${c.editable ? 'cursor-text hover:bg-amber-50' : 'cursor-default'} ${c.k === 'name' ? 'font-bold text-slate-900' : ''} truncate max-w-[220px]`} title={value || ''} onClick={() => c.editable && startEdit(l.id, c.k, value)}>
                            {c.k === 'followupDate' && isOverdue(l) && value && <span className="text-red-600 font-bold mr-1">⚠</span>}
                            {value || <span className="text-slate-300">—</span>}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  {/* Color picker */}
                  <td className="border border-slate-200 text-center">
                    <div className="flex items-center justify-center gap-0.5 opacity-30 group-hover:opacity-100 transition p-1">
                      {colorPalette.map(c => (
                        <button key={c.k} onClick={() => setColorForRow(l.id, customColor === c.k ? null : c.k)} className={`w-3 h-3 rounded-full border ${customColor === c.k ? 'border-slate-900 ring-1 ring-offset-1 ring-slate-900' : 'border-slate-300'}`} style={{ background: c.color }} title={c.label} />
                      ))}
                    </div>
                  </td>
                  <td className="border border-slate-200 text-center" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-center gap-0.5">
                      <button onClick={() => setDetailLead(l)} className="text-orange-600 hover:bg-orange-100 rounded p-1" title="Open"><Eye className="w-3.5 h-3.5" /></button>
                      <button onClick={() => openWhatsApp(l.phone, `Hi ${l.name}`)} className="text-emerald-600 hover:bg-emerald-50 rounded p-1" title="WhatsApp"><MessageCircle className="w-3.5 h-3.5" /></button>
                      <button onClick={() => del(l.id)} className="text-red-500 hover:bg-red-50 rounded p-1" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!sorted.length && <tr><td colSpan={13} className="text-center py-10 text-slate-400">No rows match the current filters</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Legend / tips */}
      <div className="p-3 bg-slate-50 border-t flex items-center gap-4 flex-wrap text-[11px] text-slate-600">
        <div className="font-bold">Row colors:</div>
        <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-emerald-100 border border-emerald-200" /> Confirmed/Won</div>
        <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-orange-100 border border-orange-200" /> Fees Pending</div>
        <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-amber-100 border border-amber-200" /> Counseling</div>
        <div className="flex items-center gap-1"><div className="w-3 h-3 rounded bg-blue-100 border border-blue-200" /> Contacted</div>
        <div className="flex items-center gap-1"><div className="w-3 h-3 rounded ring-2 ring-red-400 bg-white" /> Overdue follow-up</div>
        <div className="ml-auto italic">Double-click any cell to edit · Click column header to sort · Use color dots to flag any row</div>
      </div>
    </Card>
  );
}

function AddLeadDialog({ open, setOpen, onCreated, courses, managers = [], isSalesManager }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', course: '', source: 'Website Form', notes: '', followupDate: '', parentName: '', parentPhone: '', city: '', assignedTo: '' });
  useEffect(() => { if (courses.length && !form.course) setForm(f => ({ ...f, course: courses[0].name })); }, [courses]);
  const change = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const submit = async () => {
    if (!form.name || !form.phone) return toast.error('Name and phone required');
    try {
      const body = { ...form, assignedTo: form.assignedTo || null };
      await api('/leads', { method: 'POST', body: JSON.stringify(body) });
      notify('Lead added', form.name);
      setOpen(false); onCreated();
      setForm({ ...form, name: '', email: '', phone: '', notes: '' });
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Lead</Button></DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Capture New Lead</DialogTitle><DialogDescription>{isSalesManager ? 'This lead will be assigned to you automatically.' : 'Pick a sales manager to own this lead, or leave unassigned.'}</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full Name *"><Input value={form.name} onChange={e => change('name', e.target.value)} /></Field>
          <Field label="Phone *"><Input value={form.phone} onChange={e => change('phone', e.target.value)} /></Field>
          <Field label="Email"><Input value={form.email} onChange={e => change('email', e.target.value)} /></Field>
          <Field label="City"><Input value={form.city} onChange={e => change('city', e.target.value)} /></Field>
          <Field label="Course"><Select value={form.course} onValueChange={v => change('course', v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Source"><Select value={form.source} onValueChange={v => change('source', v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['Website Form','Instagram Ad','YouTube Ad','Google Ad','Meta Ads WhatsApp','Referral','Walk-in','LinkedIn','WhatsApp'].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Field>
          {!isSalesManager && (
            <Field label="Assign To Sales Manager" full>
              <Select value={form.assignedTo || 'none'} onValueChange={v => change('assignedTo', v === 'none' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="— Unassigned —" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Unassigned —</SelectItem>
                  {managers.map(m => <SelectItem key={m.id} value={m.id}>{m.name} <span className="text-xs text-slate-500">({m.leadsCount || 0} leads)</span></SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Followup Date"><Input type="date" value={form.followupDate} onChange={e => change('followupDate', e.target.value)} /></Field>
          <Field label="Notes" full><Textarea value={form.notes} onChange={e => change('notes', e.target.value)} /></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">Save Lead</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- RECEIPT ----------------
function ReceiptView({ receipt, onClose }) {
  if (!receipt) return null;
  const print = () => downloadInstallmentReceipt({ fee: receipt.fee, payment: receipt });
  return (
    <Dialog open={!!receipt} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Payment Receipt</DialogTitle></DialogHeader>
        <div className="p-6 border rounded-xl bg-white space-y-4">
          <div className="flex items-center justify-between border-b pb-4"><div><div className="font-black text-orange-600 text-xl">Zero to Skill</div><div className="text-xs text-slate-500">Institute · EdTech CRM</div></div><div className="text-right"><div className="text-xs text-slate-500">Receipt No.</div><div className="font-mono font-bold">{receipt.receiptNo}</div></div></div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><div className="text-slate-500 text-xs">Student</div><div className="font-semibold">{receipt.studentName}</div></div>
            <div><div className="text-slate-500 text-xs">Date</div><div className="font-semibold">{new Date(receipt.paidAt).toLocaleDateString()}</div></div>
            <div><div className="text-slate-500 text-xs">Course</div><div className="font-semibold">{receipt.course}</div></div>
            <div><div className="text-slate-500 text-xs">Batch</div><div className="font-semibold">{receipt.batchName || '—'}</div></div>
            <div><div className="text-slate-500 text-xs">For</div><div className="font-semibold">{receipt.installmentLabel}</div></div>
            <div><div className="text-slate-500 text-xs">Method</div><div className="font-semibold uppercase">{receipt.method}</div></div>
          </div>
          <div className="p-4 rounded-xl bg-orange-50 border border-orange-200"><div className="text-xs text-slate-600">Amount Paid</div><div className="text-3xl font-black text-orange-600">{formatINR(receipt.amount)}</div></div>
          <div className="text-center text-xs text-slate-400 pt-4 border-t">This is a system-generated receipt. Thank you!</div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={print} className="bg-orange-500 hover:bg-orange-600 text-white"><Download className="w-4 h-4 mr-1" /> Download Receipt</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- FEES ----------------
// Batch-wise finance (Super Admin): total fee, paid and pending per batch + grand total
function BatchFinancePanel({ data, onOpen }) {
  const rows = data?.rows || [];
  const t = data?.totals || { total: 0, paid: 0, pending: 0, students: 0, overdue: 0 };
  const [sort, setSort] = useState('total');
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => sort === 'name' ? String(a.name).localeCompare(String(b.name)) : (b[sort] || 0) - (a[sort] || 0));
  const max = Math.max(1, ...rows.map(r => r.total));
  const pctAll = t.total > 0 ? Math.floor((t.paid / t.total) * 100) : 0;
  const shortINR = (n) => n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${Math.round(n / 1000)}k` : formatINR(n);
  return (
    <div className="rounded-[28px] bg-white p-5 md:p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="text-[11px] font-extrabold tracking-[0.18em] text-[#84858C]">BATCH-WISE FINANCE</div><div className="text-xl font-extrabold tracking-tight mt-1">How much each batch has paid</div></div>
        <div className="flex items-center gap-1 bg-[#F2F1EE] rounded-full p-1 text-xs font-extrabold">
          {[['total', 'Total'], ['paid', 'Paid'], ['pending', 'Pending'], ['name', 'A–Z']].map(([k, l]) => <button key={k} onClick={() => setSort(k)} className={`px-3 py-1.5 rounded-full ${sort === k ? 'bg-[#17181C] text-white' : 'text-[#5C5D64]'}`}>{l}</button>)}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#17181C] text-white p-4"><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#A9AAB1]">TOTAL FEES (ALL BATCHES)</div><div className="text-2xl font-extrabold tracking-tight mt-1">{formatINR(t.total)}</div><div className="text-xs text-[#A9AAB1] mt-0.5">{t.students} students</div></div>
        <div className="rounded-2xl bg-[#E6F4EC] text-[#1F7A50] p-4"><div className="text-[10px] font-extrabold tracking-[0.14em]">PAYMENT RECEIVED</div><div className="text-2xl font-extrabold tracking-tight mt-1">{formatINR(t.paid)}</div><div className="text-xs font-bold mt-0.5">{pctAll}% collected</div></div>
        <div className="rounded-2xl bg-[#FDE8E8] text-[#B42318] p-4"><div className="text-[10px] font-extrabold tracking-[0.14em]">STILL PENDING</div><div className="text-2xl font-extrabold tracking-tight mt-1">{formatINR(t.pending)}</div><div className="text-xs font-bold mt-0.5">{100 - pctAll}% to collect</div></div>
        <div className="rounded-2xl bg-[#FFF3C4] text-[#7A5A00] p-4"><div className="text-[10px] font-extrabold tracking-[0.14em]">OVERDUE (PAST DUE DATE)</div><div className="text-2xl font-extrabold tracking-tight mt-1">{formatINR(t.overdue)}</div><div className="text-xs font-bold mt-0.5">needs follow-up</div></div>
      </div>

      <div className="space-y-3">
        {sorted.map(r => { const pct = r.total > 0 ? Math.floor((r.paid / r.total) * 100) : 0; return (
          <button key={r.batchId || 'none'} onClick={() => onOpen(r.batchId)} className="w-full text-left group">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0 flex items-center gap-2"><span className="font-extrabold truncate group-hover:text-[#EE5A28]">{r.name}</span><span className="text-[11px] font-bold text-[#84858C] truncate">{r.course}{r.facultyName ? ` · ${r.facultyName}` : ''}</span></div>
              <div className="flex items-center gap-3 text-xs font-extrabold"><span className="text-[#5C5D64]">{r.students} students</span><span className="text-[#1F7A50]">{shortINR(r.paid)} paid</span><span className="text-[#B42318]">{shortINR(r.pending)} pending</span><span className="rounded-full bg-[#F2F1EE] px-2 py-0.5">{pct}%</span></div>
            </div>
            <div className="mt-1.5 h-3.5 rounded-full bg-[#F2F1EE] overflow-hidden" style={{ width: `${Math.max(18, (r.total / max) * 100)}%` }}>
              <div className="h-full flex">
                <div className="h-full bg-[#1F8A5B] transition-all duration-700" style={{ width: `${pct}%` }} />
                <div className="h-full bg-[#F4B4A6]" style={{ width: `${100 - pct}%` }} />
              </div>
            </div>
          </button>
        ); })}
      </div>

      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-sm min-w-[640px]">
          <thead><tr className="text-left text-[11px] font-extrabold tracking-[0.1em] text-[#84858C] uppercase border-b border-[#F2F1EE]"><th className="py-2 px-2">Batch</th><th className="py-2 px-2 text-right">Students</th><th className="py-2 px-2 text-right">Total fee</th><th className="py-2 px-2 text-right">Paid</th><th className="py-2 px-2 text-right">Pending</th><th className="py-2 px-2 text-right">Overdue</th><th className="py-2 px-2 text-right">Paid / Partial / Not paid</th></tr></thead>
          <tbody>
            {sorted.map(r => (
              <tr key={r.batchId || 'none'} onClick={() => onOpen(r.batchId)} className="border-b border-[#F7F6F3] hover:bg-[#FFF8F4] cursor-pointer">
                <td className="py-2.5 px-2 font-bold">{r.name}</td>
                <td className="py-2.5 px-2 text-right">{r.students}</td>
                <td className="py-2.5 px-2 text-right font-bold">{formatINR(r.total)}</td>
                <td className="py-2.5 px-2 text-right font-bold text-[#1F7A50]">{formatINR(r.paid)}</td>
                <td className="py-2.5 px-2 text-right font-bold text-[#B42318]">{formatINR(r.pending)}</td>
                <td className="py-2.5 px-2 text-right text-[#7A5A00]">{r.overdue ? formatINR(r.overdue) : '—'}</td>
                <td className="py-2.5 px-2 text-right text-xs font-bold"><span className="text-[#1F7A50]">{r.fullyPaid}</span> / <span className="text-[#7A5A00]">{r.partial}</span> / <span className="text-[#B42318]">{r.notPaid}</span></td>
              </tr>
            ))}
            <tr className="bg-[#17181C] text-white"><td className="py-3 px-2 font-extrabold rounded-l-xl">TOTAL</td><td className="py-3 px-2 text-right font-bold">{t.students}</td><td className="py-3 px-2 text-right font-extrabold">{formatINR(t.total)}</td><td className="py-3 px-2 text-right font-extrabold text-[#7EE2A8]">{formatINR(t.paid)}</td><td className="py-3 px-2 text-right font-extrabold text-[#FF9A8A]">{formatINR(t.pending)}</td><td className="py-3 px-2 text-right">{t.overdue ? formatINR(t.overdue) : '—'}</td><td className="py-3 px-2 text-right rounded-r-xl font-bold">{pctAll}% collected</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Fees({ currentUser }) {
  const [tab, setTab] = useState('fees'); // 'fees' | 'expenses'
  const isSuper = currentUser?.role === 'super_admin';
  const [fees, setFees] = useState([]);
  const [batches, setBatches] = useState([]);
  const [stats, setStats] = useState(null);
  const [students, setStudents] = useState([]);
  const [openBatchId, setOpenBatchId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ studentId: '', totalAmount: 45000, installmentCount: 3, customInstallments: [], useCustom: false, recordInitialPayment: false, initialAmount: '', initialMode: 'cash', initialReferenceNo: '', initialBankName: '', initialNote: '' });
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ totalAmount: 0, installmentCount: 3, customInstallments: [], useCustom: false });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [receipt, setReceipt] = useState(null);
  const [collectDlg, setCollectDlg] = useState(null); // { fee, idx }
  const [collectForm, setCollectForm] = useState({ mode: 'cash', note: '', referenceNo: '', bankName: '' });
  const [payments, setPayments] = useState([]);
  const [paidEdit, setPaidEdit] = useState(null); // { fee, idx, payment, form }
  const [loaded, setLoaded] = useState(false);
  const canCollect = can(currentUser, 'finance.collect');
  // Finance totals (collected / pending / batch-wise) are for the Super Admin only
  const isFinanceAdmin = can(currentUser, 'finance.view');

  const loadPayments = async () => { try { const r = await api('/payments'); setPayments(r.payments || []); return r.payments || []; } catch { return []; } };
  const load = async () => {
    try {
      const [f, s, st, b] = await Promise.all([api('/fees'), isFinanceAdmin ? api('/fees/stats') : Promise.resolve(null), api('/students').catch(() => ({ students: [] })), api('/batches').catch(() => ({ batches: [] }))]);
      setFees(f.fees); setStats(s); setStudents(st.students || []); setBatches(b.batches || []);
      loadPayments();
      setLoaded(true);
      return f.fees;
    } catch (e) { toast.error(e.message); setLoaded(true); return []; }
  };

  const openPaidEdit = (fee, idx) => {
    const inst = fee.installments[idx];
    const payment = paymentForInstallment(payments, fee, idx);
    if (!payment) return toast.error('No payment record found for this installment — edit it from Payment History');
    setPaidEdit({ fee, idx, payment, form: {
      amount: String(payment.amount ?? inst.amount), method: payment.method || inst.method || 'cash',
      paidAt: (payment.paidAt || inst.paidDate || '').slice(0, 10), referenceNo: payment.referenceNo || '',
      bankName: payment.bankName || '', receiptNo: payment.receiptNo || '', note: payment.note || '',
    } });
  };
  const savePaidEdit = async () => {
    const { fee, payment, form } = paidEdit;
    if (!(Number(form.amount) > 0)) return toast.error('Enter a valid amount');
    if (!form.note.trim()) return toast.error('Note is required — write what changed and why');
    try {
      await api(`/payments/${payment.id}`, { method: 'PATCH', body: JSON.stringify({ ...form, note: form.note.trim(), amount: Number(form.amount), paidAt: form.paidAt ? new Date(form.paidAt + 'T12:00:00+05:30').toISOString() : payment.paidAt }) });
      notify('Payment updated', `${fee.studentName} · ${formatINR(Number(form.amount))}`);
      setPaidEdit(null);
      const fresh = await load();
      const f = fresh?.find(x => x.id === fee.id); if (f) setDetail(f);
    } catch (e) { toast.error(e.message); }
  };
  useEffect(() => { load(); }, []);

  const openCollect = (fee, idx) => {
    setCollectDlg({ fee, idx });
    setCollectForm({ mode: 'cash', note: '', referenceNo: '', bankName: '' });
  };
  const confirmCollect = async () => {
    if (!collectDlg) return;
    const { fee, idx } = collectDlg;
    if (!collectForm.note.trim()) return toast.error('Note is required — add a remark about this payment');
    try {
      const r = await api('/fees/pay-installment', { method: 'POST', body: JSON.stringify({ feeId: fee.id, installmentIndex: idx, method: collectForm.mode, note: collectForm.note.trim(), referenceNo: collectForm.referenceNo, bankName: collectForm.bankName }) });
      notify('Payment recorded', formatINR(fee.installments[idx].amount) + ' · ' + fee.studentName + ' · ' + collectForm.mode.toUpperCase());
      setDetail(r.fee); load();
      setReceipt({ receiptNo: r.receiptNo, studentName: fee.studentName, studentPhone: fee.studentPhone, course: fee.course, batchName: fee.batchName, paidAt: new Date().toISOString(), amount: fee.installments[idx].amount, installmentLabel: fee.installments[idx].label, method: collectForm.mode, note: collectForm.note.trim(), referenceNo: collectForm.referenceNo, bankName: collectForm.bankName, createdByName: currentUser?.name, fee: r.fee });
      setCollectDlg(null);
    } catch (e) { toast.error(e.message); }
  };
  const payInstallment = openCollect; // legacy alias

  const addFee = async () => {
    if (!addForm.studentId) return toast.error('Select a student');
    const body = { studentId: addForm.studentId };
    if (addForm.useCustom && addForm.customInstallments?.length) body.customInstallments = addForm.customInstallments;
    else { body.totalAmount = addForm.totalAmount; body.installmentCount = addForm.installmentCount; }
    if (addForm.recordInitialPayment && Number(addForm.initialAmount) > 0) {
      if (!addForm.initialNote.trim()) return toast.error('Note is required for the initial payment');
      body.initialPayment = {
        amount: Number(addForm.initialAmount),
        mode: addForm.initialMode,
        referenceNo: addForm.initialReferenceNo,
        bankName: addForm.initialBankName,
        note: addForm.initialNote.trim(),
      };
    }
    try {
      const r = await api('/fees', { method: 'POST', body: JSON.stringify(body) });
      const paid = r.initialReceipts?.length || 0;
      notify('Fee created', paid ? `${paid} payment(s) recorded via ${addForm.initialMode.toUpperCase()}` : 'Pending collection');
      setAddOpen(false);
      setAddForm(f => ({ ...f, studentId: '', recordInitialPayment: false, initialAmount: '', initialReferenceNo: '', initialBankName: '', initialNote: '' }));
      load();
    } catch (e) { toast.error(e.message); }
  };
  const saveEdit = async () => {
    const body = editForm.useCustom && editForm.customInstallments?.length
      ? { customInstallments: editForm.customInstallments }
      : { totalAmount: editForm.totalAmount, installmentCount: editForm.installmentCount };
    try { await api(`/fees/${detail.id}`, { method: 'PATCH', body: JSON.stringify(body) }); notify('Fee updated'); setEditOpen(false); load(); setDetail(null); } catch (e) { toast.error(e.message); }
  };
  const del = async (id) => { if (!confirm('Delete this fee?')) return; await api(`/fees/${id}`, { method: 'DELETE' }); notify('Fee deleted'); setDetail(null); load(); };

  const filtered = fees.filter(f => {
    if (statusFilter !== 'all' && f.status !== statusFilter) return false;
    if (openBatchId && openBatchId !== '__all__' && openBatchId !== '__unassigned__' && f.batchId !== openBatchId) return false;
    if (openBatchId === '__unassigned__' && f.batchId) return false;
    if (!search) return true;
    return f.studentName?.toLowerCase().includes(search.toLowerCase());
  });

  if (!loaded) return <div className="text-slate-500 flex items-center justify-center h-64"><div className="animate-pulse font-bold">Loading fees…</div></div>;
  const openBatch = openBatchId && !['__all__','__unassigned__'].includes(openBatchId) ? batches.find(b => b.id === openBatchId) : null;
  const kpis = !stats ? [] : [
    { label: 'Total Collected', value: formatINR(stats.totalRevenue), icon: CheckCircle2, bg: 'bg-emerald-100', text: 'text-emerald-700' },
    { label: 'Total Pending', value: formatINR(stats.pendingRevenue), icon: AlertCircle, bg: 'bg-red-100', text: 'text-red-700' },
    { label: 'Fully Paid', value: stats.fullyPaid, icon: CheckCircle2, bg: 'bg-orange-100', text: 'text-orange-700' },
    { label: 'Partial / Pending', value: `${stats.partial} / ${stats.pending}`, icon: Clock, bg: 'bg-amber-100', text: 'text-amber-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>{openBatch ? (<><Button variant="ghost" size="sm" onClick={() => setOpenBatchId(null)} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><FolderOpen className="w-7 h-7 text-orange-500" /> {openBatch.name} · Fees</h1></>) : (<><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">{isFinanceAdmin ? 'Fees & Finance' : 'Student Fees'}</h1><p className="text-slate-500">{isFinanceAdmin ? 'Collections, batch-wise finance, EMIs & installments' : 'Add fee plans, collect installments & update payments'}</p></>)}</div>
        {tab === 'fees' && canCollect && <Button onClick={() => setAddOpen(true)} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Fee</Button>}
      </div>

      {isSuper && (
        <div className="inline-flex bg-white p-1 rounded-full">
          <button onClick={() => setTab('fees')} className={`px-5 py-2 rounded-full text-sm font-semibold transition ${tab === 'fees' ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}><IndianRupee className="w-4 h-4 mr-1 inline" /> Fees Collection</button>
          <button onClick={() => setTab('expenses')} className={`px-5 py-2 rounded-full text-sm font-semibold transition ${tab === 'expenses' ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}><TrendingDown className="w-4 h-4 mr-1 inline" /> Expenses</button>
        </div>
      )}

      {tab === 'expenses' && isSuper && <ExpensesPanel currentUser={currentUser} />}
      {!(tab === 'expenses' && isSuper) && <>
      {isFinanceAdmin && <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(c => (<Card key={c.label} className="rounded-3xl border-0 shadow-none"><CardContent className="p-5"><div className={`w-10 h-10 rounded-xl ${c.bg} ${c.text} flex items-center justify-center`}><c.icon className="w-5 h-5" /></div><div className="mt-3 text-2xl font-bold">{c.value}</div><div className="text-sm text-slate-500">{c.label}</div></CardContent></Card>))}
      </div>}

      {!openBatchId && (
        <>
          {isFinanceAdmin && stats?.byBatch && <BatchFinancePanel data={stats.byBatch} onOpen={(id) => setOpenBatchId(id || '__unassigned__')} />}
          {isFinanceAdmin && <div className="grid md:grid-cols-2 gap-4">
            {Object.entries(stats?.byCourse || {}).map(([course, d]) => (
              <Card key={course} className="rounded-3xl border-0 shadow-none"><CardHeader className="pb-2"><CardTitle className="text-base">{course}</CardTitle><CardDescription>{d.count} students</CardDescription></CardHeader><CardContent><div className="flex justify-between text-sm mb-1"><span className="text-emerald-700 font-semibold">Collected</span><span>{formatINR(d.collected)}</span></div><div className="flex justify-between text-sm mb-3"><span className="text-red-600 font-semibold">Pending</span><span>{formatINR(d.pending)}</span></div><Progress value={d.collected + d.pending > 0 ? (d.collected / (d.collected + d.pending)) * 100 : 0} className="h-2" /></CardContent></Card>
            ))}
          </div>}
          <div>
            <div className="flex items-center justify-between mb-3"><h3 className="font-bold text-lg">Batch Folders</h3><Button variant="outline" size="sm" onClick={() => setOpenBatchId('__all__')}>Show All Fees</Button></div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {batches.map(b => (
                <button key={b.id} onClick={() => setOpenBatchId(b.id)} className="text-left group"><Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden"><div className="h-24 bg-gradient-to-br from-orange-500 to-red-500 relative"><Folder className="absolute right-4 bottom-4 w-16 h-16 text-white/20" /><div className="absolute top-4 left-4 text-white/90 text-xs font-semibold">{b.course}</div></div><CardContent className="p-4"><div className="font-bold text-lg">{b.name}</div>{isFinanceAdmin ? <div className="grid grid-cols-2 gap-2 mt-3 text-sm"><div><div className="text-xs text-slate-500">Collected</div><div className="font-bold text-emerald-600">{formatINR(b.totalRevenue)}</div></div><div><div className="text-xs text-slate-500">Pending</div><div className="font-bold text-red-500">{formatINR(b.pendingRevenue)}</div></div></div> : <div className="mt-2 text-sm text-slate-500">{b.studentsCount || 0} students · {fees.filter(f => f.batchId === b.id).length} fee plans · open to manage</div>}</CardContent></Card></button>
              ))}
            </div>
          </div>
        </>
      )}

      {openBatchId && (
        <Card className="rounded-3xl border-0 shadow-none">
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>Student Fee Records</CardTitle><div className="flex gap-2"><div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input placeholder="Search..." className="pl-9 w-56 rounded-full" value={search} onChange={e => setSearch(e.target.value)} /></div><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-32 rounded-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Status</SelectItem><SelectItem value="paid">Paid</SelectItem><SelectItem value="partial">Partial</SelectItem><SelectItem value="pending">Pending</SelectItem></SelectContent></Select></div></CardHeader>
          <CardContent className="p-0"><Table>
            <TableHeader className="bg-slate-50"><TableRow><TableHead>Student</TableHead><TableHead>Course</TableHead><TableHead>Batch</TableHead><TableHead>Installments</TableHead><TableHead>Total</TableHead><TableHead>Paid</TableHead><TableHead>Pending</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {filtered.map(f => (
                <TableRow key={f.id} className="cursor-pointer" onClick={() => setDetail(f)}>
                  <TableCell><div className="font-medium">{f.studentName}</div><div className="text-xs text-slate-500">{f.studentEmail}</div></TableCell>
                  <TableCell><Badge variant="secondary" className="text-[10px]">{f.course}</Badge></TableCell>
                  <TableCell className="text-sm">{f.batchName || '—'}</TableCell>
                  <TableCell><Badge variant="outline">{f.installmentCount || 3} × EMI</Badge></TableCell>
                  <TableCell className="font-medium">{formatINR(f.totalAmount)}</TableCell>
                  <TableCell className="text-emerald-700 font-medium">{formatINR(f.paidAmount)}</TableCell>
                  <TableCell className="text-red-600 font-medium">{formatINR(f.pendingAmount)}</TableCell>
                  <TableCell><Badge className={`border-0 ${f.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : f.status === 'partial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{f.status}</Badge></TableCell>
                  <TableCell><Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); setDetail(f); }}><Eye className="w-4 h-4" /></Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table></CardContent>
        </Card>
      )}

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-0">
          {detail && (<>
            {/* HERO HEADER */}
            <div className="bg-gradient-to-br from-orange-500 via-red-500 to-amber-500 p-6 text-white relative overflow-hidden">
              <div className="absolute -right-8 -top-8 w-40 h-40 rounded-full bg-white/10 blur-2xl" />
              <div className="absolute right-12 bottom-4 opacity-10"><IndianRupee className="w-32 h-32" /></div>
              <div className="relative flex items-start gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur border border-white/30 flex items-center justify-center text-2xl font-black">{initials(detail.studentName)}</div>
                <div className="flex-1">
                  <DialogTitle className="text-2xl font-black text-white">{detail.studentName}</DialogTitle>
                  <div className="mt-1 flex items-center gap-2 flex-wrap"><Badge className={`border-0 ${detail.status === 'paid' ? 'bg-emerald-500 text-white' : detail.status === 'partial' ? 'bg-amber-400 text-slate-900' : 'bg-white text-red-600'}`}>{detail.status?.toUpperCase()}</Badge><span className="text-white/90 text-sm">{detail.course}</span><span className="text-white/60">·</span><span className="text-white/90 text-sm">{detail.batchName || 'No batch'}</span></div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 mt-5 relative">
                <div className="p-3 rounded-xl bg-white/15 backdrop-blur border border-white/20"><div className="text-[10px] uppercase font-bold text-white/70">Total Fee</div><div className="text-xl font-black">{formatINR(detail.totalAmount)}</div></div>
                <div className="p-3 rounded-xl bg-emerald-500/30 backdrop-blur border border-white/20"><div className="text-[10px] uppercase font-bold text-white/70">Collected</div><div className="text-xl font-black">{formatINR(detail.paidAmount)}</div></div>
                <div className="p-3 rounded-xl bg-red-500/40 backdrop-blur border border-white/20"><div className="text-[10px] uppercase font-bold text-white/70">Pending</div><div className="text-xl font-black">{formatINR(detail.pendingAmount)}</div></div>
              </div>
              {/* Progress bar */}
              <div className="mt-4 h-2 rounded-full bg-white/20 overflow-hidden relative">
                <div className="h-full bg-gradient-to-r from-emerald-300 to-emerald-500 transition-all duration-500" style={{ width: `${detail.totalAmount ? (detail.paidAmount / detail.totalAmount) * 100 : 0}%` }} />
              </div>
              <div className="text-[11px] text-white/80 mt-1 font-semibold">{detail.totalAmount ? Math.round((detail.paidAmount / detail.totalAmount) * 100) : 0}% collected</div>
            </div>

            {/* INSTALLMENTS LIST */}
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-slate-700 uppercase flex items-center gap-2"><CalendarDays className="w-4 h-4 text-orange-500" /> Installment Schedule <span className="text-slate-400 font-normal">({detail.installmentCount || detail.installments?.length})</span></div>
                <div className="text-xs text-slate-500">Next: <b className="text-slate-900">{detail.installments?.find(i => !i.paid)?.label || 'All paid ✅'}</b></div>
              </div>
              <div className="space-y-2.5">
                {detail.installments?.map((i, idx) => {
                  const methMeta = i.method ? METHOD_META[i.method] : null;
                  const isOverdue = !i.paid && i.dueDate && new Date(i.dueDate) < new Date();
                  return (
                    <div key={idx} className={`group p-4 rounded-2xl border-2 transition ${i.paid ? 'bg-emerald-50/60 border-emerald-200' : isOverdue ? 'bg-red-50/40 border-red-200' : 'bg-white border-slate-200 hover:border-orange-300 hover:shadow-md'}`}>
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-white flex-shrink-0 ${i.paid ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : isOverdue ? 'bg-gradient-to-br from-red-500 to-rose-600' : 'bg-gradient-to-br from-orange-400 to-red-500'}`}>{idx + 1}</div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">{i.label}</div>
                            <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                              <span>Due: <b>{i.dueDate}</b></span>
                              {i.paid && <><span>·</span><span className="text-emerald-700 font-semibold">Paid {i.paidDate}</span></>}
                              {i.paid && methMeta && <Badge className={`${methMeta.chip} border-0 text-[10px] py-0`}>{methMeta.label}</Badge>}
                              {isOverdue && <Badge className="bg-red-500 text-white border-0 text-[10px] py-0">OVERDUE</Badge>}
                            </div>
                            {i.paid && paymentForInstallment(payments, detail, idx)?.note && <div className="mt-1 text-xs text-slate-600 whitespace-pre-wrap break-words">📝 {paymentForInstallment(payments, detail, idx).note}</div>}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className={`font-black text-lg ${i.paid ? 'text-emerald-700' : 'text-slate-900'}`}>{formatINR(i.amount)}</div>
                          {i.paid ? (
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-500/30"><CheckCircle2 className="w-4 h-4" /> PAID</div>
                              <Button size="sm" variant="outline" title="Download receipt" onClick={() => downloadInstallmentReceipt({ fee: detail, payment: paymentForInstallment(payments, detail, idx), installment: i })} className="h-8 px-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50"><Download className="w-4 h-4" /></Button>
                              {canCollect && <Button size="sm" variant="outline" title="Edit this payment" onClick={() => openPaidEdit(detail, idx)} className="h-8 px-2 border-orange-300 text-orange-600 hover:bg-orange-50"><Edit3 className="w-4 h-4" /></Button>}
                            </div>
                          ) : (
                            <Button size="sm" onClick={() => payInstallment(detail, idx)} className="bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white shadow-lg shadow-orange-500/30 font-bold group-hover:scale-105 transition">
                              <Wallet className="w-4 h-4 mr-1" /> Collect Now
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="flex-wrap gap-2 px-6 pb-6">
              {canCollect && <Button variant="outline" onClick={() => { setEditForm({ totalAmount: detail.totalAmount, installmentCount: detail.installmentCount || detail.installments?.length || 3, customInstallments: (detail.installments || []).map(i => ({ amount: i.amount, dueDate: i.dueDate, label: i.label, paid: i.paid, method: i.method })), useCustom: true }); setEditOpen(true); }}><Edit3 className="w-4 h-4 mr-1" /> Edit Schedule</Button>}
              {detail.installments?.some(i => i.paid) && <Button variant="outline" className="border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => downloadFullReceipt({ fee: detail, payments })}><Download className="w-4 h-4 mr-1" /> {detail.status === 'paid' ? 'Full Receipt' : 'Fee Statement'}</Button>}
              {canCollect && <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => del(detail.id)}><Trash2 className="w-4 h-4 mr-1" /> Delete Fee</Button>}
              <Button onClick={() => setDetail(null)}>Close</Button>
            </DialogFooter>
          </>)}
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>Edit Fee & Installments</DialogTitle><DialogDescription>Customize each installment amount and due date</DialogDescription></DialogHeader>
          <FlexibleInstallmentEditor value={editForm} onChange={setEditForm} onCollect={async (idx) => {
            // Ensure edits are saved first so the installment exists in DB before payment
            try {
              const body = { customInstallments: editForm.customInstallments };
              await api(`/fees/${detail.id}`, { method: 'PATCH', body: JSON.stringify(body) });
              const updated = await api(`/fees`);
              const freshFee = updated.fees.find(f => f.id === detail.id) || detail;
              setDetail(freshFee);
              setEditOpen(false);
              setTimeout(() => payInstallment(freshFee, idx), 300);
              load();
            } catch (e) { toast.error(e.message); }
          }} />
          <DialogFooter><Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button><Button onClick={saveEdit} className="bg-orange-500 hover:bg-orange-600 text-white">Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle className="flex items-center gap-2"><IndianRupee className="w-5 h-5 text-orange-500" /> Create Fee Record</DialogTitle><DialogDescription>Set total, split into installments, and optionally record the first payment right away</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Field label="Student" full><Select value={addForm.studentId} onValueChange={v => { setAddForm(f => ({...f, studentId: v })); }}><SelectTrigger><SelectValue placeholder="Choose student" /></SelectTrigger><SelectContent>{students.map(s => <SelectItem key={s.id} value={s.id}>{s.name} · {s.course}</SelectItem>)}</SelectContent></Select></Field>
          </div>
          <FlexibleInstallmentEditor value={addForm} onChange={setAddForm} allowFullTotal />

          {/* INITIAL PAYMENT SECTION */}
          <div className="mt-4 rounded-xl border-2 border-dashed border-orange-200 bg-gradient-to-br from-orange-50/50 to-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-2"><Wallet className="w-4 h-4 text-orange-500" /> Record Initial Payment Now?</div>
                <div className="text-xs text-slate-500 mt-0.5">If the student is paying today, capture it here — it will auto-log to Payment History</div>
              </div>
              <Switch checked={addForm.recordInitialPayment} onCheckedChange={v => setAddForm(f => ({ ...f, recordInitialPayment: v }))} className="data-[state=checked]:bg-[#1F8A5B]" />
            </div>

            {addForm.recordInitialPayment && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount Being Paid Now (₹) *">
                    <div className="flex gap-1">
                      <Input type="number" min="0" placeholder="e.g. 15000" value={addForm.initialAmount} onChange={e => setAddForm(f => ({ ...f, initialAmount: e.target.value }))} />
                      <Button type="button" variant="outline" onClick={() => { const total = addForm.useCustom ? (addForm.customInstallments || []).reduce((a,i)=>a+Number(i.amount||0),0) : Number(addForm.totalAmount)||0; setAddForm(f => ({ ...f, initialAmount: String(total) })); }} className="whitespace-nowrap text-xs">Full ₹</Button>
                    </div>
                  </Field>
                  <Field label="Payment Mode *"><Select value={addForm.initialMode} onValueChange={v => setAddForm(f => ({ ...f, initialMode: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
                    <SelectItem value="cash">💵 Cash</SelectItem>
                    <SelectItem value="upi">📱 UPI</SelectItem>
                    <SelectItem value="bank_transfer">🏦 Bank Transfer</SelectItem>
                    <SelectItem value="card">💳 Card</SelectItem>
                  </SelectContent></Select></Field>
                </div>
                {(addForm.initialMode === 'upi' || addForm.initialMode === 'bank_transfer' || addForm.initialMode === 'card') && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Reference / Txn ID"><Input placeholder="e.g. UPI ref 123456" value={addForm.initialReferenceNo} onChange={e => setAddForm(f => ({ ...f, initialReferenceNo: e.target.value }))} /></Field>
                    {addForm.initialMode === 'bank_transfer' && <Field label="Bank Name"><Input placeholder="e.g. Axis Bank" value={addForm.initialBankName} onChange={e => setAddForm(f => ({ ...f, initialBankName: e.target.value }))} /></Field>}
                  </div>
                )}
                <Field label="Note *" full><Input required placeholder="Required — e.g. who paid, cheque details, discount, reason…" value={addForm.initialNote} onChange={e => setAddForm(f => ({ ...f, initialNote: e.target.value }))} /></Field>
                <div className="text-[11px] text-orange-700 bg-orange-100 border border-orange-200 rounded-lg p-2 flex gap-2"><CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> Installments will be marked paid one-by-one until this amount is used up. Excess will split the next installment into paid + balance.</div>
              </>
            )}
          </div>

          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={addFee} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-4 h-4 mr-1" /> Create Fee{addForm.recordInitialPayment && Number(addForm.initialAmount) > 0 ? ' & Record Payment' : ''}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit an already-paid installment */}
      <Dialog open={!!paidEdit} onOpenChange={(o) => !o && setPaidEdit(null)}>
        <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
          {paidEdit && (<>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Edit3 className="w-5 h-5 text-orange-500" /> Edit Paid Installment</DialogTitle>
              <DialogDescription>{paidEdit.fee.studentName} · {paidEdit.fee.installments[paidEdit.idx]?.label} · Receipt {paidEdit.payment.receiptNo}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount (₹) *"><Input type="number" min="0" value={paidEdit.form.amount} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, amount: e.target.value } }))} /></Field>
                <Field label="Payment Date"><Input type="date" value={paidEdit.form.paidAt} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, paidAt: e.target.value } }))} /></Field>
              </div>
              <div>
                <Label className="text-xs font-bold uppercase text-slate-500">Payment Mode *</Label>
                <div className="grid grid-cols-4 gap-2 mt-2">
                  {[{k:'cash',i:'💵'},{k:'upi',i:'📱'},{k:'bank_transfer',i:'🏦'},{k:'card',i:'💳'}].map(m => (
                    <button key={m.k} type="button" onClick={() => setPaidEdit(p => ({ ...p, form: { ...p.form, method: m.k } }))} className={`p-2 rounded-lg border-2 text-center transition ${paidEdit.form.method === m.k ? 'bg-[#17181C] text-white border-transparent' : 'bg-white border-transparent hover:border-[#EE5A28]/40'}`}>
                      <div className="text-lg">{m.i}</div>
                      <div className="text-[10px] font-bold uppercase">{METHOD_META[m.k]?.label || m.k}</div>
                    </button>
                  ))}
                </div>
              </div>
              {paidEdit.form.method !== 'cash' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Reference / Txn ID"><Input value={paidEdit.form.referenceNo} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, referenceNo: e.target.value } }))} /></Field>
                  <Field label="Bank Name"><Input value={paidEdit.form.bankName} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, bankName: e.target.value } }))} /></Field>
                </div>
              )}
              <Field label="Receipt No"><Input value={paidEdit.form.receiptNo} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, receiptNo: e.target.value } }))} /></Field>
              <Field label="Note *"><Textarea rows={3} required placeholder="Required — e.g. what was changed and why" value={paidEdit.form.note} onChange={e => setPaidEdit(p => ({ ...p, form: { ...p.form, note: e.target.value } }))} /></Field>
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">Changing the amount also updates this installment and the student's total / pending fee.</div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPaidEdit(null)}>Cancel</Button>
              <Button onClick={savePaidEdit} disabled={!paidEdit.form.note.trim()} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-4 h-4 mr-1" /> Save Changes</Button>
            </DialogFooter>
          </>)}
        </DialogContent>
      </Dialog>

      <ReceiptView receipt={receipt} onClose={() => setReceipt(null)} />

      {/* Collect Installment Dialog */}
      <Dialog open={!!collectDlg} onOpenChange={(o) => !o && setCollectDlg(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Wallet className="w-5 h-5 text-orange-500" /> Collect Payment</DialogTitle>
            {collectDlg && <DialogDescription>{collectDlg.fee.studentName} · {collectDlg.fee.installments?.[collectDlg.idx]?.label} · <b className="text-slate-900">{formatINR(collectDlg.fee.installments?.[collectDlg.idx]?.amount || 0)}</b></DialogDescription>}
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-bold uppercase text-slate-500">Payment Mode *</Label>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {[
                  { k: 'cash', label: 'Cash', icon: '💵', bg: 'from-emerald-500 to-teal-600' },
                  { k: 'upi', label: 'UPI', icon: '📱', bg: 'from-violet-500 to-fuchsia-600' },
                  { k: 'bank_transfer', label: 'Bank Transfer', icon: '🏦', bg: 'from-blue-500 to-cyan-600' },
                  { k: 'card', label: 'Card', icon: '💳', bg: 'from-orange-500 to-red-600' },
                ].map(m => (
                  <button key={m.k} onClick={() => setCollectForm(f => ({ ...f, mode: m.k }))} className={`p-3 rounded-xl border-2 text-left transition ${collectForm.mode === m.k ? `bg-gradient-to-br ${m.bg} text-white border-transparent shadow-lg` : 'bg-white border-slate-200 hover:border-orange-300'}`}>
                    <div className="text-2xl">{m.icon}</div>
                    <div className="font-bold text-sm mt-1">{m.label}</div>
                  </button>
                ))}
              </div>
            </div>
            {(collectForm.mode === 'upi' || collectForm.mode === 'bank_transfer' || collectForm.mode === 'card') && (
              <>
                <Field label="Reference / Txn ID"><Input placeholder="e.g. UPI ref 123456 / Cheque No" value={collectForm.referenceNo} onChange={e => setCollectForm(f => ({ ...f, referenceNo: e.target.value }))} /></Field>
                {(collectForm.mode === 'bank_transfer') && <Field label="Bank Name"><Input placeholder="e.g. Axis Bank, HDFC" value={collectForm.bankName} onChange={e => setCollectForm(f => ({ ...f, bankName: e.target.value }))} /></Field>}
              </>
            )}
            <Field label="Note *"><Textarea rows={2} required placeholder="Required — e.g. who paid, cheque details, discount, reason…" value={collectForm.note} onChange={e => setCollectForm(f => ({ ...f, note: e.target.value }))} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setCollectDlg(null)}>Cancel</Button><Button onClick={confirmCollect} disabled={!collectForm.note.trim()} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-4 h-4 mr-1" /> Confirm & Record</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      </>}
    </div>
  );
}

// ---------------- PAYMENT HISTORY ----------------
const METHOD_META = {
  cash: { label: 'Cash', chip: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  upi: { label: 'UPI', chip: 'bg-violet-100 text-violet-700', dot: 'bg-violet-500' },
  bank_transfer: { label: 'Bank Transfer', chip: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
  card: { label: 'Card', chip: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
  cheque: { label: 'Cheque', chip: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500' },
  pending: { label: 'Pending', chip: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
};

const PARTY_COLORS = ['bg-orange-400','bg-emerald-400','bg-violet-400','bg-blue-400','bg-pink-400','bg-amber-400','bg-cyan-400','bg-rose-400'];

function PaymentHistory({ currentUser }) {
  const [payments, setPayments] = useState([]);
  const [stats, setStats] = useState(null);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [customRange, setCustomRange] = useState({ from: '', to: '' });
  const [statusFilter, setStatusFilter] = useState('paid'); // 'paid' (all payments) | 'pending' (show unpaid installments too)
  const [pendingInstallments, setPendingInstallments] = useState([]);
  const [studentDrilldown, setStudentDrilldown] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const isSuper = currentUser?.role === 'super_admin';
  const isFinanceAdmin = can(currentUser, 'finance.view');
  const canEditPay = can(currentUser, 'finance.collect');

  const load = async () => {
    try {
      const [p, s, f] = await Promise.all([api('/payments'), isFinanceAdmin ? api('/payments/stats') : Promise.resolve(null), api('/fees')]);
      // Non-admins get no totals; only a per-student summary so the student drill-down still works
      let st = s;
      if (!st) {
        const studentSummary = {};
        for (const fee of f.fees || []) {
          if (!fee.studentId) continue;
          const r = (studentSummary[fee.studentId] ||= { studentName: fee.studentName, studentPhone: fee.studentPhone || '', course: fee.course, batchName: fee.batchName || '', total: 0, paid: 0, pending: 0 });
          r.total += Number(fee.totalAmount) || 0; r.paid += Number(fee.paidAmount) || 0; r.pending += Number(fee.pendingAmount) || 0;
        }
        st = { studentSummary };
      }
      setPayments(p.payments || []); setStats(st);
      // Build a list of pending installment rows so admins can see who owes
      const pend = [];
      for (const fee of f.fees || []) {
        (fee.installments || []).forEach((inst, idx) => {
          if (!inst.paid) {
            pend.push({
              id: `pending-${fee.id}-${idx}`,
              feeId: fee.id, studentId: fee.studentId, studentName: fee.studentName,
              studentPhone: fee.studentPhone || '', course: fee.course, batchName: fee.batchName || '',
              amount: inst.amount, method: 'pending', installmentIndex: idx, installmentLabel: inst.label,
              dueDate: inst.dueDate, paidAt: inst.dueDate ? new Date(inst.dueDate).toISOString() : new Date().toISOString(),
              _pending: true,
            });
          }
        });
      }
      setPendingInstallments(pend);
    } catch (e) { toast.error(e.message); }
  };
  useEffect(() => { load(); }, []);

  const openEdit = (p) => {
    setEditing(p);
    setForm({ amount: String(p.amount), method: p.method || 'cash', note: p.note || '', referenceNo: p.referenceNo || '', bankName: p.bankName || '', receiptNo: p.receiptNo || '', paidAt: p.paidAt?.slice(0, 10) || new Date().toISOString().slice(0, 10) });
  };
  const saveEdit = async () => {
    if (!(form.note || '').trim()) return toast.error('Note is required');
    try {
      await api(`/payments/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ ...form, amount: Number(form.amount), paidAt: form.paidAt ? new Date(form.paidAt).toISOString() : editing.paidAt }) });
      notify('Payment updated', `${editing.studentName} · ${formatINR(Number(form.amount))}`);
      setEditing(null); load();
    } catch (e) { toast.error(e.message); }
  };
  const del = async (p) => {
    if (!confirm(`Delete this ${METHOD_META[p.method]?.label || p.method} payment of ${formatINR(p.amount)} from ${p.studentName}? The installment will be marked unpaid again.`)) return;
    try { await api(`/payments/${p.id}`, { method: 'DELETE' }); notify('Payment removed', 'Installment reverted to pending'); load(); } catch (e) { toast.error(e.message); }
  };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const todayStr = now.toISOString().slice(0, 10);

  const inPeriod = (isoDate) => {
    const d = new Date(isoDate);
    if (periodFilter === 'today') return d.toISOString().slice(0, 10) === todayStr;
    if (periodFilter === 'this_month') return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    if (periodFilter === 'last_month') { const lm = new Date(currentYear, currentMonth - 1, 1); return d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth(); }
    if (periodFilter === 'this_year') return d.getFullYear() === currentYear;
    if (periodFilter === 'last_6_months') { const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - 6); return d >= cutoff; }
    if (periodFilter === 'last_1_year') { const cutoff = new Date(); cutoff.setFullYear(cutoff.getFullYear() - 1); return d >= cutoff; }
    if (periodFilter === 'custom') {
      if (customRange.from && d < new Date(customRange.from)) return false;
      if (customRange.to && d > new Date(customRange.to + 'T23:59:59')) return false;
      return true;
    }
    return true; // 'all'
  };

  // Combine paid payments + optionally pending installments
  const combined = statusFilter === 'pending' ? pendingInstallments : statusFilter === 'all' ? [...payments, ...pendingInstallments] : payments;

  const filtered = combined.filter(p => {
    if (modeFilter !== 'all' && p.method !== modeFilter) return false;
    if (!inPeriod(p.paidAt)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (p.studentName || '').toLowerCase().includes(q)
      || (p.studentPhone || '').includes(search)
      || (p.receiptNo || '').toLowerCase().includes(q)
      || (p.referenceNo || '').toLowerCase().includes(q)
      || (p.note || '').toLowerCase().includes(q)
      || String(p.amount).includes(search)
      || (p.installmentLabel || '').toLowerCase().includes(q);
  });

  const filteredReceived = filtered.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const totalReceived = stats?.totalReceived || 0;
  const totalPaidOut = stats?.totalPaidOut || 0;
  const netBalance = stats?.netBalance || 0;

  const fmtDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); return d.toLocaleDateString('en-GB').replace(/\//g, '-'); };
  const fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); const day = d.toLocaleDateString('en-US', { weekday: 'short' }); return `${day} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`; };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><Wallet className="w-8 h-8 text-orange-500" /> Payment History</h1>
          <p className="text-slate-500 text-sm">Every fee collection, cash or online — searchable, filterable, editable</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input placeholder="Search payment, student name, amount…" className="pl-9 w-72 rounded-full bg-white border-0 h-11" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <Select value={periodFilter} onValueChange={setPeriodFilter}><SelectTrigger className="w-40 rounded-full bg-white"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="all">All Time</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="this_month">This Month</SelectItem>
            <SelectItem value="last_month">Last Month</SelectItem>
            <SelectItem value="last_6_months">Last 6 Months</SelectItem>
            <SelectItem value="last_1_year">Last 1 Year</SelectItem>
            <SelectItem value="this_year">This Year</SelectItem>
            <SelectItem value="custom">Custom Range…</SelectItem>
          </SelectContent></Select>
          <Select value={modeFilter} onValueChange={setModeFilter}><SelectTrigger className="w-32 rounded-full bg-white"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="all">All Modes</SelectItem>
            <SelectItem value="cash">Cash</SelectItem>
            <SelectItem value="upi">UPI</SelectItem>
            <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
            <SelectItem value="card">Card</SelectItem>
          </SelectContent></Select>
        </div>
      </div>

      {/* KPI CARDS — Mode Breakdown + Pending (Super Admin only) */}
      {isFinanceAdmin && <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { k: 'all', tag: 'ALL MODES', amt: totalReceived, sub: `${stats?.count || 0} txns · total received`, bg: 'bg-[#17181C] text-white', chip: 'bg-white/15 text-white', on: modeFilter === 'all' && statusFilter !== 'pending', click: () => setModeFilter('all'), ring: '#EE5A28' },
          { k: 'cash', tag: 'CASH', amt: stats?.byMode?.cash || 0, sub: `${stats?.byModeCount?.cash || 0} txns`, bg: 'bg-[#E6F4EC] text-[#1F7A50]', chip: 'bg-white text-[#1F7A50]', on: modeFilter === 'cash', click: () => setModeFilter('cash'), ring: '#EE5A28' },
          { k: 'upi', tag: 'UPI', amt: stats?.byMode?.upi || 0, sub: `${stats?.byModeCount?.upi || 0} txns`, bg: 'bg-[#EFE7FF] text-[#5B35B5]', chip: 'bg-white text-[#5B35B5]', on: modeFilter === 'upi', click: () => setModeFilter('upi'), ring: '#EE5A28' },
          { k: 'bank_transfer', tag: 'BANK TRANSFER', amt: stats?.byMode?.bank_transfer || 0, sub: `${stats?.byModeCount?.bank_transfer || 0} txns`, bg: 'bg-[#E3ECFF] text-[#2A4BB8]', chip: 'bg-white text-[#2A4BB8]', on: modeFilter === 'bank_transfer', click: () => setModeFilter('bank_transfer'), ring: '#EE5A28' },
          { k: 'card', tag: 'CARD', amt: stats?.byMode?.card || 0, sub: `${stats?.byModeCount?.card || 0} txns`, bg: 'bg-[#FFE7DB] text-[#8A3414]', chip: 'bg-white text-[#8A3414]', on: modeFilter === 'card', click: () => setModeFilter('card'), ring: '#EE5A28' },
          { k: 'pending', tag: 'PENDING', amt: stats?.totalPending || 0, sub: 'All batches combined', bg: 'bg-[#FDE8E8] text-[#B42318]', chip: 'bg-white text-[#B42318]', on: statusFilter === 'pending', click: () => setStatusFilter('pending'), ring: '#D64545' },
        ].map(c => (
          <button key={c.k} onClick={c.click} className={`text-left rounded-[22px] p-4 flex flex-col gap-2 transition hover:-translate-y-0.5 ${c.bg}`} style={c.on ? { boxShadow: `0 0 0 2.5px ${c.ring}` } : undefined}>
            <span className="flex items-center justify-between w-full"><span className={`text-[10px] font-extrabold tracking-[0.08em] rounded-full px-2.5 py-1 ${c.chip}`}>{c.tag}</span>{c.on && <span className="w-2 h-2 rounded-full bg-current" />}</span>
            <span className="text-[22px] font-extrabold tracking-[-0.03em]">{formatINR(c.amt)}</span>
            <span className="text-xs font-bold opacity-70">{c.sub}</span>
          </button>
        ))}
      </div>}

      {/* Batch-wise Pending Breakdown */}
      {stats?.pendingByBatch && Object.keys(stats.pendingByBatch).length > 0 && (
        <Card className="rounded-3xl border-0 shadow-none">
          <CardContent className="p-4">
            <div className="text-xs font-extrabold tracking-[0.12em] uppercase text-[#5C5D64] mb-2.5">Pending fees by batch</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(stats.pendingByBatch).sort((a, b) => b[1] - a[1]).map(([batch, amt]) => (
                <div key={batch} className={`px-3.5 py-2.5 rounded-[14px] ${amt > 0 ? 'bg-[#FFF4F0]' : 'bg-[#F0F8F3]'}`}>
                  <div className="text-[10px] font-bold uppercase text-slate-500">{batch}</div>
                  <div className={`font-black ${amt > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatINR(amt)}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Status pills: Paid / Pending / Both */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex bg-white p-1 rounded-full">
          {[
            { k: 'paid', label: 'Paid Payments', dot: 'bg-emerald-500' },
            { k: 'pending', label: 'Pending / Unpaid', dot: 'bg-red-500' },
            { k: 'all', label: 'Show Both', dot: 'bg-orange-500' },
          ].map(t => (
            <button key={t.k} onClick={() => setStatusFilter(t.k)} className={`px-4 py-2 rounded-full text-xs font-bold transition flex items-center gap-1.5 ${statusFilter === t.k ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${t.dot} inline-block`} /> {t.label}
            </button>
          ))}
        </div>
        {periodFilter === 'custom' && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border">
            <span className="text-xs text-slate-500">From</span>
            <Input type="date" value={customRange.from} onChange={e => setCustomRange(r => ({ ...r, from: e.target.value }))} className="h-7 text-xs w-36" />
            <span className="text-xs text-slate-500">To</span>
            <Input type="date" value={customRange.to} onChange={e => setCustomRange(r => ({ ...r, to: e.target.value }))} className="h-7 text-xs w-36" />
            {(customRange.from || customRange.to) && <button onClick={() => setCustomRange({ from: '', to: '' })} className="text-slate-400 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>}
          </div>
        )}
      </div>

      {/* Payment Table */}
      <Card className="rounded-3xl border-0 shadow-none overflow-hidden">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr className="text-slate-500 text-xs uppercase">
                <th className="text-left px-6 py-3 font-semibold">Amount</th>
                <th className="text-left px-4 py-3 font-semibold">Mode</th>
                <th className="text-left px-4 py-3 font-semibold">Linked Documents</th>
                <th className="text-left px-4 py-3 font-semibold">Student Name</th>
                <th className="text-left px-4 py-3 font-semibold">Due (This Student)</th>
                <th className="text-left px-4 py-3 font-semibold">Date / Created Time</th>
                <th className="text-left px-4 py-3 font-semibold">Bank Details</th>
                <th className="text-left px-4 py-3 font-semibold">Created By</th>
                <th className="text-right px-4 py-3 font-semibold w-24">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => {
                const meta = METHOD_META[p.method] || METHOD_META.cash;
                const color = PARTY_COLORS[(p.studentName || 'A').charCodeAt(0) % PARTY_COLORS.length];
                const isPending = p._pending;
                const studentSum = stats?.studentSummary?.[p.studentId];
                const studentPending = studentSum?.pending || 0;
                return (
                  <tr key={p.id} className={`border-b transition ${isPending ? 'bg-red-50/40 hover:bg-red-50' : 'hover:bg-orange-50/40 cursor-pointer'}`} onClick={() => !isPending && openEdit(p)}>
                    <td className="px-6 py-4">
                      <div className={`font-bold text-lg ${isPending ? 'text-red-600' : 'text-slate-900'}`}>₹{Number(p.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                      {isPending && <div className="text-[10px] text-red-500 font-bold uppercase">Due {p.dueDate || '—'}</div>}
                    </td>
                    <td className="px-4 py-4"><Badge className={`${meta.chip} border-0 font-bold`}>{meta.label}</Badge></td>
                    <td className="px-4 py-4"><div className="text-sm font-semibold text-slate-700">{isPending ? <span className="text-red-500">— unpaid —</span> : (p.receiptNo || '—')}</div>{p.installmentLabel && <div className="text-xs text-slate-500">{p.installmentLabel}</div>}</td>
                    <td className="px-4 py-4" onClick={e => { e.stopPropagation(); setStudentDrilldown(p.studentId); }}>
                      <div className="flex items-center gap-2.5 hover:opacity-80 cursor-pointer">
                        <div className={`w-9 h-9 rounded-full ${color} text-white flex items-center justify-center text-xs font-bold shadow`}>{initials(p.studentName)}</div>
                        <div><div className="font-semibold text-slate-900 hover:text-orange-600 hover:underline">{p.studentName}</div><div className="text-xs text-slate-500">{p.studentPhone || p.course}</div></div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {studentPending > 0 ? (
                        <div>
                          <div className="font-bold text-red-600">{formatINR(studentPending)}</div>
                          <div className="text-[10px] uppercase text-red-500 font-bold">Pending</div>
                        </div>
                      ) : (
                        <Badge className="bg-emerald-100 text-emerald-700 border-0"><CheckCircle2 className="w-3 h-3 mr-1" /> All Paid</Badge>
                      )}
                    </td>
                    <td className="px-4 py-4"><div className="font-medium text-slate-800">{fmtDate(p.paidAt)}</div><div className="text-xs text-slate-500">{isPending ? 'Due date' : fmtTime(p.paidAt)}</div></td>
                    <td className="px-4 py-4">
                      {isPending ? <div className="text-red-600 font-medium">Awaiting collection</div> :
                       p.method === 'cash' ? <div className="text-slate-700 font-medium">Cash</div> : (
                        <><div className="font-medium text-slate-800">{p.bankName || (p.method === 'upi' ? 'UPI Payment' : '—')}</div>{p.referenceNo && <div className="text-xs text-slate-500">Ref: {p.referenceNo}</div>}</>
                      )}
                      {!isPending && p.note && <div className="mt-1 text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 max-w-[240px] whitespace-pre-wrap break-words" title={p.note}>📝 {p.note}</div>}
                    </td>
                    <td className="px-4 py-4"><div className="text-slate-700 font-medium">{p.createdByName || (isPending ? '—' : 'Admin')}</div></td>
                    <td className="px-4 py-4 text-right" onClick={e => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        {!isPending && <button onClick={() => downloadInstallmentReceipt({ payment: p })} className="text-emerald-600 hover:bg-emerald-50 rounded p-1.5" title="Download receipt"><Download className="w-4 h-4" /></button>}
                        {!isPending && canEditPay && <button onClick={() => openEdit(p)} className="text-orange-600 hover:bg-orange-100 rounded p-1.5" title="Edit"><Edit3 className="w-4 h-4" /></button>}
                        <button onClick={() => setStudentDrilldown(p.studentId)} className="text-blue-600 hover:bg-blue-50 rounded p-1.5" title="View student details"><Eye className="w-4 h-4" /></button>
                        {!isPending && isSuper && <button onClick={() => del(p)} className="text-red-500 hover:bg-red-50 rounded p-1.5" title="Delete"><Trash2 className="w-4 h-4" /></button>}
                        {isPending && <Badge className="bg-red-500 text-white border-0 text-[10px]">PENDING</Badge>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr><td colSpan={9} className="text-center py-16 text-slate-400"><Wallet className="w-16 h-16 mx-auto mb-2 opacity-30" /><div className="text-lg font-semibold">No payments recorded yet</div><div className="text-sm">Payments will appear here as soon as fees are collected in Fees & Finance.</div></td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Bottom Stats Bar — Net Amount + Pending Amount (LIVE from Payment History) */}
      <Card className="rounded-[24px] border-0 bg-[#17181C] text-white sticky bottom-4 shadow-[0_18px_40px_-16px_rgba(23,24,28,0.6)]">
        <CardContent className="p-4 flex items-center gap-4 flex-wrap">
          {isFinanceAdmin && <>
          <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/[0.07]">
            <div className="w-9 h-9 rounded-xl bg-[#1F8A5B] flex items-center justify-center"><Wallet className="w-5 h-5" /></div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/80">Net Amount Received</div>
              <div className="font-black text-xl leading-tight">{formatINR(totalReceived)}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/[0.07]">
            <div className="w-9 h-9 rounded-xl bg-[#D64545] flex items-center justify-center"><TrendingDown className="w-5 h-5" /></div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/80">Pending Amount</div>
              <div className="font-black text-xl leading-tight">{formatINR(stats?.totalPending || 0)}</div>
            </div>
          </div>
          </>}
          <div className="text-sm text-[#A9AAB1] flex-1 text-right">
            <div>Showing <b className="text-white">{filtered.length}</b> of {payments.length} payments</div>
            {isFinanceAdmin && <div className="text-xs">Filtered total: <b className="text-white">{formatINR(filteredReceived)}</b></div>}
          </div>
        </CardContent>
      </Card>

      {/* Student Drilldown Dialog */}
      <StudentPaymentDrilldown studentId={studentDrilldown} onClose={() => setStudentDrilldown(null)} allPayments={payments} stats={stats} />

      {/* Edit Payment Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Edit3 className="w-5 h-5 text-orange-500" /> Edit Payment</DialogTitle>
            {editing && <DialogDescription>{editing.studentName} · {editing.installmentLabel} · Receipt {editing.receiptNo}</DialogDescription>}
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount (₹) *"><Input type="number" min="0" value={form.amount || ''} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} /></Field>
              <Field label="Date"><Input type="date" value={form.paidAt || ''} onChange={e => setForm(f => ({ ...f, paidAt: e.target.value }))} /></Field>
            </div>
            <div>
              <Label className="text-xs font-bold uppercase text-slate-500">Payment Mode *</Label>
              <div className="grid grid-cols-4 gap-2 mt-2">
                {[{k:'cash',i:'💵'},{k:'upi',i:'📱'},{k:'bank_transfer',i:'🏦'},{k:'card',i:'💳'}].map(m => (
                  <button key={m.k} type="button" onClick={() => setForm(f => ({ ...f, method: m.k }))} className={`p-2 rounded-lg border-2 text-center transition ${form.method === m.k ? 'bg-[#17181C] text-white border-transparent' : 'bg-white border-transparent hover:border-[#EE5A28]/40'}`}>
                    <div className="text-lg">{m.i}</div>
                    <div className="text-[10px] font-bold uppercase">{METHOD_META[m.k]?.label || m.k}</div>
                  </button>
                ))}
              </div>
            </div>
            {(form.method === 'upi' || form.method === 'bank_transfer' || form.method === 'card') && (
              <>
                <Field label="Reference / Txn ID"><Input value={form.referenceNo || ''} onChange={e => setForm(f => ({ ...f, referenceNo: e.target.value }))} /></Field>
                {form.method === 'bank_transfer' && <Field label="Bank Name"><Input value={form.bankName || ''} onChange={e => setForm(f => ({ ...f, bankName: e.target.value }))} /></Field>}
              </>
            )}
            <Field label="Receipt No"><Input value={form.receiptNo || ''} onChange={e => setForm(f => ({ ...f, receiptNo: e.target.value }))} /></Field>
            <Field label="Note *"><Textarea rows={2} required placeholder="Required — remark about this payment" value={form.note || ''} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} /></Field>
          </div>
          <DialogFooter>
            {isSuper && <Button variant="outline" onClick={() => { setEditing(null); del(editing); }} className="text-red-600 border-red-200 mr-auto"><Trash2 className="w-4 h-4 mr-1" /> Delete</Button>}
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={saveEdit} className="bg-orange-500 hover:bg-orange-600 text-white"><CheckCircle2 className="w-4 h-4 mr-1" /> Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- STUDENT PAYMENT DRILLDOWN ----------------
function StudentPaymentDrilldown({ studentId, onClose, allPayments, stats }) {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    api('/fees').then(r => { setFees((r.fees || []).filter(f => f.studentId === studentId)); }).catch(() => {}).finally(() => setLoading(false));
  }, [studentId]);
  if (!studentId) return null;
  const summary = stats?.studentSummary?.[studentId];
  const studentPayments = (allPayments || []).filter(p => p.studentId === studentId);
  const percent = summary?.total ? Math.round((summary.paid / summary.total) * 100) : 0;

  return (
    <Dialog open={!!studentId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-0">
        {/* Hero */}
        <div className="bg-gradient-to-br from-slate-900 via-orange-900 to-red-900 p-6 text-white relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-orange-500/30 blur-3xl" />
          <div className="relative flex items-start gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 to-red-500 flex items-center justify-center text-2xl font-black text-white shadow-xl">{initials(summary?.studentName || '—')}</div>
            <div className="flex-1">
              <DialogTitle className="text-2xl font-black text-white">{summary?.studentName || 'Student'}</DialogTitle>
              <div className="text-white/70 text-sm mt-1 flex items-center gap-2 flex-wrap">
                {summary?.course && <span>{summary.course}</span>}
                {summary?.batchName && <><span className="text-white/40">·</span><span>{summary.batchName}</span></>}
                {summary?.studentPhone && <><span className="text-white/40">·</span><span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {summary.studentPhone}</span></>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-5 relative">
            <div className="p-3 rounded-xl bg-white/10 backdrop-blur border border-white/20"><div className="text-[10px] uppercase font-bold text-white/70">Total Fee</div><div className="text-xl font-black text-white">{formatINR(summary?.total || 0)}</div></div>
            <div className="p-3 rounded-xl bg-emerald-500/30 backdrop-blur border border-emerald-400/40"><div className="text-[10px] uppercase font-bold text-white/80">Paid</div><div className="text-xl font-black text-emerald-100">{formatINR(summary?.paid || 0)}</div></div>
            <div className="p-3 rounded-xl bg-red-500/30 backdrop-blur border border-red-400/40"><div className="text-[10px] uppercase font-bold text-white/80">Pending</div><div className="text-xl font-black text-red-100">{formatINR(summary?.pending || 0)}</div></div>
          </div>
          {/* Progress bar */}
          <div className="mt-4 h-2.5 rounded-full bg-white/15 overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-emerald-400 to-emerald-300 transition-all duration-700" style={{ width: `${percent}%` }} />
          </div>
          <div className="text-[11px] mt-1 flex items-center justify-between text-white/80">
            <span className="font-semibold">{percent}% collected</span>
            <span>{studentPayments.length} payment(s) recorded</span>
          </div>
        </div>

        {/* Fees + Installments */}
        <div className="p-6 space-y-4">
          <div className="text-xs font-black uppercase text-slate-700 flex items-center gap-2"><CalendarDays className="w-4 h-4 text-orange-500" /> Installment Schedule</div>
          {loading && <div className="text-slate-500 text-sm">Loading…</div>}
          {!loading && fees.map(f => (
            <div key={f.id} className="rounded-2xl border-2 border-slate-100 overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 flex items-center justify-between">
                <div className="font-bold text-slate-800">{f.course} <span className="text-slate-400 font-normal">·</span> <span className="text-xs text-slate-500">{f.batchName || 'No batch'}</span></div>
                <Badge className={`border-0 ${f.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : f.status === 'partial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{f.status?.toUpperCase()}</Badge>
              </div>
              <div className="divide-y">
                {(f.installments || []).map((inst, idx) => {
                  const isOverdue = !inst.paid && inst.dueDate && new Date(inst.dueDate) < new Date();
                  const meta = inst.method ? METHOD_META[inst.method] : null;
                  return (
                    <div key={idx} className={`flex items-center gap-3 px-4 py-3 ${inst.paid ? 'bg-emerald-50/40' : isOverdue ? 'bg-red-50/40' : ''}`}>
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-xs flex-shrink-0 ${inst.paid ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : isOverdue ? 'bg-gradient-to-br from-red-500 to-rose-600' : 'bg-gradient-to-br from-orange-400 to-red-500'}`}>{idx + 1}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm truncate">{inst.label}</div>
                        <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                          <span>Due: <b>{inst.dueDate}</b></span>
                          {inst.paid && meta && <Badge className={`${meta.chip} border-0 text-[10px] py-0`}>{meta.label}</Badge>}
                          {inst.paid && <span className="text-emerald-700 font-semibold">Paid {inst.paidDate}</span>}
                          {isOverdue && <Badge className="bg-red-500 text-white border-0 text-[10px] py-0">OVERDUE</Badge>}
                        </div>
                      </div>
                      <div className={`font-black text-base ${inst.paid ? 'text-emerald-700' : 'text-slate-900'}`}>{formatINR(inst.amount)}</div>
                      {inst.paid ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <div className="w-5 h-5 rounded-full border-2 border-red-400" />}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {!loading && !fees.length && <div className="text-center py-8 text-slate-400"><IndianRupee className="w-12 h-12 mx-auto opacity-30 mb-2" /><div>No fee records for this student</div></div>}

          {/* Payments history for this student */}
          {studentPayments.length > 0 && (
            <>
              <div className="text-xs font-black uppercase text-slate-700 flex items-center gap-2 mt-4"><Wallet className="w-4 h-4 text-orange-500" /> Payment Log ({studentPayments.length})</div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {studentPayments.map(p => {
                  const meta = METHOD_META[p.method] || METHOD_META.cash;
                  return (
                    <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100">
                      <Badge className={`${meta.chip} border-0`}>{meta.label}</Badge>
                      <div className="flex-1 min-w-0"><div className="text-sm font-semibold truncate">{p.installmentLabel || '—'}</div><div className="text-xs text-slate-500">{p.receiptNo} · {new Date(p.paidAt).toLocaleDateString('en-GB')}</div></div>
                      <div className="font-bold text-emerald-700">{formatINR(p.amount)}</div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <DialogFooter className="px-6 pb-6"><Button onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- EXPENSES PANEL (Super Admin only) ----------------
const EXPENSE_CATEGORIES = ['Rent', 'Salaries', 'Utilities', 'Marketing', 'Software / Tools', 'Office Supplies', 'Travel', 'Maintenance', 'Equipment', 'Taxes', 'Miscellaneous'];
const CATEGORY_COLORS = { Rent: 'bg-purple-100 text-purple-700', Salaries: 'bg-blue-100 text-blue-700', Utilities: 'bg-cyan-100 text-cyan-700', Marketing: 'bg-pink-100 text-pink-700', 'Software / Tools': 'bg-indigo-100 text-indigo-700', 'Office Supplies': 'bg-amber-100 text-amber-700', Travel: 'bg-teal-100 text-teal-700', Maintenance: 'bg-slate-200 text-slate-700', Equipment: 'bg-emerald-100 text-emerald-700', Taxes: 'bg-red-100 text-red-700', Miscellaneous: 'bg-gray-100 text-gray-700' };

function ExpensesPanel({ currentUser }) {
  const [expenses, setExpenses] = useState([]);
  const [stats, setStats] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [activeMonth, setActiveMonth] = useState('all'); // 'all' | 'YYYY-MM' | '__ALL__'
  const empty = { category: 'Rent', amount: '', description: '', date: new Date().toISOString().slice(0, 10), paidTo: '', paymentMode: 'cash' };
  const [form, setForm] = useState(empty);

  const load = async () => {
    try {
      const [e, s] = await Promise.all([api('/expenses'), api('/expenses/stats')]);
      setExpenses(e.expenses || []);
      setStats(s);
    } catch (err) { toast.error(err.message); }
  };
  useEffect(() => { load(); }, []);

  const openAdd = () => { setEditing(null); setForm(empty); setAddOpen(true); };
  const openEdit = (e) => { setEditing(e); setForm({ category: e.category, amount: String(e.amount), description: e.description || '', date: e.date, paidTo: e.paidTo || '', paymentMode: e.paymentMode || 'cash' }); setAddOpen(true); };

  const submit = async () => {
    if (!form.category || !form.amount || Number(form.amount) <= 0) return toast.error('Category and valid amount required');
    try {
      if (editing) {
        await api(`/expenses/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) });
        notify('Expense updated', `${form.category} · ${formatINR(Number(form.amount))}`);
      } else {
        await api('/expenses', { method: 'POST', body: JSON.stringify(form) });
        notify('Expense recorded', `${form.category} · ${formatINR(Number(form.amount))}`);
      }
      setAddOpen(false); load();
    } catch (e) { toast.error(e.message); }
  };

  const del = async (e) => {
    if (!confirm(`Delete expense "${e.category} · ${formatINR(e.amount)}"?`)) return;
    try { await api(`/expenses/${e.id}`, { method: 'DELETE' }); notify('Expense deleted'); load(); } catch (err) { toast.error(err.message); }
  };

  // Group expenses by month (YYYY-MM)
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const formatMonth = (key) => { const [y, m] = key.split('-'); return `${monthNames[Number(m) - 1]} ${y}`; };
  const getMonthKey = (e) => (e.date || e.createdAt || new Date().toISOString()).slice(0, 7);
  const monthGroups = {};
  for (const e of expenses) { const mk = getMonthKey(e); if (!monthGroups[mk]) monthGroups[mk] = []; monthGroups[mk].push(e); }
  const months = Object.entries(monthGroups).map(([key, es]) => ({
    key, label: formatMonth(key), count: es.length,
    total: es.reduce((a, x) => a + (Number(x.amount) || 0), 0),
    topCat: (() => { const g = {}; for (const x of es) g[x.category] = (g[x.category] || 0) + (Number(x.amount) || 0); const t = Object.entries(g).sort((a,b)=>b[1]-a[1])[0]; return t ? t[0] : '—'; })(),
  })).sort((a, b) => b.key.localeCompare(a.key));

  const filtered = expenses.filter(e => {
    if (activeMonth !== 'all' && activeMonth !== '__ALL__' && getMonthKey(e) !== activeMonth) return false;
    if (filterCat !== 'all' && e.category !== filterCat) return false;
    if (!search) return true;
    return (e.description || '').toLowerCase().includes(search.toLowerCase()) || (e.paidTo || '').toLowerCase().includes(search.toLowerCase()) || e.category.toLowerCase().includes(search.toLowerCase());
  });

  if (!stats) return <div className="text-slate-500">Loading expenses…</div>;

  const kpis = [
    { label: 'Total Revenue', value: formatINR(stats.totalRevenue), icon: TrendingUp, bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-l-emerald-500' },
    { label: 'Total Expenses', value: formatINR(stats.totalExpenses), icon: TrendingDown, bg: 'bg-red-100', text: 'text-red-700', border: 'border-l-red-500' },
    { label: 'Net Profit', value: formatINR(stats.netProfit), icon: PiggyBank, bg: stats.netProfit >= 0 ? 'bg-orange-100' : 'bg-rose-100', text: stats.netProfit >= 0 ? 'text-orange-700' : 'text-rose-700', border: stats.netProfit >= 0 ? 'border-l-orange-500' : 'border-l-rose-500' },
    { label: 'Total Entries', value: stats.expenseCount, icon: Receipt, bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-l-slate-500' },
  ];

  const catEntries = Object.entries(stats.byCategory || {}).sort((a, b) => b[1] - a[1]);
  const maxCat = catEntries.length ? catEntries[0][1] : 1;

  return (
    <div className="space-y-6">
      {/* Header + Back Button */}
      {activeMonth !== 'all' && (
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <Button variant="ghost" size="sm" onClick={() => setActiveMonth('all')} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Monthly Folders</Button>
            <h2 className="text-2xl font-bold flex items-center gap-2">
              {activeMonth === '__ALL__' ? <><List className="w-6 h-6 text-orange-500" /> All Expenses</> : <><FolderOpen className="w-6 h-6 text-orange-500" /> {formatMonth(activeMonth)} · Expenses</>}
            </h2>
            <p className="text-slate-500 text-sm">{filtered.length} entries · {formatINR(filtered.reduce((a, x) => a + (Number(x.amount) || 0), 0))} total</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(c => (
          <Card key={c.label} className={`rounded-2xl border-0 border-l-4 ${c.border} shadow-sm`}>
            <CardContent className="p-5">
              <div className={`w-10 h-10 rounded-xl ${c.bg} ${c.text} flex items-center justify-center`}><c.icon className="w-5 h-5" /></div>
              <div className="mt-3 text-2xl font-bold">{c.value}</div>
              <div className="text-sm text-slate-500">{c.label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Monthly Folders View (default) */}
      {activeMonth === 'all' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-lg flex items-center gap-2"><CalendarDays className="w-5 h-5 text-orange-500" /> Monthly Expense Folders</h3>
            <Badge className="bg-slate-900 text-white border-0">{months.length} months</Badge>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {/* All Expenses master tile */}
            <button onClick={() => setActiveMonth('__ALL__')} className="text-left group">
              <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden bg-gradient-to-br from-slate-900 to-slate-700 text-white">
                <div className="h-24 relative">
                  <List className="absolute right-4 bottom-4 w-16 h-16 text-white/20" />
                  <div className="absolute top-4 left-4 text-white/80 text-xs font-semibold uppercase tracking-wider">All Expenses · Everything</div>
                </div>
                <CardContent className="p-4">
                  <div className="font-bold text-lg">Show All Expenses</div>
                  <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                    <div><div className="text-xs text-white/60">Entries</div><div className="font-bold text-white">{expenses.length}</div></div>
                    <div><div className="text-xs text-white/60">Total</div><div className="font-bold text-rose-300">{formatINR(stats.totalExpenses)}</div></div>
                  </div>
                </CardContent>
              </Card>
            </button>

            {months.map(m => (
              <button key={m.key} onClick={() => setActiveMonth(m.key)} className="text-left group">
                <Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden">
                  <div className="h-24 bg-gradient-to-br from-orange-500 via-orange-500 to-amber-500 relative">
                    <Folder className="absolute right-4 bottom-4 w-16 h-16 text-white/20" />
                    <div className="absolute top-4 left-4 text-white/90 text-xs font-semibold uppercase tracking-wider">{m.key}</div>
                  </div>
                  <CardContent className="p-4">
                    <div className="font-bold text-lg">{m.label}</div>
                    <div className="grid grid-cols-3 gap-2 mt-3 text-sm">
                      <div><div className="text-xs text-slate-500">Entries</div><div className="font-bold">{m.count}</div></div>
                      <div><div className="text-xs text-slate-500">Total</div><div className="font-bold text-red-600">{formatINR(m.total)}</div></div>
                      <div><div className="text-xs text-slate-500">Top Cat</div><div className="font-bold text-orange-600 truncate text-xs">{m.topCat}</div></div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            ))}

            {!months.length && (
              <div className="col-span-4 py-10 text-center text-slate-400">
                <TrendingDown className="w-12 h-12 mx-auto mb-2 opacity-30" />
                <div>No expenses recorded yet. Click below to add your first expense.</div>
                <Button onClick={openAdd} className="mt-4 rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Expense</Button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeMonth !== 'all' && catEntries.length > 0 && (
        <Card className="rounded-3xl border-0 shadow-none">
          <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Tag className="w-4 h-4 text-orange-500" /> Category Breakdown (All Time)</CardTitle><CardDescription>Where the money is going</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {catEntries.map(([cat, amt]) => (
              <div key={cat}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium">{cat}</span>
                  <span className="text-slate-700 font-semibold">{formatINR(amt)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-orange-400 to-red-500 rounded-full transition-all" style={{ width: `${(amt / maxCat) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {activeMonth !== 'all' && (
      <Card className="rounded-3xl border-0 shadow-none">
        <CardHeader className="flex-row items-center justify-between space-y-0 flex-wrap gap-3">
          <div><CardTitle className="flex items-center gap-2"><Building2 className="w-5 h-5 text-orange-500" /> Expense Ledger</CardTitle><CardDescription>All recorded institute expenses</CardDescription></div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input placeholder="Search..." className="pl-9 w-52 rounded-full" value={search} onChange={e => setSearch(e.target.value)} /></div>
            <Select value={filterCat} onValueChange={setFilterCat}><SelectTrigger className="w-44 rounded-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Categories</SelectItem>{EXPENSE_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
            <Button onClick={openAdd} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Expense</Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50"><TableRow><TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Description</TableHead><TableHead>Paid To</TableHead><TableHead>Mode</TableHead><TableHead className="text-right">Amount</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {filtered.map(e => (
                <TableRow key={e.id}>
                  <TableCell className="text-sm">{e.date}</TableCell>
                  <TableCell><Badge className={`border-0 ${CATEGORY_COLORS[e.category] || 'bg-slate-100 text-slate-700'}`}>{e.category}</Badge></TableCell>
                  <TableCell className="max-w-[280px] truncate text-sm text-slate-700">{e.description || <span className="text-slate-400">—</span>}</TableCell>
                  <TableCell className="text-sm">{e.paidTo || <span className="text-slate-400">—</span>}</TableCell>
                  <TableCell className="text-xs uppercase text-slate-500">{e.paymentMode}</TableCell>
                  <TableCell className="text-right font-bold text-red-600">- {formatINR(e.amount)}</TableCell>
                  <TableCell><div className="flex gap-1"><Button size="icon" variant="ghost" onClick={() => openEdit(e)}><Edit3 className="w-4 h-4" /></Button><Button size="icon" variant="ghost" onClick={() => del(e)}><Trash2 className="w-4 h-4 text-red-500" /></Button></div></TableCell>
                </TableRow>
              ))}
              {!filtered.length && (<TableRow><TableCell colSpan={7} className="text-center py-10 text-slate-400"><TrendingDown className="w-10 h-10 mx-auto opacity-40 mb-2" />No expenses in this view.</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? 'Edit Expense' : 'Record New Expense'}</DialogTitle><DialogDescription>Track institute expenses for accurate net profit reporting</DialogDescription></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category *"><Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{EXPENSE_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Amount (₹) *"><Input type="number" min="0" placeholder="e.g. 15000" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} /></Field>
            <Field label="Date *"><Input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></Field>
            <Field label="Payment Mode"><Select value={form.paymentMode} onValueChange={v => setForm(f => ({ ...f, paymentMode: v }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['cash','upi','bank_transfer','card','cheque'].map(m => <SelectItem key={m} value={m}>{m.replace('_',' ').toUpperCase()}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Paid To" full><Input placeholder="Vendor / Recipient name" value={form.paidTo} onChange={e => setForm(f => ({ ...f, paidTo: e.target.value }))} /></Field>
            <Field label="Description" full><Textarea rows={2} placeholder="e.g. October office rent, electricity bill…" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">{editing ? 'Update Expense' : 'Save Expense'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- FACULTY ----------------
function Faculty({ currentUser }) {
  const canManage = can(currentUser, 'faculty.manage');
  const [faculty, setFaculty] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const courses = useCourses();
  const [form, setForm] = useState({ name: '', email: '', phone: '', specialization: '', password: 'faculty@123', commissionPercent: 0 });
  useEffect(() => { if (courses.length && !form.specialization) setForm(f => ({ ...f, specialization: courses[0].name })); }, [courses]);
  const load = () => api('/faculty').then(r => setFaculty(r.faculty));
  useEffect(() => { load(); }, []);
  const submit = async () => { if (!form.name || !form.email) return toast.error('Name and email required'); try { await api('/faculty', { method: 'POST', body: JSON.stringify(form) }); notify('Faculty added', form.name); setAddOpen(false); load(); } catch (e) { toast.error(e.message); } };
  const [editF, setEditF] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', specialization: '', commissionPercent: 0, password: '' });
  const openEdit = (f) => { setEditF(f); setEditForm({ name: f.name || '', email: f.email || '', phone: f.phone || '', specialization: f.specialization || '', commissionPercent: f.commissionPercent || 0, password: '' }); };
  const saveEdit = async () => {
    if (!editForm.name || !editForm.email) return toast.error('Name and email required');
    try { await api(`/faculty/${editF.id}`, { method: 'PATCH', body: JSON.stringify(editForm) }); notify('Faculty updated', editForm.name); setEditF(null); load(); } catch (e) { toast.error(e.message); }
  };
  const specOptions = [...new Set([...courses.map(c => c.name), ...(editForm.specialization ? [editForm.specialization] : [])])];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Faculty</h1><p className="text-slate-500">{faculty.length} mentors</p></div>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          {canManage && <DialogTrigger asChild><Button className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> Add Faculty</Button></DialogTrigger>}
          <DialogContent>
            <DialogHeader><DialogTitle>Add Faculty</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <Field label="Full Name"><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></Field>
              <Field label="Email"><Input value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></Field>
              <Field label="Phone"><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></Field>
              <Field label="Specialization"><Select value={form.specialization} onValueChange={v => setForm({...form, specialization: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Password"><Input value={form.password} onChange={e => setForm({...form, password: e.target.value})} /></Field>
              <Field label="Commission % per student (optional)"><Input type="number" value={form.commissionPercent} onChange={e => setForm({...form, commissionPercent: Number(e.target.value)})} placeholder="e.g. 10 for 10%" /></Field>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">Add</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Dialog open={!!editF} onOpenChange={(o) => !o && setEditF(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Faculty</DialogTitle><DialogDescription>Changes to the name also update their batches and students.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Field label="Full Name"><Input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} /></Field>
            <Field label="Email (login)"><Input type="email" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} /></Field>
            <Field label="Phone"><Input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} /></Field>
            <Field label="Specialization"><Select value={editForm.specialization || undefined} onValueChange={v => setEditForm({ ...editForm, specialization: v })}><SelectTrigger><SelectValue placeholder="Select course" /></SelectTrigger><SelectContent>{specOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Commission % per student"><Input type="number" min="0" value={editForm.commissionPercent} onChange={e => setEditForm({ ...editForm, commissionPercent: Number(e.target.value) })} /></Field>
            <Field label="New Password (leave blank to keep)"><Input value={editForm.password} onChange={e => setEditForm({ ...editForm, password: e.target.value })} placeholder="Leave blank to keep current password" /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEditF(null)}>Cancel</Button><Button onClick={saveEdit} className="bg-orange-500 hover:bg-orange-600 text-white">Save changes</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {faculty.map(f => (
          <Card key={f.id} className="rounded-3xl border-0 shadow-none hover:shadow-md transition">
            <CardContent className="p-5">
              <div className="flex items-start gap-3">
                <Avatar className="w-14 h-14"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-lg font-bold">{initials(f.name)}</AvatarFallback></Avatar>
                <div className="flex-1 min-w-0"><div className="font-bold truncate">{f.name}</div><div className="text-xs text-slate-500 truncate">{f.email}</div>{f.phone && <div className="text-xs text-slate-500 truncate">{f.phone}</div>}<Badge className="mt-2 bg-orange-100 text-orange-800 border-0 text-[10px]">{f.specialization || 'Mentor'}</Badge></div>
                {canManage && <Button size="icon" variant="ghost" onClick={() => openEdit(f)} title="Edit faculty" className="w-9 h-9 bg-[#F2F1EE] hover:bg-[#FFE7DB] flex-shrink-0"><Edit3 className="w-4 h-4" /></Button>}
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t"><div className="text-center"><div className="flex items-center justify-center gap-1 text-amber-500"><Star className="w-3 h-3 fill-amber-400" /><span className="text-sm font-bold">{f.rating?.toFixed(1) || '5.0'}</span></div><div className="text-[10px] text-slate-500 uppercase">Rating</div></div><div className="text-center"><div className="text-sm font-bold">{f.studentsCount || 0}</div><div className="text-[10px] text-slate-500 uppercase">Students</div></div><div className="text-center"><div className="text-sm font-bold">{f.batchesCount || 0}</div><div className="text-[10px] text-slate-500 uppercase">Batches</div></div></div>
              {f.commissionPercent > 0 && (<div className="mt-3 p-3 rounded-2xl bg-[#E6F4EC]"><div className="flex items-center justify-between text-sm"><div className="flex items-center gap-1.5 text-emerald-700"><Percent className="w-3.5 h-3.5" /><span className="font-semibold">{f.commissionPercent}% commission</span></div><div className="font-bold text-emerald-700">{formatINR(f.commissionEarned || 0)}</div></div></div>)}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------------- BATCHES ----------------
function Batches({ currentUser }) {
  const canManage = can(currentUser, 'batches.manage');
  const showFinance = can(currentUser, 'finance.view');
  const [batches, setBatches] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const courses = useCourses();
  const [addOpen, setAddOpen] = useState(false);
  const [editBatch, setEditBatch] = useState(null);
  const [form, setForm] = useState({ name: '', course: '', startDate: '', endDate: '', capacity: 30, facultyId: '' });
  useEffect(() => { if (courses.length && !form.course) setForm(f => ({ ...f, course: courses[0].name })); }, [courses]);
  const load = async () => { const [b, f] = await Promise.all([api('/batches'), canManage ? api('/faculty').catch(() => ({ faculty: [] })) : Promise.resolve({ faculty: [] })]); setBatches(b.batches); setFaculty(f.faculty); };
  useEffect(() => { load(); }, []);
  const openAdd = () => { setEditBatch(null); setForm({ name: '', course: courses[0]?.name || '', startDate: '', endDate: '', capacity: 30, facultyId: '' }); setAddOpen(true); };
  const openEdit = (b) => { setEditBatch(b); setForm({ name: b.name, course: b.course, startDate: b.startDate, endDate: b.endDate, capacity: b.capacity, facultyId: b.facultyId }); setAddOpen(true); };
  const submit = async () => { if (!form.name || !form.facultyId) return toast.error('Name and faculty required'); const fm = faculty.find(f => f.id === form.facultyId); try { if (editBatch) { await api(`/batches/${editBatch.id}`, { method: 'PATCH', body: JSON.stringify({ ...form, facultyName: fm?.name }) }); notify('Batch updated'); } else { await api('/batches', { method: 'POST', body: JSON.stringify({ ...form, facultyName: fm?.name }) }); notify('Batch created', form.name); } setAddOpen(false); load(); } catch (e) { toast.error(e.message); } };
  const del = async (id) => { if (!confirm('Delete this batch?')) return; try { await api(`/batches/${id}`, { method: 'DELETE' }); notify('Batch deleted'); load(); } catch (e) { toast.error(e.message); } };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3"><div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Batches</h1><p className="text-slate-500">{batches.length} active</p></div>{canManage && <Button onClick={openAdd} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Batch</Button>}</div>
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent><DialogHeader><DialogTitle>{editBatch ? 'Edit Batch' : 'Create Batch'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Batch Name"><Input placeholder="e.g. DM-AI-Aug-2025" value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></Field>
            <Field label="Course"><Select value={form.course} onValueChange={v => setForm({...form, course: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Start"><Input type="date" value={form.startDate} onChange={e => setForm({...form, startDate: e.target.value})} /></Field><Field label="End"><Input type="date" value={form.endDate} onChange={e => setForm({...form, endDate: e.target.value})} /></Field></div>
            <Field label="Faculty"><Select value={form.facultyId} onValueChange={v => setForm({...form, facultyId: v})}><SelectTrigger><SelectValue placeholder="Select faculty" /></SelectTrigger><SelectContent>{faculty.map(f => <SelectItem key={f.id} value={f.id}>{f.name} · {f.specialization}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Capacity"><Input type="number" value={form.capacity} onChange={e => setForm({...form, capacity: Number(e.target.value)})} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">{editBatch ? 'Update' : 'Create'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {batches.map(b => (
          <Card key={b.id} className="rounded-3xl border-0 shadow-none hover:shadow-md transition overflow-hidden">
            <div className="h-2 bg-gradient-to-r from-orange-400 to-red-500" />
            <CardContent className="p-5">
              <div className="flex items-start justify-between"><div><div className="font-bold text-lg">{b.name}</div><Badge variant="secondary" className="mt-1 text-[10px]">{b.course}</Badge></div>{canManage && <div className="flex gap-1"><Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(b)}><Edit3 className="w-3.5 h-3.5" /></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-red-500" onClick={() => del(b.id)}><Trash2 className="w-3.5 h-3.5" /></Button></div>}</div>
              <div className="mt-3 space-y-1.5 text-sm"><div className="flex items-center gap-2 text-slate-600"><Users className="w-4 h-4" /> {b.facultyName || '—'}</div><div className="flex items-center gap-2 text-slate-600"><Clock className="w-4 h-4" /> {b.startDate} → {b.endDate}</div></div>
              <div className={`grid ${showFinance ? 'grid-cols-3' : 'grid-cols-1'} gap-2 mt-4 pt-4 border-t text-center`}><div><div className="text-lg font-bold text-orange-600">{b.studentsCount || 0}</div><div className="text-[10px] text-slate-500 uppercase">Students</div></div>{showFinance && <><div><div className="text-sm font-bold text-emerald-600">{formatINR(b.totalRevenue)}</div><div className="text-[10px] text-slate-500 uppercase">Collected</div></div><div><div className="text-sm font-bold text-red-500">{formatINR(b.pendingRevenue)}</div><div className="text-[10px] text-slate-500 uppercase">Pending</div></div></>}</div>
              <div className="mt-3"><div className="flex items-center justify-between text-xs mb-1"><span>Enrollment</span><span>{b.studentsCount || 0}/{b.capacity}</span></div><Progress value={((b.studentsCount || 0) / (b.capacity || 1)) * 100} className="h-2" /></div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------------- COURSES ----------------
function Courses({ currentUser }) {
  const [courses, setCourses] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: '', fee: 30000, duration: '3 Months', description: '' });
  const load = () => api('/courses').then(r => setCourses(r.courses));
  useEffect(() => { load(); }, []);
  const isAdmin = currentUser?.role === 'super_admin';
  const submit = async () => { if (!form.name || !form.fee) return toast.error('Name and fee required'); try { await api('/courses', { method: 'POST', body: JSON.stringify(form) }); notify('Course created', form.name); setAddOpen(false); load(); setForm({ name: '', fee: 30000, duration: '3 Months', description: '' }); } catch (e) { toast.error(e.message); } };
  const del = async (id) => { if (!confirm('Delete this course?')) return; await api(`/courses/${id}`, { method: 'DELETE' }); notify('Course deleted'); load(); };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3"><div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Course Management</h1><p className="text-slate-500">{courses.length} courses offered</p></div>{isAdmin && <Button onClick={() => setAddOpen(true)} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Course</Button>}</div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {courses.map(c => (
          <Card key={c.id} className="rounded-3xl border-0 shadow-none hover:shadow-lg transition overflow-hidden">
            <div className="h-28 bg-gradient-to-br from-orange-500 via-orange-500 to-red-500 relative"><Library className="absolute right-4 bottom-4 w-20 h-20 text-white/20" /><Badge className="absolute top-4 left-4 bg-white text-orange-600 border-0 font-bold">{c.duration}</Badge></div>
            <CardContent className="p-5">
              <div className="flex items-start justify-between"><div className="font-bold text-lg leading-tight">{c.name}</div>{isAdmin && <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => del(c.id)}><Trash2 className="w-3.5 h-3.5" /></Button>}</div>
              <div className="text-sm text-slate-500 mt-2 line-clamp-2">{c.description}</div>
              {c.fee !== undefined && <div className="mt-4 pt-4 border-t"><div className="text-xs text-slate-500 uppercase">Course Fee</div><div className="text-2xl font-black text-orange-600">{formatINR(c.fee)}</div></div>}
              <div className="grid grid-cols-2 gap-2 mt-4 text-center"><div className="p-2 rounded-lg bg-slate-100"><div className="text-lg font-bold">{c.studentsCount}</div><div className="text-[10px] text-slate-500 uppercase">Students</div></div><div className="p-2 rounded-lg bg-slate-100"><div className="text-lg font-bold">{c.batchesCount}</div><div className="text-[10px] text-slate-500 uppercase">Batches</div></div></div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent><DialogHeader><DialogTitle>Add New Course</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Course Name" full><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="e.g. Full Stack Development" /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Fee (₹)"><Input type="number" value={form.fee} onChange={e => setForm({...form, fee: Number(e.target.value)})} /></Field><Field label="Duration"><Input value={form.duration} onChange={e => setForm({...form, duration: e.target.value})} placeholder="e.g. 6 Months" /></Field></div>
            <Field label="Description" full><Textarea rows={3} value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- LMS ----------------
function LMS({ currentUser }) {
  const courses = useCourses();
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [modules, setModules] = useState([]);
  const [progress, setProgress] = useState([]);
  const [moduleOpen, setModuleOpen] = useState(false);
  const [moduleForm, setModuleForm] = useState({ title: '', order: 0 });
  const [lessonOpen, setLessonOpen] = useState(false);
  const [lessonForm, setLessonForm] = useState({ moduleId: '', title: '', type: 'video', contentUrl: '', description: '', duration: '' });
  const [activeLesson, setActiveLesson] = useState(null);
  const isAdmin = can(currentUser, 'lms.manage');

  const loadCourse = async (courseId) => {
    const r = await api(`/lms/course/${courseId}`);
    setModules(r.modules);
    if (currentUser?.role === 'student') { const pg = await api('/lms/my-progress'); setProgress(pg.progress); }
  };
  useEffect(() => { if (selectedCourse) loadCourse(selectedCourse.id); }, [selectedCourse]);
  const isStudent = currentUser?.role === 'student';
  // A student is enrolled in one course — open it straight away
  useEffect(() => { if (isStudent && !selectedCourse && courses.length === 1) setSelectedCourse(courses[0]); }, [courses.length]);

  const addModule = async () => { if (!moduleForm.title) return toast.error('Title required'); try { await api('/lms/modules', { method: 'POST', body: JSON.stringify({ ...moduleForm, courseId: selectedCourse.id }) }); notify('Module added'); setModuleOpen(false); setModuleForm({ title: '', order: 0 }); loadCourse(selectedCourse.id); } catch (e) { toast.error(e.message); } };
  const addLesson = async () => { if (!lessonForm.title || !lessonForm.moduleId) return toast.error('Title and module required'); try { await api('/lms/lessons', { method: 'POST', body: JSON.stringify({ ...lessonForm, courseId: selectedCourse.id }) }); notify('Lesson added'); setLessonOpen(false); setLessonForm({ moduleId: '', title: '', type: 'video', contentUrl: '', description: '', duration: '' }); loadCourse(selectedCourse.id); } catch (e) { toast.error(e.message); } };
  const complete = async (lesson) => { try { await api('/lms/complete', { method: 'POST', body: JSON.stringify({ lessonId: lesson.id, courseId: selectedCourse.id }) }); notify('Lesson completed! +10 XP'); loadCourse(selectedCourse.id); } catch (e) { toast.error(e.message); } };
  const delModule = async (id) => { if (!confirm('Delete module?')) return; await api(`/lms/modules/${id}`, { method: 'DELETE' }); notify('Deleted'); loadCourse(selectedCourse.id); };
  const delLesson = async (id) => { if (!confirm('Delete lesson?')) return; await api(`/lms/lessons/${id}`, { method: 'DELETE' }); notify('Deleted'); loadCourse(selectedCourse.id); };

  const isCompleted = (lessonId) => progress.some(p => p.lessonId === lessonId);
  const totalLessons = modules.reduce((a, m) => a + (m.lessons?.length || 0), 0);
  const completedLessons = modules.reduce((a, m) => a + (m.lessons?.filter(l => isCompleted(l.id)).length || 0), 0);
  const coursePct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  const lessonIcon = { video: Video, pdf: FileText, text: BookOpen };

  if (!selectedCourse) return (
    <div className="space-y-4">
      <div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">{isStudent ? 'My Courses' : 'Learning Management System'}</h1><p className="text-slate-500">{isStudent ? 'Your enrolled course' : 'Select a course to manage modules & lessons'}</p></div>
      {isStudent && !courses.length && <div className="rounded-3xl bg-white p-10 text-center text-slate-500"><PlayCircle className="w-10 h-10 mx-auto mb-3 text-slate-300" />No course assigned yet. Please contact your counselor.</div>}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {courses.map(c => (<button key={c.id} onClick={() => setSelectedCourse(c)} className="text-left group"><Card className="rounded-3xl border-0 shadow-none hover:shadow-[0_12px_30px_-12px_rgba(23,24,28,0.25)] transition group-hover:-translate-y-0.5 overflow-hidden"><div className="h-28 bg-gradient-to-br from-orange-500 to-red-500 relative"><PlayCircle className="absolute right-4 bottom-4 w-20 h-20 text-white/20" /><Badge className="absolute top-4 left-4 bg-white text-orange-600 border-0 font-bold">{c.duration}</Badge></div><CardContent className="p-5"><div className="font-bold text-lg">{c.name}</div>{!isStudent && <div className="text-xs text-slate-500 mt-1">{c.studentsCount} students enrolled</div>}<div className="flex items-center gap-1 mt-3 text-orange-500 font-medium text-sm">{isStudent ? 'Continue learning' : 'Enter Course'} <ChevronRight className="w-4 h-4" /></div></CardContent></Card></button>))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>{!(isStudent && courses.length <= 1) && <Button variant="ghost" size="sm" onClick={() => setSelectedCourse(null)} className="mb-1 -ml-2"><ArrowLeft className="w-4 h-4 mr-1" /> All Courses</Button>}<h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">{selectedCourse.name}</h1><p className="text-slate-500">{modules.length} modules · {totalLessons} lessons</p></div>
        {isAdmin && (<div className="flex gap-2"><Button onClick={() => setModuleOpen(true)} variant="outline" className="rounded-full"><Layers className="w-4 h-4 mr-1" /> New Module</Button><Button onClick={() => { setLessonForm(f => ({ ...f, moduleId: modules[0]?.id || '' })); setLessonOpen(true); }} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Lesson</Button></div>)}
      </div>

      {currentUser?.role === 'student' && totalLessons > 0 && (
        <Card className="rounded-3xl border-0 shadow-none bg-gradient-to-r from-orange-50 to-amber-50"><CardContent className="p-5 flex items-center gap-4 flex-wrap"><Trophy className="w-10 h-10 text-orange-500" /><div className="flex-1 min-w-[200px]"><div className="text-sm text-slate-500">Your progress</div><div className="text-2xl font-bold">{coursePct}% Complete</div><Progress value={coursePct} className="h-2 mt-2" /></div><div className="text-right"><div className="text-3xl font-black text-orange-600">{completedLessons}/{totalLessons}</div><div className="text-xs text-slate-500">Lessons</div></div></CardContent></Card>
      )}

      <div className="space-y-3">
        {modules.map((m, mIdx) => (
          <Card key={m.id} className="rounded-3xl border-0 shadow-none">
            <CardHeader className="flex-row items-center justify-between space-y-0"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center font-bold">{mIdx + 1}</div><div><CardTitle className="text-base">{m.title}</CardTitle><CardDescription>{m.lessons?.length || 0} lessons</CardDescription></div></div>{isAdmin && <Button size="icon" variant="ghost" className="text-red-500 h-8 w-8" onClick={() => delModule(m.id)}><Trash2 className="w-3.5 h-3.5" /></Button>}</CardHeader>
            <CardContent className="pt-0 space-y-2">
              {m.lessons?.map((l, lIdx) => { const Icon = lessonIcon[l.type] || Video; const done = isCompleted(l.id); return (
                <div key={l.id} className={`flex items-center gap-3 p-3 rounded-xl border ${done ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 hover:bg-slate-100'}`}>
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${done ? 'bg-emerald-500 text-white' : 'bg-white text-orange-600'}`}>{done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}</div>
                  <div className="flex-1 min-w-0"><div className="font-medium text-sm">{lIdx + 1}. {l.title}</div><div className="text-xs text-slate-500 flex items-center gap-2"><Badge variant="outline" className="text-[9px] px-1">{l.type}</Badge>{l.duration && <span>· {l.duration}</span>}</div></div>
                  <Button size="sm" onClick={() => setActiveLesson(l)} className="bg-slate-900 hover:bg-slate-800 text-white h-8"><PlayCircle className="w-3.5 h-3.5 mr-1" />Open</Button>
                  {currentUser?.role === 'student' && !done && <Button size="sm" onClick={() => complete(l)} variant="outline" className="h-8">Mark Done</Button>}
                  {isAdmin && <Button size="icon" variant="ghost" className="text-red-500 h-8 w-8" onClick={() => delLesson(l.id)}><Trash2 className="w-3.5 h-3.5" /></Button>}
                </div>
              );})}
              {!m.lessons?.length && <div className="text-sm text-slate-400 py-3 text-center">No lessons yet</div>}
            </CardContent>
          </Card>
        ))}
        {!modules.length && <div className="text-center py-10 text-slate-400"><Layers className="w-12 h-12 mx-auto mb-3 opacity-30" /><div>No modules yet. {isAdmin && 'Add your first module to get started!'}</div></div>}
      </div>

      <Dialog open={moduleOpen} onOpenChange={setModuleOpen}><DialogContent><DialogHeader><DialogTitle>New Module</DialogTitle></DialogHeader><div className="space-y-3"><Field label="Module Title" full><Input value={moduleForm.title} onChange={e => setModuleForm({...moduleForm, title: e.target.value})} placeholder="e.g. Introduction to Digital Marketing" /></Field><Field label="Order" full><Input type="number" value={moduleForm.order} onChange={e => setModuleForm({...moduleForm, order: Number(e.target.value)})} /></Field></div><DialogFooter><Button variant="outline" onClick={() => setModuleOpen(false)}>Cancel</Button><Button onClick={addModule} className="bg-orange-500 hover:bg-orange-600 text-white">Create</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={lessonOpen} onOpenChange={setLessonOpen}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>New Lesson</DialogTitle></DialogHeader><div className="space-y-3">
        <Field label="Module" full><Select value={lessonForm.moduleId} onValueChange={v => setLessonForm({...lessonForm, moduleId: v})}><SelectTrigger><SelectValue placeholder="Select module" /></SelectTrigger><SelectContent>{modules.map(m => <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>)}</SelectContent></Select></Field>
        <Field label="Title" full><Input value={lessonForm.title} onChange={e => setLessonForm({...lessonForm, title: e.target.value})} /></Field>
        <Field label="Type" full><RadioGroup value={lessonForm.type} onValueChange={v => setLessonForm({...lessonForm, type: v})} className="flex gap-3 pt-1">{[['video','Video'],['pdf','PDF'],['text','Text Notes']].map(([v,l]) => <label key={v} className={`flex items-center gap-2 cursor-pointer border rounded-full px-4 py-1.5 ${lessonForm.type === v ? 'border-orange-500 bg-orange-50' : ''}`}><RadioGroupItem value={v} /><span>{l}</span></label>)}</RadioGroup></Field>
        <Field label={lessonForm.type === 'video' ? 'Video URL (YouTube/Vimeo/etc.)' : lessonForm.type === 'pdf' ? 'PDF URL / Drive Link' : 'Content'} full><Input value={lessonForm.contentUrl} onChange={e => setLessonForm({...lessonForm, contentUrl: e.target.value})} placeholder={lessonForm.type === 'video' ? 'https://youtube.com/embed/...' : 'https://...'} /></Field>
        <Field label="Duration"><Input value={lessonForm.duration} onChange={e => setLessonForm({...lessonForm, duration: e.target.value})} placeholder="e.g. 15 min" /></Field>
        <Field label="Description"><Input value={lessonForm.description} onChange={e => setLessonForm({...lessonForm, description: e.target.value})} /></Field>
      </div><DialogFooter><Button variant="outline" onClick={() => setLessonOpen(false)}>Cancel</Button><Button onClick={addLesson} className="bg-orange-500 hover:bg-orange-600 text-white">Add Lesson</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={!!activeLesson} onOpenChange={(o) => !o && setActiveLesson(null)}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          {activeLesson && (<>
            <DialogHeader><DialogTitle>{activeLesson.title}</DialogTitle><DialogDescription>{activeLesson.description}</DialogDescription></DialogHeader>
            {activeLesson.type === 'video' && activeLesson.contentUrl && (
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                <iframe src={activeLesson.contentUrl.replace('watch?v=', 'embed/')} className="w-full h-full" allowFullScreen title={activeLesson.title} />
              </div>
            )}
            {activeLesson.type === 'pdf' && activeLesson.contentUrl && (<div className="p-4 rounded-xl bg-slate-100"><a href={activeLesson.contentUrl} target="_blank" rel="noopener" className="text-orange-600 font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Open PDF in new tab</a></div>)}
            {activeLesson.type === 'text' && (<div className="p-4 rounded-xl bg-slate-50 whitespace-pre-wrap text-sm">{activeLesson.contentUrl}</div>)}
            <DialogFooter>{currentUser?.role === 'student' && !isCompleted(activeLesson.id) && <Button onClick={() => { complete(activeLesson); setActiveLesson(null); }} className="bg-orange-500 hover:bg-orange-600 text-white">Mark Complete · +10 XP</Button>}<Button onClick={() => setActiveLesson(null)}>Close</Button></DialogFooter>
          </>)}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- ASSIGNMENTS ----------------
// ---------------- ASSIGNMENT FORMS: students do the whole assignment inside the LMS ----------------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fieldInput = 'w-full h-9 rounded-lg border border-[#E4E2DD] bg-white px-2.5 text-sm outline-none focus:border-[#EE5A28] focus:ring-2 focus:ring-[#EE5A28]/15 disabled:bg-[#F7F6F3]';
const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

function FormCell({ c, value, onChange, readOnly, row, answers }) {
  if (c.t === 'calc') { let v = ''; try { v = c.calc(row || {}); } catch {} return <span className="text-sm font-bold text-[#1F7A50] px-1">{v || '—'}</span>; }
  if (readOnly) {
    if (c.t === 'link' && value) return <a href={value} target="_blank" rel="noreferrer" className="text-sm text-[#2A4BB8] underline break-all">{value}</a>;
    return <span className="text-sm whitespace-pre-wrap break-words">{value || <span className="text-[#B8B8BD]">—</span>}</span>;
  }
  if (c.t === 'select') { const opts = selectOpts(c, answers); return <select value={value || ''} onChange={e => onChange(e.target.value)} className={fieldInput}><option value="">Choose…</option>{opts.map(o => <option key={o} value={o}>{o}</option>)}</select>; }
  if (c.t === 'long') return <textarea value={value || ''} onChange={e => onChange(e.target.value)} rows={2} className={`${fieldInput} h-auto py-1.5 min-h-[36px]`} />;
  return <input value={value || ''} onChange={e => onChange(e.target.value)} inputMode={c.t === 'num' ? 'decimal' : undefined} type={c.t === 'link' ? 'url' : 'text'} placeholder={c.t === 'link' ? 'https://' : ''} className={fieldInput} />;
}

function FormTable({ f, value, onChange, readOnly, answers }) {
  const count = tableRowCount(f, value);
  const list = Array.from({ length: count }, (_, i) => (Array.isArray(value) && value[i]) || {});
  const setCell = (i, k, v) => { const next = list.map((r, j) => j === i ? { ...r, [k]: v } : r); onChange(next); };
  const canAdd = !f.rows && !readOnly && count < (f.maxRows || 60);
  const canRemove = (i) => !f.rows && !readOnly && count > (f.minRows || 1) && i >= (f.minRows || 1);
  const shown = readOnly && !f.rows ? list.filter((r, i) => i < (f.minRows || 1) || Object.values(r).some(v => String(v || '').trim())) : list;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-[#ECEBE7]">
        <table className="w-full text-left border-collapse min-w-[560px]">
          <thead><tr className="bg-[#17181C] text-white">
            {(f.rows || f.numbered || f.rowLabel) && <th className="px-3 py-2 text-[11px] font-extrabold w-[120px]">{f.rowLabel || '#'}</th>}
            {f.cols.map(c => <th key={c.k} className="px-2 py-2 text-[11px] font-extrabold">{c.label}</th>)}
            {canAdd && <th className="w-8" />}
          </tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i} className="border-t border-[#F0EFEB] align-top">
                {(f.rows || f.numbered || f.rowLabel) && <td className="px-3 py-2 text-xs font-bold text-[#5C5D64] whitespace-nowrap">{f.rows ? f.rows[i] : i + 1}</td>}
                {f.cols.map(c => <td key={c.k} className="px-1.5 py-1.5 min-w-[110px]"><FormCell c={c} value={r[c.k]} row={r} answers={answers} readOnly={readOnly} onChange={v => setCell(i, c.k, v)} /></td>)}
                {canAdd && <td className="pr-1.5 py-1.5">{canRemove(i) && <button type="button" aria-label="Remove row" onClick={() => onChange(list.filter((_, j) => j !== i))} className="w-7 h-7 rounded-full hover:bg-[#F2F1EE] flex items-center justify-center text-[#84858C]"><X className="w-3.5 h-3.5" /></button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canAdd && <button type="button" onClick={() => onChange([...list, {}])} className="text-xs font-extrabold text-[#EE5A28] flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{f.addLabel || 'Add row'}</button>}
    </div>
  );
}

function FormField({ f, value, onChange, readOnly, answers }) {
  const label = <div className="text-xs font-bold text-[#3B3D45] mb-1">{f.label}{f.req && !readOnly ? <span className="text-[#EE5A28]"> *</span> : null}</div>;
  if (f.t === 'table') return <div className="md:col-span-2">{f.label && <div className="text-[13px] text-[#5C5D64] mb-2">{f.label}</div>}<FormTable f={f} value={value} onChange={onChange} readOnly={readOnly} answers={answers} /></div>;
  if (f.t === 'image') return <div className="md:col-span-2">{label}{readOnly ? (value?.length ? <AttachmentList files={value} compact /> : <span className="text-sm text-[#B8B8BD]">—</span>) : <FilePicker value={value || []} onChange={onChange} purpose="submission" max={f.max || 6} hint="Screenshots or photos (JPG, PNG) — up to 25 MB each" />}</div>;
  if (readOnly) return <div className={f.t === 'long' ? 'md:col-span-2' : ''}>{label}{f.t === 'link' && value ? <a href={value} target="_blank" rel="noreferrer" className="text-sm text-[#2A4BB8] underline break-all">{value}</a> : <div className="text-sm whitespace-pre-wrap break-words">{value || <span className="text-[#B8B8BD]">—</span>}</div>}</div>;
  if (f.t === 'long') return <div className="md:col-span-2">{label}<textarea value={value || ''} onChange={e => onChange(e.target.value)} rows={4} placeholder={f.ph || ''} className={`${fieldInput} h-auto py-2`} /></div>;
  if (f.t === 'select') return <div>{label}<select value={value || ''} onChange={e => onChange(e.target.value)} className={fieldInput}><option value="">Choose…</option>{selectOpts(f, answers).map(o => <option key={o} value={o}>{o}</option>)}</select></div>;
  if (f.t === 'char') return <div className="md:col-span-2">{label}<div className="relative"><input value={value || ''} maxLength={f.max} onChange={e => onChange(e.target.value)} placeholder={f.ph || ''} className={`${fieldInput} pr-16`} /><span className={`absolute right-2.5 top-2 text-[11px] font-bold ${(value || '').length > f.max ? 'text-[#B42318]' : 'text-[#84858C]'}`}>{(value || '').length}/{f.max}</span></div></div>;
  return <div>{label}<input value={value || ''} onChange={e => onChange(e.target.value)} type={f.t === 'date' ? 'date' : f.t === 'link' ? 'url' : 'text'} inputMode={f.t === 'num' ? 'decimal' : undefined} placeholder={f.ph || (f.t === 'link' ? 'https://' : '')} className={fieldInput} /></div>;
}

function GuideFormView({ code, value, onChange, readOnly }) {
  const form = formFor(code);
  if (!form) return null;
  const a = value || {};
  const set = (k, v) => onChange && onChange({ ...a, [k]: v });
  return (
    <div className="space-y-4">
      {form.sections.map((sct, i) => (
        <div key={i} className="rounded-2xl border border-[#ECEBE7] bg-white p-4">
          <div className="font-extrabold text-[15px] mb-3">{sct.title}</div>
          <div className="grid md:grid-cols-2 gap-3">{sct.fields.map(f => <FormField key={f.k} f={f} value={a[f.k]} answers={a} readOnly={readOnly} onChange={v => set(f.k, v)} />)}</div>
        </div>
      ))}
    </div>
  );
}

function FormChecks({ checks }) {
  if (!checks?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {checks.map((c, i) => <span key={i} className={`text-xs font-bold rounded-full px-3 py-1.5 flex items-center gap-1.5 ${c.ok ? 'bg-[#E6F4EC] text-[#1F7A50]' : 'bg-[#FDE8E8] text-[#B42318]'}`}>{c.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}{c.label}{c.detail ? <span className="font-semibold opacity-80">· {c.detail}</span> : null}</span>)}
    </div>
  );
}

// A4 page of a student's answers, opened for "Save as PDF"
async function printGuideWork({ asg, answers, studentName, sub }) {
  const form = formFor(asg.guideCode); if (!form) return;
  const w = window.open('', '_blank');
  if (!w) return toast.error('Allow pop-ups to download the PDF');
  w.document.write('<p style="font-family:sans-serif;padding:24px">Preparing your PDF…</p>');
  const imgs = {};
  for (const f of formFields(form).filter(x => x.t === 'image')) for (const file of (answers[f.k] || [])) {
    try { const token = localStorage.getItem('token'); const r = await fetch(`${API}/files/${file.id}?inline=1`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); if (r.ok) imgs[file.id] = await blobToDataUrl(await r.blob()); } catch {}
  }
  const val = (f, v) => f.t === 'link' && v ? `<a href="${esc(v)}">${esc(v)}</a>` : esc(v || '—').replace(/\n/g, '<br>');
  const body = form.sections.map(sct => `<h2>${esc(sct.title)}</h2>` + sct.fields.map(f => {
    const v = answers[f.k];
    if (f.t === 'table') {
      const count = tableRowCount(f, v); const list = Array.from({ length: count }, (_, i) => (Array.isArray(v) && v[i]) || {});
      const rowsHtml = list.filter((r, i) => f.rows || i < (f.minRows || 1) || Object.values(r).some(x => String(x || '').trim())).map((r, i) => `<tr>${(f.rows || f.numbered || f.rowLabel) ? `<td class="rl">${esc(f.rows ? f.rows[i] : i + 1)}</td>` : ''}${f.cols.map(c => { let x = r[c.k]; if (c.t === 'calc') { try { x = c.calc(r); } catch { x = ''; } } return `<td>${val(c, x)}</td>`; }).join('')}</tr>`).join('');
      return `${f.label ? `<p class="hint">${esc(f.label)}</p>` : ''}<table><thead><tr>${(f.rows || f.numbered || f.rowLabel) ? `<th>${esc(f.rowLabel || '#')}</th>` : ''}${f.cols.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
    }
    if (f.t === 'image') return `<div class="f"><b>${esc(f.label)}</b><div class="imgs">${(v || []).map(file => imgs[file.id] ? `<img src="${imgs[file.id]}">` : `<span>${esc(file.name)}</span>`).join('') || '—'}</div></div>`;
    return `<div class="f"><b>${esc(f.label)}</b><div>${val(f, v)}</div></div>`;
  }).join('')).join('');
  const { checks } = checkAnswers(asg.guideCode, answers);
  const graded = sub && sub.grade !== null && sub.grade !== undefined;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(asg.guideCode)} · ${esc(studentName)}</title><style>
  @page{size:A4;margin:14mm} *{box-sizing:border-box} body{font-family:Inter,Segoe UI,Roboto,Arial,sans-serif;color:#17181C;font-size:11pt;line-height:1.45;margin:0}
  .bar{background:#F2F1EE;padding:10px 14px;font-size:10pt;display:flex;gap:10px;align-items:center} .bar button{background:#EE5A28;color:#fff;border:0;border-radius:999px;padding:8px 16px;font-weight:700;cursor:pointer}
  .wrap{padding:8mm 14mm;max-width:210mm;margin:0 auto} header{border-bottom:3px solid #17181C;padding-bottom:10px;margin-bottom:12px} .brand{font-weight:800;color:#EE5A28;letter-spacing:.02em;font-size:10pt}
  h1{font-size:18pt;margin:4px 0 6px;letter-spacing:-.02em} .meta{font-size:10pt;color:#5C5D64} h2{font-size:12.5pt;margin:16px 0 6px;padding-top:8px;border-top:1px solid #E4E2DD}
  .f{margin:6px 0;break-inside:avoid} .f b{display:block;font-size:9.5pt;color:#5C5D64;font-weight:700} .hint{font-size:9.5pt;color:#6E6F76;margin:2px 0 4px}
  table{width:100%;border-collapse:collapse;margin:4px 0 8px;font-size:9.5pt} th{background:#17181C;color:#fff;text-align:left;padding:5px 6px;font-size:9pt} td{border-bottom:1px solid #ECEBE7;padding:5px 6px;vertical-align:top;word-break:break-word} td.rl{font-weight:700;color:#5C5D64;white-space:nowrap}
  tr{break-inside:avoid} .imgs{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px} .imgs img{max-width:48%;max-height:90mm;border:1px solid #E4E2DD;border-radius:6px}
  .checks span{display:inline-block;font-size:9pt;border-radius:999px;padding:3px 9px;margin:2px 4px 2px 0} .ok{background:#E6F4EC;color:#1F7A50} .no{background:#FDE8E8;color:#B42318}
  .grade{margin-top:10px;padding:10px 12px;border-left:4px solid #EE5A28;background:#FFF8F4;font-size:10pt} @media print{.bar{display:none}.wrap{padding:0;max-width:none}}
  </style></head><body><div class="bar"><button onclick="print()">Save as PDF</button><span>In the print window choose “Save as PDF”.</span></div><div class="wrap">
  <header><div class="brand">ZERO TO SKILL · RAJKOT</div><h1>${esc(asg.title)}</h1><div class="meta">${esc(studentName)} · ${esc(asg.batchName || '')} · ${sub?.submittedAt ? 'Submitted ' + esc(new Date(sub.submittedAt).toLocaleString('en-IN')) : 'Draft'} · ${esc(asg.maxScore)} points</div></header>
  ${checks.length ? `<div class="checks">${checks.map(c => `<span class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✗'} ${esc(c.label)}${c.detail ? ' · ' + esc(c.detail) : ''}</span>`).join('')}</div>` : ''}
  ${graded ? `<div class="grade"><b>Marks: ${esc(sub.grade)}/${esc(asg.maxScore)}</b>${sub.feedback ? '<br>' + esc(sub.feedback).replace(/\n/g, '<br>') : ''}</div>` : ''}
  ${body}</div><script>setTimeout(function(){print()},400)</script></body></html>`;
  w.document.open(); w.document.write(html); w.document.close();
}

function AssignmentWorkspace({ a, user, onSubmitted, isOverdue }) {
  const sub = a.mySubmission;
  const closed = isOverdue && a.allowLate === false;
  const [editing, setEditing] = useState(!sub);
  const [answers, setAnswers] = useState(null);
  const [status, setStatus] = useState('');
  const [selfTicks, setSelfTicks] = useState({});
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false);
  const form = formFor(a.guideCode);
  useEffect(() => {
    let live = true;
    (async () => {
      let d = null;
      try { d = (await api(`/assignments/${a.id}/draft`)).draft; } catch {}
      if (!live) return;
      const base = sub?.answers || {};
      setAnswers(d && (!sub || new Date(d.updatedAt) > new Date(sub.submittedAt)) ? d.answers : base);
      if (d && sub && new Date(d.updatedAt) > new Date(sub.submittedAt)) setEditing(true);
    })();
    return () => { live = false; };
  }, [a.id]);
  useEffect(() => {
    if (!editing || !answers || !dirty.current) return;
    setStatus('Saving…');
    const t = setTimeout(async () => { try { await api(`/assignments/${a.id}/draft`, { method: 'POST', body: JSON.stringify({ answers }) }); setStatus(`Draft saved ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`); } catch (e) { setStatus('Not saved — check your internet'); } }, 1200);
    return () => clearTimeout(t);
  }, [answers, editing]);
  if (!form) return null;
  if (!answers) return <div className="rounded-2xl bg-[#F7F6F3] p-6 text-sm font-bold text-[#6E6F76]">Loading your work…</div>;
  const change = (v) => { dirty.current = true; setAnswers(v); setConfirm(false); };
  const { missing, checks } = checkAnswers(a.guideCode, answers);
  const failing = checks.filter(c => !c.ok);
  const self = form.self || [];
  const submit = async (force) => {
    if (missing.length) return toast.error(`Fill these first: ${missing.join(', ')}`);
    if (self.some((_, i) => !selfTicks[i])) return toast.error('Tick the points under "Before you submit"');
    if (failing.length && !force) { setConfirm(true); return; }
    setBusy(true);
    try { await api(`/assignments/${a.id}/submit`, { method: 'POST', body: JSON.stringify({ answers }) }); dirty.current = false; notify('Submitted! 🎉', 'Your work has been sent to your faculty'); setEditing(false); setConfirm(false); onSubmitted && onSubmitted(); }
    catch (e) { toast.error(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="font-extrabold text-lg tracking-tight">Your work</div>
        <div className="flex items-center gap-2 flex-wrap">
          {editing && status && <span className="text-xs font-bold text-[#6E6F76]">{status}</span>}
          {!editing && <Button size="sm" variant="outline" onClick={() => printGuideWork({ asg: a, answers, studentName: user?.name || '', sub })}><Download className="w-3.5 h-3.5 mr-1" />Download PDF</Button>}
          {!editing && !closed && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><RotateCcw className="w-3.5 h-3.5 mr-1" />Edit and resubmit</Button>}
        </div>
      </div>
      {sub && !editing && <div className="text-xs text-[#6E6F76]">Submitted {new Date(sub.submittedAt).toLocaleString('en-IN')}{sub.attempts > 1 ? ` · attempt ${sub.attempts}` : ''}{sub.late ? ' · late' : ''}</div>}
      {closed && !sub && <div className="rounded-2xl bg-[#FDE8E8] text-[#B42318] p-4 text-sm font-bold">The deadline has passed and late submissions are closed.</div>}
      <GuideFormView code={a.guideCode} value={answers} onChange={change} readOnly={!editing || closed} />
      <div className="rounded-2xl bg-[#F7F6F3] p-4 space-y-3">
        <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C]">CHECKED BY THE SYSTEM</div>
        <FormChecks checks={checks} />
        {editing && !closed && self.length > 0 && (
          <div className="space-y-1.5"><div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] pt-1">BEFORE YOU SUBMIT</div>
            {self.map((t, i) => <button key={i} type="button" onClick={() => setSelfTicks(x => ({ ...x, [i]: !x[i] }))} className="w-full flex items-start gap-2 text-left text-sm rounded-xl bg-white px-3 py-2">{selfTicks[i] ? <CheckSquare className="w-4 h-4 text-[#1F8A5B] flex-shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-[#84858C] flex-shrink-0 mt-0.5" />}<span>{t}</span></button>)}
          </div>
        )}
        {editing && !closed && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            {missing.length > 0 && <span className="text-xs font-bold text-[#B42318]">Still empty: {missing.join(', ')}</span>}
            {confirm ? <>
              <span className="text-xs font-bold text-[#7A5A00]">{failing.length} check{failing.length > 1 ? 's' : ''} not passed yet. Fix them, or submit anyway?</span>
              <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>Keep working</Button>
              <Button size="sm" disabled={busy} onClick={() => submit(true)} className="bg-[#17181C] text-white">Submit anyway</Button>
            </> : <Button disabled={busy} onClick={() => submit(false)} className="ml-auto bg-[#EE5A28] hover:bg-[#D94A1A] text-white h-11 px-6"><Upload className="w-4 h-4 mr-1" />{busy ? 'Submitting…' : sub ? 'Submit again' : 'Submit'}</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- AI CHECK (Gemini): suggested marks and feedback for faculty ----------------
const aiFeedbackText = (r) => [...(r.stars || []).map(x => `⭐ ${x}`), r.wish ? `🙏 Wish: ${r.wish}` : '', ...(r.mistakes?.length ? ['', 'What to fix:', ...r.mistakes.map(m => `• ${m}`)] : [])].filter((x, i, a) => x !== '' || (i > 0 && i < a.length - 1)).join('\n');
function AiBox({ s, asg, onApprove, onUse, onRecheck }) {
  const ai = s.ai; if (!ai) return null;
  const graded = s.grade !== null && s.grade !== undefined;
  if (ai.status === 'off') return null;
  if (['queued', 'checking', 'waiting'].includes(ai.status)) return <div className="rounded-xl bg-[#F3F0FF] text-[#4B3BA8] px-3 py-2 text-xs font-bold flex items-center gap-2"><Sparkles className="w-3.5 h-3.5" />{ai.status === 'checking' ? 'AI is checking this work…' : ai.status === 'waiting' ? (ai.error || 'The AI check will try again soon') : 'AI check is waiting in line (usually a minute or two)'}</div>;
  if (ai.status !== 'done') return <div className="rounded-xl bg-[#F7F6F3] text-[#5C5D64] px-3 py-2 text-xs font-bold flex items-center gap-2 flex-wrap"><AlertCircle className="w-3.5 h-3.5" />AI check could not run{ai.error ? `: ${ai.error}` : ''}. Please check this one yourself.<button onClick={onRecheck} className="underline">Try again</button></div>;
  const r = ai.result || {}; const sug = ai.suggested || {};
  const sendAt = new Date(new Date(s.submittedAt).getTime() + 24 * 3600 * 1000);
  return (
    <div className="rounded-2xl border border-[#E4DEFF] bg-[#FAF8FF] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-extrabold text-sm flex items-center gap-2"><Sparkles className="w-4 h-4 text-[#6D4AFF]" />AI check suggests {sug.grade}/{asg.maxScore}{sug.capPercent < 100 ? ` (max ${sug.capPercent}%: ${sug.capReason})` : ''}</div>
        <div className="text-[11px] font-bold text-[#6E6F76]">Correct {r.correct} · Smart thinking {r.smart} · Quality {r.quality} · Clear {r.clear} = {r.total20}/20</div>
      </div>
      {r.aiCopySuspected && <div className="text-xs font-bold text-[#B42318] bg-[#FDE8E8] rounded-lg px-3 py-2">This looks like unedited AI text. Guide rule: pure AI copy-paste = max 50%. It will not be sent automatically, please decide.</div>}
      <div className="text-sm space-y-1">{(r.stars || []).map((x, i) => <div key={i}>⭐ {x}</div>)}{r.wish && <div>🙏 <b>Wish:</b> {r.wish}</div>}</div>
      {r.mistakes?.length > 0 && <div className="text-sm"><div className="text-[11px] font-extrabold text-[#84858C] tracking-[0.16em] mb-1">MISTAKES</div><ul className="list-disc pl-5 space-y-0.5">{r.mistakes.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
      {r.summary && <div className="text-xs text-[#6E6F76]">For you: {r.summary}</div>}
      {!graded ? (
        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" onClick={onApprove} className="bg-[#6D4AFF] hover:bg-[#5936E8] text-white">Approve and send</Button>
          <Button size="sm" variant="outline" onClick={onUse}>Edit before sending</Button>
          <button onClick={onRecheck} className="text-xs font-bold text-[#6E6F76] hover:text-[#17181C]">Check again</button>
          {!r.aiCopySuspected && <span className="text-[11px] font-bold text-[#6E6F76] ml-auto">If you do nothing, it goes to the student {sendAt > Date.now() ? 'on ' + sendAt.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'in a few minutes'}</span>}
        </div>
      ) : <div className="text-[11px] font-bold text-[#1F7A50]">{ai.released ? `Sent to the student${s.gradedBy ? ` · ${s.gradedBy}` : ''}` : 'Faculty gave the marks'}</div>}
    </div>
  );
}

// ---------------- STUDENT ACTIVITY GUIDE (Course plan + brief) ----------------
const GUIDE_RULES = 'Late up to 2 days: max 80% of points · Redo within 5 days: max 90% · Pure AI copy-paste: max 50% · Copying a friend: 0 for both';
const GUIDE_MARKS = 'Marks 1–5 on 4 things: Correct? · Smart thinking? · Good quality? · Clear to read? Total out of 20, changed to the assignment\'s points.';
const addDaysYmd = (ymd, n) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + n); return ymdLocal(d); };
const nextSaturdayYmd = () => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return ymdLocal(d); };
// Guide weeks run Monday to Saturday; week 1 starts on the batch start date if it is a Monday, otherwise on the next Monday (same rule as the server)
const guideWeekOne = (start) => addDaysYmd(start, (8 - new Date(`${start}T00:00:00`).getDay()) % 7);
const guideDueDate = (batch, week, day) => {
  const start = String(batch?.startDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) { const v = addDaysYmd(guideWeekOne(start), (week - 1) * 7 + (day - 1)); if (v >= ymdLocal(new Date())) return v; }
  return nextSaturdayYmd();
};
const guideFileName = (a, user) => {
  const tok = String(a.batchName || 'Batch').split(/[\s\-–·|]+/).find(t => /\d/.test(t)) || String(a.batchName || 'Batch').replace(/[^A-Za-z0-9]/g, '');
  const first = user?.role === 'student' ? String(user.name || 'YourName').trim().split(/\s+/)[0] : 'YourName';
  const key = a.brief?.kind === 'challenge' ? 'Challenge' : (a.brief?.key || 'A1');
  return `${tok}_${first}_${a.brief?.module || 'M01'}_${key}`;
};
const niceDate = (ymd) => ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
const niceDay = (ymd) => ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
// Same rule as the server: late up to 2 days = max 80%, later = 0 unless faculty allows it; a redo after marks = max 90%
const guideCapOf = (a, s, excused) => {
  const lp = a?.latePolicy; if (!lp || !s) return { pct: 100, why: '' };
  let pct = 100; const why = []; const hrs = Number(s.lateHours) || 0; const ex = excused !== undefined ? excused : !!s.lateExcused;
  if (s.late) { if (hrs <= lp.graceDays * 24 || ex) { pct = Math.min(pct, lp.maxPercent); why.push(ex && hrs > lp.graceDays * 24 ? 'late, allowed by mentor' : `late ${Math.max(1, Math.ceil(hrs / 24))} day(s)`); } else { pct = 0; why.push(`more than ${lp.graceDays} days late`); } }
  if (s.redo) { pct = Math.min(pct, lp.redoPercent || 90); why.push('redo'); }
  return { pct, why: why.join(' + '), max: Math.round((Number(a.maxScore) || 100) * pct / 10) / 10 };
};
function guideList(m) {
  const items = m.assignments.map(a => ({ code: a.code, kind: a.bonus ? 'bonus' : 'assignment', title: a.title, points: a.points, dueWeek: a.dueWeek, dueDay: a.dueDay, submit: a.submit, a }));
  if (m.challenge) {
    const pts = Math.max(0, ...(String(m.challenge.reward).match(/(\d+)\s*pts/gi) || []).map(x => parseInt(x, 10)));
    items.push({ code: `${m.code}-CH`, kind: 'challenge', title: m.challenge.title, points: pts || 10, dueWeek: m.weeks[m.weeks.length - 1], dueDay: 6, submit: 'Proof: screenshots or links', a: m.challenge });
  }
  return items;
}

function GuideLabel({ children }) { return <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] mb-2">{children}</div>; }

function GuideBrief({ a, user }) {
  const b = a.brief || {};
  if (b.kind === 'challenge') return (
    <div className="space-y-4">
      <div className="text-xs font-bold text-[#6E6F76]">{b.module} · {b.moduleTitle} · {b.week}</div>
      <div className="text-[15px] text-[#3B3D45] leading-relaxed">{b.what}</div>
      {b.example && <div className="rounded-2xl bg-[#FFF8E6] p-4 text-sm flex gap-3"><Lightbulb className="w-4 h-4 text-[#B7791F] flex-shrink-0 mt-0.5" /><div><b>Example:</b> {b.example}</div></div>}
      {b.reward && <div className="rounded-2xl bg-[#17181C] text-white p-4 text-sm flex gap-3"><Trophy className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" /><div><b>Reward:</b> {b.reward}</div></div>}
      <div className="text-sm rounded-2xl bg-[#F7F6F3] p-4">{formFor(b.code) ? <><b>Do it here in the LMS:</b> fill the form below with your numbers, links and screenshots.</> : <><b>How to submit:</b> screenshots or links that prove your result. Name files <span className="font-mono text-[13px] bg-white rounded px-1.5 py-0.5">{guideFileName(a, user)}</span></>}</div>
      {b.gu && <div className="text-sm text-[#5C5D64]">{b.gu}</div>}
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="text-xs font-bold text-[#6E6F76]">{b.module} · {b.moduleTitle} · {b.week}{b.due ? ` · Due: ${b.due}` : ''}</div>
      <div><GuideLabel>WHAT YOU MAKE</GuideLabel><div className="text-[16px] font-bold text-[#17181C] leading-snug">{b.make}</div></div>
      {!!b.steps?.length && <div><GuideLabel>STEPS</GuideLabel><ol className="space-y-2">{b.steps.map((s, i) => <li key={i} className="flex gap-3 text-sm leading-relaxed"><span className="w-6 h-6 rounded-full bg-[#FFE7DB] text-[#B53C14] text-xs font-extrabold flex items-center justify-center flex-shrink-0">{i + 1}</span><span className="pt-0.5">{s}</span></li>)}</ol></div>}
      {b.example && <div className="rounded-2xl bg-[#FFF8E6] p-4 text-sm flex gap-3"><Lightbulb className="w-4 h-4 text-[#B7791F] flex-shrink-0 mt-0.5" /><div><b>Example:</b> {b.example}</div></div>}
      {!!b.checklist?.length && !formFor(b.code) && <div><GuideLabel>CHECK BEFORE YOU SUBMIT</GuideLabel><ul className="grid sm:grid-cols-2 gap-2">{b.checklist.map((c, i) => <li key={i} className="flex gap-2 items-start text-sm rounded-xl bg-[#F7F6F3] px-3 py-2"><Square className="w-4 h-4 text-[#84858C] flex-shrink-0 mt-0.5" />{c}</li>)}</ul></div>}
      <div className="rounded-2xl border border-[#ECEBE7] p-4 space-y-2 text-sm">
        {formFor(b.code) ? <div><b>Do it here in the LMS:</b> fill the form below. Your draft saves by itself, add screenshots and links where asked, then press Submit.</div> : <>
        <div><b>Submit:</b> {b.submit}</div>
        <div><b>File name:</b> <span className="font-mono text-[13px] bg-[#F7F6F3] rounded px-1.5 py-0.5">{guideFileName(a, user)}</span></div></>}
        <div className="text-[13px] text-[#5C5D64]">{GUIDE_RULES}</div>
        <div className="text-[13px] text-[#5C5D64]">{GUIDE_MARKS}</div>
      </div>
      {b.gu && <div className="text-sm text-[#5C5D64]">{b.gu}</div>}
    </div>
  );
}

function CoursePlan({ batches, defaultBatch, onAssigned, onOpen }) {
  const [guide, setGuide] = useState(null);
  const [assigned, setAssigned] = useState([]);
  const [today, setToday] = useState(ymdLocal(new Date()));
  const [batchId, setBatchId] = useState(defaultBatch && defaultBatch !== 'all' ? defaultBatch : '');
  const [openMod, setOpenMod] = useState(null);
  const [showBrief, setShowBrief] = useState(null);
  const [showRules, setShowRules] = useState(false);
  const [dlg, setDlg] = useState(null); // { rows: [{code,title,kind,points,on,dueDate,dueTime}] }
  const [saving, setSaving] = useState(false);
  const [takeBack, setTakeBack] = useState(null); // assignment id waiting for a yes
  const doTakeBack = async (d) => {
    try { const r = await api('/guide/unassign', { method: 'POST', body: JSON.stringify({ assignmentId: d.id }) }); notify(`${d.guideCode} taken back`, r.submissionsKept ? `${r.submissionsKept} submission(s) kept — they return if you assign it again` : 'Students no longer see it. You can assign it again any time.'); setTakeBack(null); await load(); onAssigned && onAssigned(); }
    catch (e) { toast.error(e.message); }
  };
  const load = async () => { try { const r = await api('/guide'); setGuide(r.guide); setAssigned(r.assigned || []); if (r.today) setToday(r.today); } catch (e) { toast.error(e.message); } };
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!batchId && batches.length) setBatchId(batches[0].id); }, [batches]);
  const batch = batches.find(b => b.id === batchId);
  const doneFor = (code) => assigned.find(x => x.guideCode === code && x.batchId === batchId);
  const start = String(batch?.startDate || '').slice(0, 10);
  const hasStart = /^\d{4}-\d{2}-\d{2}$/.test(start);
  const modStart = (m) => hasStart ? addDaysYmd(guideWeekOne(start), (m.weeks[0] - 1) * 7) : '';

  const openAssign = (items) => {
    if (!batch) return toast.error('Choose a batch first');
    const rows = items.filter(it => !doneFor(it.code)).map(it => ({ code: it.code, title: it.title, kind: it.kind, points: it.points, on: true, dueDate: guideDueDate(batch, it.dueWeek, it.dueDay), dueTime: '21:00' }));
    if (!rows.length) return toast.success('Everything here is already assigned to this batch');
    setDlg({ rows });
  };
  const doAssign = async () => {
    const items = dlg.rows.filter(r => r.on).map(r => ({ code: r.code, dueDate: r.dueDate, dueTime: r.dueTime }));
    if (!items.length) return toast.error('Tick at least one');
    if (items.some(i => !i.dueDate)) return toast.error('Every item needs a due date');
    setSaving(true);
    try {
      const r = await api('/guide/assign', { method: 'POST', body: JSON.stringify({ batchId, items }) });
      if (r.created?.length) notify(`${r.created.length} assigned to ${batch?.name || 'batch'}`, 'Students have been notified');
      if (r.skipped?.length) toast.error(r.skipped.map(s => `${s.code}: ${s.reason}`).join(' · '));
      setDlg(null); await load(); onAssigned && onAssigned();
    } catch (e) { toast.error(e.message); }
    setSaving(false);
  };

  if (!guide) return <div className="rounded-[26px] bg-white p-10 text-center text-sm font-bold text-[#6E6F76]"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#EE5A28] animate-pulse mr-2" />Loading course plan…</div>;
  const totalItems = guide.modules.reduce((n, m) => n + guideList(m).length, 0);
  const doneItems = guide.modules.reduce((n, m) => n + guideList(m).filter(it => doneFor(it.code)).length, 0);

  return (
    <div className="space-y-4">
      <div className="rounded-[26px] bg-white p-5 flex flex-wrap items-center gap-4 justify-between">
        <div className="min-w-0">
          <div className="font-extrabold text-lg tracking-tight">Student Activity Guide</div>
          <div className="text-sm text-[#5C5D64]">12 modules · press Assign and students get the full brief, steps, example and checklist.</div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-right"><div className="text-[11px] font-bold text-[#84858C]">Assigned to this batch</div><div className="font-extrabold">{doneItems} / {totalItems}</div></div>
          <Select value={batchId} onValueChange={setBatchId}><SelectTrigger className="w-72 max-w-full rounded-full bg-[#F7F6F3] border-0"><SelectValue placeholder="Choose batch" /></SelectTrigger><SelectContent>{batches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select>
        </div>
        {batch && (
          <div className="w-full rounded-2xl bg-[#F7F6F3] p-4 text-sm text-[#5C5D64]">
            <b className="text-[#17181C]">Students see an assignment only after you press Assign.</b> {hasStart ? <>Suggested due dates come from the batch start ({niceDate(start)}): guide week 1 is the week of {niceDay(guideWeekOne(start))}, each module's week starts on a Monday and work is due that Saturday at 9 PM.</> : 'This batch has no start date, so suggested due dates are the next Saturday at 9 PM.'} You can change every date before assigning.
          </div>
        )}
      </div>

      <button onClick={() => setShowRules(v => !v)} className="w-full rounded-[22px] bg-white px-5 py-3 flex items-center justify-between text-sm font-extrabold"><span className="flex items-center gap-2"><ListChecks className="w-4 h-4 text-[#EE5A28]" />Weekly rhythm & submission rules</span><ChevronDown className={`w-4 h-4 transition ${showRules ? 'rotate-180' : ''}`} /></button>
      {showRules && (
        <div className="rounded-[22px] bg-white p-5 grid md:grid-cols-2 gap-5 text-sm">
          <div><GuideLabel>YOUR WEEK</GuideLabel><div className="space-y-1.5">{guide.rules.week.map(([d, t]) => <div key={d} className="flex gap-3"><span className="w-10 font-extrabold text-[#B53C14]">{d}</span><span className="text-[#3B3D45]">{t}</span></div>)}</div></div>
          <div><GuideLabel>SUBMISSION RULES</GuideLabel><div className="space-y-1.5">{guide.rules.submission.map(([k, t]) => <div key={k}><b>{k}:</b> <span className="text-[#3B3D45]">{t}</span></div>)}</div><div className="mt-3 text-[#5C5D64]">{guide.rules.marks}</div></div>
        </div>
      )}

      <div className="space-y-3">
        {guide.modules.map(m => { const items = guideList(m); const done = items.filter(it => doneFor(it.code)).length; const open = openMod === m.code; return (
          <div key={m.code} className="rounded-[26px] bg-white overflow-hidden">
            <div className="p-5 flex items-start gap-4 flex-wrap">
              <button onClick={() => setOpenMod(open ? null : m.code)} className="flex items-start gap-4 text-left flex-1 min-w-[240px]">
                <span className="w-14 h-14 rounded-2xl bg-[#17181C] text-white flex flex-col items-center justify-center flex-shrink-0"><span className="text-[15px] font-extrabold leading-none">{m.code}</span><span className="text-[9px] font-bold text-[#A9AAB1] mt-1">{m.week.replace('Weeks', 'Wk').replace('Week', 'Wk')}</span></span>
                <span className="min-w-0"><span className="block font-extrabold text-[17px] tracking-tight">{m.title}</span><span className="block text-sm text-[#5C5D64] line-clamp-2 mt-0.5">{m.intro}</span><span className="block text-[11px] font-bold text-[#6E6F76] mt-1.5">{m.activities.length} activities · {m.assignments.length} assignments · 1 weekly challenge</span></span>
              </button>
              <div className="flex items-center gap-2 ml-auto">
                {done < items.length && hasStart && <span className="text-[11px] font-extrabold rounded-full px-2.5 py-1 bg-[#F7F6F3] text-[#5C5D64] flex items-center gap-1"><CalendarDays className="w-3 h-3" />Week of {niceDay(modStart(m))}</span>}
                <span className={`text-[11px] font-extrabold rounded-full px-2.5 py-1 ${done === items.length ? 'bg-[#E6F4EC] text-[#1F7A50]' : done ? 'bg-[#FFF3C4] text-[#7A5A00]' : 'bg-[#F2F1EE] text-[#5C5D64]'}`}>{done}/{items.length} assigned</span>
                {done < items.length && <Button size="sm" onClick={() => openAssign(items)} className="rounded-full bg-[#EE5A28] hover:bg-[#D94A1A] text-white">Assign module</Button>}
                <button onClick={() => setOpenMod(open ? null : m.code)} aria-label={open ? 'Close module' : 'Open module'} className="w-9 h-9 rounded-full bg-[#F7F6F3] flex items-center justify-center"><ChevronDown className={`w-4 h-4 transition ${open ? 'rotate-180' : ''}`} /></button>
              </div>
            </div>
            {open && (
              <div className="border-t border-[#F2F1EE] p-5 space-y-6 bg-[#FCFBF9]">
                <div>
                  <GuideLabel>ASSIGNMENTS & WEEKLY CHALLENGE</GuideLabel>
                  <div className="space-y-2">
                    {items.map(it => { const d = doneFor(it.code); const br = showBrief === it.code; return (
                      <div key={it.code} className="rounded-2xl bg-white border border-[#ECEBE7]">
                        <div className="p-4 flex items-center gap-3 flex-wrap">
                          <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${it.kind === 'challenge' ? 'bg-[#17181C] text-amber-400' : 'bg-[#FFF3C4] text-[#7A5A00]'}`}>{it.kind === 'challenge' ? <Flag className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}</span>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-[15px] leading-snug">{it.kind === 'challenge' ? 'Weekly Challenge: ' : `${it.code}: `}{it.title}</div>
                            <div className="text-[11px] font-bold text-[#6E6F76] mt-0.5">{it.kind === 'bonus' ? '+' : ''}{it.points} pts · Week {it.dueWeek}, Day {it.dueDay} · {formFor(it.code) ? 'Done in the LMS form' : it.submit}</div>
                          </div>
                          <button onClick={() => setShowBrief(br ? null : it.code)} className="text-xs font-extrabold text-[#5C5D64] hover:text-[#17181C] px-2">{br ? 'Hide brief' : 'View brief'}</button>
                          {d ? (takeBack === d.id ? <span className="flex items-center gap-2 flex-wrap"><span className="text-xs font-bold text-[#7A5A00]">Take it back from students?{d.submissionsCount ? ` ${d.submissionsCount} submission(s) are kept.` : ''}</span><Button size="sm" variant="outline" onClick={() => setTakeBack(null)}>Cancel</Button><Button size="sm" onClick={() => doTakeBack(d)} className="bg-[#B42318] hover:bg-[#8F1B12] text-white">Yes, take back</Button></span>
                             : <span className="flex items-center gap-1.5 flex-wrap"><button onClick={() => onOpen(d.id, batchId)} className="text-[11px] font-extrabold rounded-full px-3 py-1.5 bg-[#E6F4EC] text-[#1F7A50] flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />Assigned · due {niceDate(d.dueDate)} · {d.submissionsCount || 0} submitted</button><button onClick={() => setTakeBack(d.id)} className="text-[11px] font-extrabold rounded-full px-3 py-1.5 bg-[#F2F1EE] text-[#5C5D64] hover:text-[#B42318] flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" />Take back</button></span>)
                             : <Button size="sm" onClick={() => openAssign([it])} className="rounded-full bg-[#17181C] hover:bg-black text-white">Assign</Button>}
                        </div>
                        {br && <div className="border-t border-[#F2F1EE] p-4"><GuideBrief a={{ batchName: batch?.name, brief: it.kind === 'challenge' ? { kind: 'challenge', module: m.code, moduleTitle: m.title, week: m.week, what: it.a.what, example: it.a.example, reward: it.a.reward, gu: '' } : { kind: it.kind, module: m.code, moduleTitle: m.title, week: m.week, key: it.a.key, make: it.a.make, steps: it.a.steps, example: it.a.example, checklist: it.a.checklist, submit: it.a.submit, due: it.a.due, gu: it.a.gu } }} user={null} /></div>}
                      </div>
                    ); })}
                  </div>
                </div>
                <div>
                  <GuideLabel>ACTIVITIES IN CLASS (FOR FACULTY)</GuideLabel>
                  <div className="grid lg:grid-cols-2 gap-3">
                    {m.activities.map(x => (
                      <div key={x.no} className="rounded-2xl bg-white border border-[#ECEBE7] p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2"><div className="font-bold text-[15px] leading-snug">Activity {x.no}: {x.title}</div></div>
                        <div className="flex gap-2 flex-wrap text-[11px] font-bold"><span className="rounded-full bg-[#F2F1EE] px-2.5 py-1 flex items-center gap-1"><Users className="w-3 h-3" />{x.team}</span>{x.minutes && <span className="rounded-full bg-[#F2F1EE] px-2.5 py-1 flex items-center gap-1"><Timer className="w-3 h-3" />{x.minutes} min</span>}</div>
                        <div className="text-sm text-[#3B3D45]">{x.what}</div>
                        <ol className="list-decimal pl-5 space-y-1 text-sm text-[#3B3D45]">{x.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                        {x.example && <div className="text-[13px] rounded-xl bg-[#FFF8E6] p-3"><b>Example:</b> {x.example}</div>}
                        {x.doneWhen && <div className="text-[13px] font-semibold text-[#1F7A50]">✓ Done when: {x.doneWhen}</div>}
                        {x.gu && <div className="text-[13px] text-[#6E6F76]">{x.gu}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        ); })}
      </div>

      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Assign to {batch?.name || 'batch'}</DialogTitle><DialogDescription>Students get the full brief and a notification. You can edit or delete it later from Assignments.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {dlg?.rows.map((r, i) => (
              <div key={r.code} className={`rounded-2xl border p-3 flex items-center gap-3 flex-wrap ${r.on ? 'border-[#EE5A28]/40 bg-[#FFF8F4]' : 'border-[#ECEBE7] opacity-60'}`}>
                <button onClick={() => setDlg(d => ({ rows: d.rows.map((x, j) => j === i ? { ...x, on: !x.on } : x) }))} aria-label={r.on ? 'Leave out' : 'Include'} className="flex-shrink-0">{r.on ? <CheckSquare className="w-5 h-5 text-[#EE5A28]" /> : <Square className="w-5 h-5 text-[#84858C]" />}</button>
                <div className="min-w-0 flex-1"><div className="font-bold text-sm leading-snug">{r.kind === 'challenge' ? 'Weekly Challenge: ' : `${r.code}: `}{r.title}</div><div className="text-[11px] font-bold text-[#6E6F76]">{r.kind === 'bonus' ? '+' : ''}{r.points} pts</div></div>
                <Input type="date" value={r.dueDate} onChange={e => setDlg(d => ({ rows: d.rows.map((x, j) => j === i ? { ...x, dueDate: e.target.value } : x) }))} className="w-40 h-9" aria-label="Due date" />
                <Input type="time" value={r.dueTime} onChange={e => setDlg(d => ({ rows: d.rows.map((x, j) => j === i ? { ...x, dueTime: e.target.value } : x) }))} className="w-28 h-9" aria-label="Due time" />
              </div>
            ))}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={saving} onClick={doAssign} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white">{saving ? 'Assigning…' : `Assign ${dlg?.rows.filter(r => r.on).length || 0}`}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Assignments({ currentUser }) {
  const [assignments, setAssignments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [batchFilter, setBatchFilter] = useState('all');
  const [view, setView] = useState('all'); // all | pending | submitted | graded (students) / all | open | closed (staff)
  const emptyForm = { title: '', description: '', instructions: '', batchId: '', dueDate: '', dueTime: '23:59', maxScore: 100, submissionType: 'both', allowLate: true, attachments: [], links: [] };
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [openA, setOpenA] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitForm, setSubmitForm] = useState({ files: [], links: [], notes: '' });
  const [grades, setGrades] = useState({});
  const [mode, setMode] = useState('list'); // list | plan (Student Activity Guide)
  const [viewSub, setViewSub] = useState(null);
  const [confirmBack, setConfirmBack] = useState(false);
  const [ticks, setTicks] = useState({});
  const isAdmin = can(currentUser, 'assignments.manage');
  const isStudent = currentUser?.role === 'student';

  const load = async () => {
    try {
      const url = isStudent ? '/assignments/my' : `/assignments${batchFilter !== 'all' ? '?batchId=' + batchFilter : ''}`;
      const [a, b] = await Promise.all([api(url), isStudent ? Promise.resolve({ batches: [] }) : api('/batches').catch(() => ({ batches: [] }))]);
      setAssignments(a.assignments || []); setBatches(b.batches || []);
      return a.assignments || [];
    } catch (e) { toast.error(e.message); return []; }
  };
  useEffect(() => { load(); }, [batchFilter]);

  const deadlineOf = (a) => a?.dueDate ? new Date(`${a.dueDate}T${a.dueTime || '23:59'}:00+05:30`) : null;
  const isOverdue = (a) => { const d = deadlineOf(a); return !!d && Date.now() > d.getTime(); };
  const dueLabel = (a) => {
    const d = deadlineOf(a); if (!d) return 'No due date';
    const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
    const when = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + (a.dueTime ? `, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : '');
    if (days < 0) return `Closed ${when}`;
    if (days === 0) return `Due today · ${when}`;
    if (days === 1) return `Due tomorrow · ${when}`;
    return `Due in ${days} days · ${when}`;
  };
  const statusOf = (a) => {
    const s = a.mySubmission;
    if (s && s.grade !== null && s.grade !== undefined) return { k: 'graded', label: `Graded ${s.grade}/${a.maxScore}`, cls: 'bg-[#E6F4EC] text-[#1F7A50]' };
    if (s) return { k: 'submitted', label: s.late ? 'Submitted late' : 'Submitted', cls: s.late ? 'bg-[#FFF3C4] text-[#7A5A00]' : 'bg-[#E3ECFF] text-[#2A4BB8]' };
    if (isOverdue(a)) return { k: 'pending', label: a.allowLate === false ? 'Missed' : 'Overdue', cls: 'bg-[#FDE8E8] text-[#B42318]' };
    return { k: 'pending', label: 'To do', cls: 'bg-[#FFF0E9] text-[#B4401A]' };
  };

  const openCreate = () => { setEditingId(null); setForm({ ...emptyForm, batchId: batchFilter !== 'all' ? batchFilter : '' }); setFormOpen(true); };
  const openEditA = (a) => { setEditingId(a.id); setForm({ title: a.title || '', description: a.description || '', instructions: a.instructions || '', batchId: a.batchId || '', dueDate: a.dueDate || '', dueTime: a.dueTime || '23:59', maxScore: a.maxScore || 100, submissionType: a.submissionType || 'both', allowLate: a.allowLate !== false, attachments: a.attachments || [], links: a.links || [] }); setFormOpen(true); };
  const saveAssign = async () => {
    if (!form.title.trim() || !form.batchId) return toast.error('Title and batch required');
    setSaving(true);
    try {
      if (editingId) { await api(`/assignments/${editingId}`, { method: 'PATCH', body: JSON.stringify(form) }); notify('Assignment updated', form.title); }
      else { await api('/assignments', { method: 'POST', body: JSON.stringify(form) }); notify('Assignment created', form.title); }
      setFormOpen(false);
      const list = await load();
      if (openA && editingId) setOpenA(list.find(x => x.id === editingId) || null);
    } catch (e) { toast.error(e.message); }
    setSaving(false);
  };
  const del = async (id) => { if (!confirm('Delete this assignment and all its submissions?')) return; try { await api(`/assignments/${id}`, { method: 'DELETE' }); notify('Deleted'); setOpenA(null); load(); } catch (e) { toast.error(e.message); } };
  const openDetail = async (a) => {
    setConfirmBack(false);
    setOpenA(a); setSubmissions([]); setGrades({});
    if (isAdmin) { try { const r = await api(`/assignments/${a.id}/submissions`); setSubmissions(r.submissions || []); } catch (e) { toast.error(e.message); } }
  };
  const openById = async (id, bId) => {
    let a = assignments.find(x => x.id === id);
    if (!a) { try { const r = await api(`/assignments?batchId=${bId}`); a = (r.assignments || []).find(x => x.id === id); } catch (e) { toast.error(e.message); } }
    if (a) openDetail(a);
  };
  const startSubmit = () => { setTicks({}); const s = openA?.mySubmission; setSubmitForm({ files: s?.files || [], links: s?.links?.length ? s.links : (s?.fileUrl ? [{ url: s.fileUrl, label: '' }] : []), notes: s?.notes || '' }); setSubmitOpen(true); };
  const submitWork = async () => {
    const t = openA.submissionType || 'both';
    if (t === 'file' && !submitForm.files.length) return toast.error('Please attach at least one file');
    if (t === 'link' && !submitForm.links.length) return toast.error('Please add your work link');
    if (!submitForm.files.length && !submitForm.links.length && !submitForm.notes.trim()) return toast.error('Attach a file, add a link or write your answer');
    const cl = openA.brief?.checklist || [];
    if (cl.length && cl.some((_, i) => !ticks[i])) return toast.error('Tick every point in "Check before you submit" first');
    setSaving(true);
    try {
      await api(`/assignments/${openA.id}/submit`, { method: 'POST', body: JSON.stringify(submitForm) });
      notify('Submitted! 🎉', 'Your work has been sent to your faculty');
      setSubmitOpen(false);
      const list = await load(); setOpenA(list.find(x => x.id === openA.id) || null);
    } catch (e) { toast.error(e.message); }
    setSaving(false);
  };
  const saveGrade = async (s) => {
    const g = grades[s.id] || {};
    const gradeVal = g.grade !== undefined ? g.grade : (s.grade ?? '');
    const feedback = g.feedback !== undefined ? g.feedback : (s.feedback || '');
    if (gradeVal !== '' && (Number(gradeVal) < 0 || Number(gradeVal) > Number(openA.maxScore || 100))) return toast.error(`Grade must be between 0 and ${openA.maxScore}`);
    const cap = guideCapOf(openA, s, g.lateExcused);
    if (gradeVal !== '' && openA.latePolicy && Number(gradeVal) > cap.max) toast(`Saved as ${cap.max}/${openA.maxScore}: max ${cap.pct}% because ${cap.why}`);
    try { await api('/assignments/grade', { method: 'POST', body: JSON.stringify({ submissionId: s.id, grade: gradeVal, feedback, ...(g.lateExcused !== undefined ? { lateExcused: g.lateExcused } : {}) }) }); notify('Grade saved', s.studentName); openDetail(openA); load(); } catch (e) { toast.error(e.message); }
  };

  const visible = assignments.filter(a => {
    if (view === 'all') return true;
    if (isStudent) return statusOf(a).k === view;
    return view === 'open' ? !isOverdue(a) : isOverdue(a);
  });
  const counts = isStudent ? ['pending', 'submitted', 'graded'].reduce((o, k) => ({ ...o, [k]: assignments.filter(a => statusOf(a).k === k).length }), {}) : { open: assignments.filter(a => !isOverdue(a)).length, closed: assignments.filter(isOverdue).length };
  const tabs = isStudent ? [['all', 'All'], ['pending', 'To do'], ['submitted', 'Submitted'], ['graded', 'Graded']] : [['all', 'All'], ['open', 'Open'], ['closed', 'Closed']];
  const subTypeLabel = { file: 'File upload', link: 'Link', both: 'File / link / text' };

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">{isStudent ? 'My Assignments' : 'Assignments'}</h1><p className="text-slate-500">{isStudent ? `${counts.pending || 0} to do · ${counts.submitted || 0} submitted · ${counts.graded || 0} graded` : `${assignments.length} assignments · ${assignments.reduce((a, x) => a + (x.submissionsCount || 0), 0)} submissions`}</p></div>
        <div className="flex gap-2 flex-wrap">
          {!isStudent && <Select value={batchFilter} onValueChange={setBatchFilter}><SelectTrigger className="w-48 rounded-full bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Batches</SelectItem>{batches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select>}
          {isAdmin && mode === 'list' && <Button onClick={openCreate} className="rounded-full bg-[#EE5A28] hover:bg-[#D94A1A] text-white"><Plus className="w-4 h-4 mr-1" /> New Assignment</Button>}
        </div>
      </div>

      {isAdmin && (
        <div className="inline-flex bg-[#17181C] p-1 rounded-full">
          {[['list', 'Assignments'], ['plan', 'Course plan (Activity Guide)']].map(([k, l]) => <button key={k} onClick={() => setMode(k)} className={`px-4 py-2 rounded-full text-xs font-extrabold transition ${mode === k ? 'bg-white text-[#17181C]' : 'text-[#C9CAD0] hover:text-white'}`}>{l}</button>)}
        </div>
      )}

      {isAdmin && mode === 'plan' ? <CoursePlan batches={batches} defaultBatch={batchFilter} onAssigned={load} onOpen={openById} /> : (<>
      <div className="inline-flex bg-white p-1 rounded-full flex-wrap">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`px-4 py-2 rounded-full text-xs font-extrabold transition ${view === k ? 'bg-[#17181C] text-white' : 'text-[#5C5D64] hover:text-[#17181C]'}`}>{l}{k !== 'all' && counts[k] !== undefined ? <span className="ml-1.5 opacity-70">{counts[k]}</span> : null}</button>)}
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visible.map(a => { const st = isStudent ? statusOf(a) : null; const over = isOverdue(a); return (
          <button key={a.id} onClick={() => openDetail(a)} className="text-left rounded-[26px] bg-white p-5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-16px_rgba(23,24,28,0.35)] transition flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <span className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${a.brief?.kind === 'challenge' ? 'bg-[#17181C] text-amber-400' : 'bg-[#FFF3C4] text-[#7A5A00]'}`}>{a.brief?.kind === 'challenge' ? <Flag className="w-5 h-5" /> : <ClipboardList className="w-5 h-5" />}</span>
              {st ? <span className={`text-[11px] font-extrabold rounded-full px-2.5 py-1 ${st.cls}`}>{st.label}</span> : <span className={`text-[11px] font-extrabold rounded-full px-2.5 py-1 ${over ? 'bg-[#F2F1EE] text-[#6E6F76]' : 'bg-[#E6F4EC] text-[#1F7A50]'}`}>{over ? 'Closed' : 'Open'}</span>}
            </div>
            <div className="min-w-0"><div className="font-extrabold text-[17px] tracking-tight line-clamp-2">{a.title}</div><div className="text-xs text-[#6E6F76] mt-1 font-semibold">{a.batchName || '—'}{a.createdByName ? ` · by ${a.createdByName}` : ''}</div></div>
            {a.description && <div className="text-sm text-[#5C5D64] line-clamp-2">{a.description}</div>}
            <div className="mt-auto pt-3 border-t border-[#F2F1EE] flex items-center gap-x-3 gap-y-1.5 flex-wrap text-[11px] font-bold text-[#5C5D64]">
              <span className={`flex items-center gap-1 ${over && !(a.mySubmission) ? 'text-[#B42318]' : ''}`}><CalendarClock className="w-3.5 h-3.5" />{dueLabel(a)}</span>
              <span className="flex items-center gap-1"><Trophy className="w-3.5 h-3.5 text-amber-500" />{a.maxScore} pts</span>
              {(a.attachments?.length || 0) + (a.links?.length || 0) > 0 && <span className="flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" />{(a.attachments?.length || 0) + (a.links?.length || 0)}</span>}
              {!isStudent && <span className="flex items-center gap-1 ml-auto text-[#1F7A50]"><Upload className="w-3.5 h-3.5" />{a.submissionsCount || 0} submitted</span>}
            </div>
          </button>
        ); })}
        {!visible.length && <div className="md:col-span-2 xl:col-span-3 rounded-[26px] bg-white text-center py-14 text-slate-400"><ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-30" /><div className="font-bold">{assignments.length ? 'Nothing here' : 'No assignments yet'}</div>{isAdmin && !assignments.length && <button onClick={() => setMode('plan')} className="mt-3 text-sm font-extrabold text-[#EE5A28]">Assign from the Activity Guide →</button>}</div>}
      </div>
      </>)}

      {/* CREATE / EDIT */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingId ? 'Edit Assignment' : 'New Assignment'}</DialogTitle><DialogDescription>Add the brief, reference files and links. Students can submit files, links or text.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <Field label="Title *" full><Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Create a Meta Ads campaign for a local café" /></Field>
            <Field label="Short description" full><Textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="What is this assignment about?" /></Field>
            <Field label="Detailed instructions" full><Textarea rows={5} value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })} placeholder={'Step-by-step task, deliverables, evaluation criteria…\n1. …\n2. …'} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Batch *"><Select value={form.batchId} onValueChange={v => setForm({ ...form, batchId: v })}><SelectTrigger><SelectValue placeholder="Select batch" /></SelectTrigger><SelectContent>{batches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Max score"><Input type="number" min="1" value={form.maxScore} onChange={e => setForm({ ...form, maxScore: Number(e.target.value) })} /></Field>
              <Field label="Due date"><Input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} /></Field>
              <Field label="Due time"><Input type="time" value={form.dueTime} onChange={e => setForm({ ...form, dueTime: e.target.value })} /></Field>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Students submit as">
                <Select value={form.submissionType} onValueChange={v => setForm({ ...form, submissionType: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="both">Files, links or text</SelectItem><SelectItem value="file">File upload required</SelectItem><SelectItem value="link">Link required (Drive, Canva, Figma…)</SelectItem></SelectContent></Select>
              </Field>
              <div className="flex items-center justify-between rounded-xl bg-[#F7F6F3] px-3 py-2 mt-auto"><span className="text-sm font-bold">Allow late submission</span><Switch checked={form.allowLate} onCheckedChange={v => setForm({ ...form, allowLate: v })} className="data-[state=checked]:bg-[#1F8A5B]" /></div>
            </div>
            <Field label="Reference files (brief, sample, template…)" full><FilePicker value={form.attachments} onChange={v => setForm(f => ({ ...f, attachments: v }))} purpose="assignment" /></Field>
            <Field label="Reference links (YouTube, Drive, articles…)" full><LinkEditor value={form.links} onChange={v => setForm(f => ({ ...f, links: v }))} placeholder="https://…" /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button><Button disabled={saving} onClick={saveAssign} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white">{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create assignment'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DETAIL */}
      <Dialog open={!!openA} onOpenChange={(o) => !o && setOpenA(null)}>
        <DialogContent className={`${openA && formFor(openA.guideCode) ? 'max-w-5xl' : 'max-w-3xl'} max-h-[92vh] overflow-y-auto p-0`}>
          {openA && (<>
            <div className="bg-[#17181C] text-white p-6 relative overflow-hidden">
              <span className="pointer-events-none absolute w-64 h-64 rounded-full bg-[#EE5A28] opacity-25 blur-[50px] -right-16 -top-20" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0"><div className="text-[11px] font-extrabold tracking-[0.18em] text-[#A9AAB1]">{(openA.batchName || 'ASSIGNMENT').toUpperCase()}</div><DialogTitle className="text-2xl font-extrabold tracking-tight mt-1 text-white">{openA.title}</DialogTitle></div>
                {isAdmin && <div className="flex gap-1.5 flex-shrink-0 mr-6">{openA.guideCode && <Button size="sm" variant="secondary" onClick={() => setConfirmBack(true)}><RotateCcw className="w-3.5 h-3.5 mr-1" />Take back</Button>}<Button size="sm" variant="secondary" onClick={() => openEditA(openA)}><Pencil className="w-3.5 h-3.5 mr-1" />Edit</Button><Button size="sm" variant="secondary" className="text-red-600" onClick={() => del(openA.id)}><Trash2 className="w-3.5 h-3.5" /></Button></div>}
              </div>
              <div className="relative mt-4 flex flex-wrap gap-2 text-xs font-bold">
                <span className="rounded-full bg-white/10 px-3 py-1.5 flex items-center gap-1.5"><CalendarClock className="w-3.5 h-3.5" />{dueLabel(openA)}</span>
                <span className="rounded-full bg-white/10 px-3 py-1.5">{openA.maxScore} points</span>
                <span className="rounded-full bg-white/10 px-3 py-1.5">Submit: {subTypeLabel[openA.submissionType || 'both']}</span>
                {openA.allowLate === false && <span className="rounded-full bg-[#D64545] px-3 py-1.5">No late submissions</span>}
                {openA.brief?.kind === 'bonus' && <span className="rounded-full bg-[#EE5A28] px-3 py-1.5">Bonus</span>}
                {openA.brief?.kind === 'challenge' && <span className="rounded-full bg-amber-400 text-[#17181C] px-3 py-1.5">Weekly challenge</span>}
              </div>
              {isAdmin && confirmBack && (
                <div className="relative mt-4 rounded-2xl bg-white/10 p-3 flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-bold">Take this back from students? They stop seeing it; {submissions.length ? `${submissions.length} submission(s) are kept and` : 'it'} come{submissions.length ? '' : 's'} back if you assign it again from the Course plan.</span>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmBack(false)}>Cancel</Button>
                  <Button size="sm" onClick={async () => { try { await api('/guide/unassign', { method: 'POST', body: JSON.stringify({ assignmentId: openA.id }) }); notify(`${openA.guideCode} taken back`, 'Assign it again any time from the Course plan'); setConfirmBack(false); setOpenA(null); load(); } catch (e) { toast.error(e.message); } }} className="bg-[#D64545] hover:bg-[#B42318] text-white">Yes, take back</Button>
                </div>
              )}
            </div>
            <div className="p-6 space-y-5">
              {openA.brief ? <GuideBrief a={openA} user={currentUser} /> : (<>
              {openA.description && <div className="text-[15px] text-[#3B3D45] whitespace-pre-wrap">{openA.description}</div>}
              {openA.instructions && <div><div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] mb-2">INSTRUCTIONS</div><div className="rounded-2xl bg-[#F7F6F3] p-4 text-sm whitespace-pre-wrap leading-relaxed">{openA.instructions}</div></div>}
              </>)}
              {((openA.attachments?.length || 0) > 0 || (openA.links?.length || 0) > 0) && (
                <div><div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] mb-2">RESOURCES</div><div className="space-y-2"><AttachmentList files={openA.attachments} /><LinkList links={openA.links} /></div></div>
              )}

              {isStudent && formFor(openA.guideCode) && (<>
                {openA.mySubmission && openA.mySubmission.grade !== null && openA.mySubmission.grade !== undefined && (
                  <div className="rounded-2xl border-2 border-[#D7EEDF] bg-[#F3FAF6] p-4 space-y-2">
                    <div className="font-extrabold flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-[#1F8A5B]" /> Marks: {openA.mySubmission.grade}/{openA.maxScore}</div>
                    {openA.mySubmission.capReason && <div className="text-xs font-bold text-[#7A5A00]">Max {openA.mySubmission.capPercent}% of points because: {openA.mySubmission.capReason}</div>}
                    {openA.mySubmission.feedback && <div className="text-sm rounded-xl bg-white p-3 border-l-4 border-[#EE5A28] whitespace-pre-wrap"><b>Faculty feedback:</b> {openA.mySubmission.feedback}</div>}
                  </div>
                )}
                <AssignmentWorkspace key={openA.id + (openA.mySubmission?.submittedAt || '')} a={openA} user={currentUser} isOverdue={isOverdue(openA)} onSubmitted={async () => { const list = await load(); setOpenA(list.find(x => x.id === openA.id) || null); }} />
              </>)}
              {isStudent && !formFor(openA.guideCode) && (
                openA.mySubmission ? (
                  <div className="rounded-2xl border-2 border-[#D7EEDF] bg-[#F3FAF6] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap"><div className="font-extrabold flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-[#1F8A5B]" /> Your submission</div><div className="flex items-center gap-2">{openA.mySubmission.late && <Badge className="bg-[#FFF3C4] text-[#7A5A00] border-0">Late</Badge>}{openA.mySubmission.grade !== null && openA.mySubmission.grade !== undefined && <Badge className="bg-[#1F8A5B] text-white border-0">Graded: {openA.mySubmission.grade}/{openA.maxScore}</Badge>}</div></div>
                    <div className="text-xs text-[#6E6F76]">Submitted {new Date(openA.mySubmission.submittedAt).toLocaleString('en-IN')}{openA.mySubmission.attempts > 1 ? ` · attempt ${openA.mySubmission.attempts}` : ''}</div>
                    <AttachmentList files={openA.mySubmission.files} />
                    <LinkList links={openA.mySubmission.links?.length ? openA.mySubmission.links : (openA.mySubmission.fileUrl ? [{ url: openA.mySubmission.fileUrl, label: '' }] : [])} />
                    {openA.mySubmission.notes && <div className="text-sm whitespace-pre-wrap rounded-xl bg-white p-3">{openA.mySubmission.notes}</div>}
                    {openA.mySubmission.capReason && openA.mySubmission.grade !== null && openA.mySubmission.grade !== undefined && <div className="text-xs font-bold text-[#7A5A00]">Max {openA.mySubmission.capPercent}% of points because: {openA.mySubmission.capReason}</div>}
                    {openA.mySubmission.feedback && <div className="text-sm rounded-xl bg-white p-3 border-l-4 border-[#EE5A28] whitespace-pre-wrap"><b>Faculty feedback:</b> {openA.mySubmission.feedback}</div>}
                    {!(isOverdue(openA) && openA.allowLate === false) && <Button size="sm" variant="outline" onClick={startSubmit}><RotateCcw className="w-3.5 h-3.5 mr-1" /> Edit / resubmit</Button>}
                  </div>
                ) : (isOverdue(openA) && openA.allowLate === false) ? (
                  <div className="rounded-2xl bg-[#FDE8E8] text-[#B42318] p-4 text-sm font-bold">The deadline has passed and late submissions are closed.</div>
                ) : (
                  <Button onClick={startSubmit} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white w-full h-12 text-base"><Upload className="w-5 h-5 mr-1" /> Submit your work</Button>
                )
              )}

              {isAdmin && (
                <div>
                  <div className="flex items-center justify-between mb-3"><div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C]">SUBMISSIONS ({submissions.length})</div><div className="text-xs font-bold text-[#6E6F76]">{submissions.filter(s => s.grade !== null && s.grade !== undefined).length} graded · {submissions.filter(s => s.late).length} late</div></div>
                  <div className="space-y-3">
                    {submissions.map(s => { const g = grades[s.id] || {}; return (
                      <div key={s.id} className="rounded-2xl border border-[#ECEBE7] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-full bg-[#FFE7DB] text-[#B53C14] flex items-center justify-center text-[11px] font-extrabold">{initials(s.studentName)}</span><div><div className="font-bold text-sm">{s.studentName}</div><div className="text-[11px] text-[#6E6F76]">{new Date(s.submittedAt).toLocaleString('en-IN')}{s.attempts > 1 ? ` · attempt ${s.attempts}` : ''}</div></div></div>
                          <div className="flex gap-1.5">{s.late && <Badge className="bg-[#FFF3C4] text-[#7A5A00] border-0">Late</Badge>}{s.grade !== null && s.grade !== undefined ? <Badge className="bg-[#1F8A5B] text-white border-0">{s.grade}/{openA.maxScore}</Badge> : <Badge className="bg-[#F2F1EE] text-[#5C5D64] border-0">Not graded</Badge>}</div>
                        </div>
                        {s.answers ? (
                          <div className="space-y-3">
                            <FormChecks checks={s.checks} />
                            <div className="flex gap-2 flex-wrap">
                              <Button size="sm" variant="outline" onClick={() => setViewSub(v => v === s.id ? null : s.id)}><Eye className="w-3.5 h-3.5 mr-1" />{viewSub === s.id ? 'Hide answers' : 'View answers'}</Button>
                              <Button size="sm" variant="outline" onClick={() => printGuideWork({ asg: openA, answers: s.answers, studentName: s.studentName, sub: s })}><Download className="w-3.5 h-3.5 mr-1" />PDF</Button>
                            </div>
                            {viewSub === s.id && <div className="rounded-2xl bg-[#F7F6F3] p-3"><GuideFormView code={openA.guideCode} value={s.answers} readOnly /></div>}
                          </div>
                        ) : (<>
                        <AttachmentList files={s.files} compact />
                        <LinkList links={s.links?.length ? s.links : (s.fileUrl ? [{ url: s.fileUrl, label: '' }] : [])} />
                        </>)}
                        {s.notes && <div className="text-sm whitespace-pre-wrap rounded-xl bg-[#F7F6F3] p-3">{s.notes}</div>}
                        <AiBox s={s} asg={openA}
                          onApprove={async () => { try { await api('/assignments/ai-approve', { method: 'POST', body: JSON.stringify({ submissionId: s.id }) }); notify('Sent to the student', s.studentName); openDetail(openA); load(); } catch (e) { toast.error(e.message); } }}
                          onUse={() => setGrades(x => ({ ...x, [s.id]: { ...x[s.id], grade: String(s.ai?.suggested?.grade ?? ''), feedback: aiFeedbackText(s.ai?.result || {}) } }))}
                          onRecheck={async () => { try { await api('/assignments/ai-recheck', { method: 'POST', body: JSON.stringify({ submissionId: s.id }) }); notify('AI check started again', s.studentName); setTimeout(() => openDetail(openA), 1500); } catch (e) { toast.error(e.message); } }} />
                        {openA.latePolicy && (() => { const cap = guideCapOf(openA, s, g.lateExcused); const veryLate = s.late && (Number(s.lateHours) || 0) > openA.latePolicy.graceDays * 24; return (
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            {cap.pct < 100 ? <span className="rounded-full bg-[#FFF3C4] text-[#7A5A00] font-extrabold px-2.5 py-1">Max {cap.max}/{openA.maxScore} ({cap.pct}%): {cap.why}</span> : <span className="rounded-full bg-[#E6F4EC] text-[#1F7A50] font-extrabold px-2.5 py-1">Full marks possible</span>}
                            {veryLate && <label className="flex items-center gap-2 font-bold text-[#5C5D64]"><Switch checked={g.lateExcused !== undefined ? g.lateExcused : !!s.lateExcused} onCheckedChange={v => setGrades(x => ({ ...x, [s.id]: { ...x[s.id], lateExcused: v } }))} className="data-[state=checked]:bg-[#1F8A5B]" />Mentor allows (count as up to 2 days late)</label>}
                            {s.rawGrade !== undefined && s.grade !== null && s.rawGrade > s.grade && <span className="text-[#6E6F76]">Entered {s.rawGrade} → {s.grade} after the rule</span>}
                          </div>); })()}
                        <div className="flex items-center gap-2 flex-wrap">
                          <Input type="number" min="0" max={openA.maxScore} placeholder={`Grade / ${openA.latePolicy ? guideCapOf(openA, s, g.lateExcused).max : openA.maxScore}`} value={g.grade !== undefined ? g.grade : (s.grade ?? '')} onChange={e => setGrades(x => ({ ...x, [s.id]: { ...x[s.id], grade: e.target.value } }))} className="w-28 h-9" />
                          <Textarea rows={2} placeholder="Feedback for the student" value={g.feedback !== undefined ? g.feedback : (s.feedback || '')} onChange={e => setGrades(x => ({ ...x, [s.id]: { ...x[s.id], feedback: e.target.value } }))} className="flex-1 min-w-[180px] min-h-[36px] text-sm" />
                          <Button size="sm" onClick={() => saveGrade(s)} className="bg-[#17181C] text-white h-9">Save</Button>
                        </div>
                      </div>
                    ); })}
                    {!submissions.length && <div className="text-sm text-slate-400 text-center py-6 rounded-2xl bg-[#F7F6F3]">No submissions yet</div>}
                  </div>
                </div>
              )}
            </div>
          </>)}
        </DialogContent>
      </Dialog>

      {/* STUDENT SUBMIT */}
      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Submit: {openA?.title}</DialogTitle><DialogDescription>Upload JPG, PNG, PDF, Word, Excel, PPT, ZIP or video files (25 MB each), add links, or write your answer.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            {(openA?.submissionType || 'both') !== 'link' && <Field label={`Files${openA?.submissionType === 'file' ? ' *' : ''}`} full><FilePicker value={submitForm.files} onChange={v => setSubmitForm(f => ({ ...f, files: v }))} purpose="submission" /></Field>}
            {(openA?.submissionType || 'both') !== 'file' && <Field label={`Links${openA?.submissionType === 'link' ? ' *' : ''} (Google Drive, Canva, Figma, website…)`} full><LinkEditor value={submitForm.links} onChange={v => setSubmitForm(f => ({ ...f, links: v }))} /></Field>}
            {!!openA?.brief?.checklist?.length && (
              <div className="col-span-2 rounded-2xl bg-[#F7F6F3] p-3">
                <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#84858C] mb-2">CHECK BEFORE YOU SUBMIT</div>
                <div className="space-y-1.5">{openA.brief.checklist.map((c, i) => <button key={i} type="button" onClick={() => setTicks(t => ({ ...t, [i]: !t[i] }))} className="w-full flex items-start gap-2 text-left text-sm rounded-xl bg-white px-3 py-2">{ticks[i] ? <CheckSquare className="w-4 h-4 text-[#1F8A5B] flex-shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-[#84858C] flex-shrink-0 mt-0.5" />}<span>{c}</span></button>)}</div>
                <div className="text-xs text-[#6E6F76] mt-2">File name: <span className="font-mono">{guideFileName(openA, currentUser)}</span></div>
              </div>
            )}
            <Field label="Answer / notes for your faculty" full><Textarea rows={4} value={submitForm.notes} onChange={e => setSubmitForm(f => ({ ...f, notes: e.target.value }))} placeholder="Write your answer or explain your work…" /></Field>
            {openA && isOverdue(openA) && <div className="text-xs font-bold rounded-xl bg-[#FFF3C4] text-[#7A5A00] p-3">The due date has passed — this will be marked as a late submission.</div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setSubmitOpen(false)}>Cancel</Button><Button disabled={saving} onClick={submitWork} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white">{saving ? 'Submitting…' : 'Submit'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- FLEXIBLE INSTALLMENT EDITOR ----------------
// Local (India) calendar date as YYYY-MM-DD — avoids toISOString() shifting to yesterday before 5:30 AM IST
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function FlexibleInstallmentEditor({ value, onChange, allowFullTotal = false, onCollect }) {
  const insts = value.customInstallments || [];
  const total = insts.reduce((a, i) => a + (Number(i.amount) || 0), 0);
  const use = value.useCustom;

  const build = (n) => {
    const t = Number(value.totalAmount) || 0;
    const per = Math.floor(t / n);
    const last = t - per * (n - 1);
    const startDate = new Date();
    const list = [];
    for (let i = 0; i < n; i++) {
      const d = new Date(startDate); d.setMonth(d.getMonth() + i);
      list.push({ amount: i === n - 1 ? last : per, dueDate: ymdLocal(d), label: n === 1 ? 'Full Payment' : `Installment ${i+1}` });
    }
    onChange({ ...value, useCustom: true, customInstallments: list, installmentCount: n });
  };
  const update = (i, key, v) => { const list = [...insts]; list[i] = { ...list[i], [key]: v }; onChange({ ...value, customInstallments: list, useCustom: true }); };
  const remove = (i) => { const list = insts.filter((_, x) => x !== i); onChange({ ...value, customInstallments: list, useCustom: true }); };
  const add = () => {
    const last = insts[insts.length - 1];
    const nextDate = last?.dueDate ? new Date(last.dueDate) : new Date();
    nextDate.setMonth(nextDate.getMonth() + 1);
    onChange({ ...value, useCustom: true, customInstallments: [...insts, { amount: 0, dueDate: ymdLocal(nextDate), label: `Installment ${insts.length + 1}` }] });
  };

  return (
    <div className="space-y-3 mt-3">
      {allowFullTotal && (
        <Field label="Total Course Fee (₹)" full>
          <Input type="number" value={value.totalAmount} onChange={e => onChange({ ...value, totalAmount: Number(e.target.value) })} />
        </Field>
      )}

      <div className="p-3 rounded-xl border-2 border-dashed border-orange-200 bg-orange-50/50">
        <div className="text-xs font-bold text-orange-700 uppercase tracking-widest mb-2">Quick Preset · Auto-generate</div>
        <div className="flex flex-wrap gap-2">
          {[1,2,3,4,6,9,12].map(n => <button key={n} type="button" onClick={() => build(n)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border-2 ${value.installmentCount === n && use ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 bg-white hover:border-orange-400'}`}>{n === 1 ? 'Full' : `${n} EMI`}</button>)}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-bold text-slate-700 uppercase tracking-widest">Installment Schedule ({insts.length})</div>
          <div className="flex items-center gap-2">
            <div className={`text-xs font-bold ${use ? 'text-orange-600' : 'text-slate-400'}`}>Total: {formatINR(total)}</div>
            <Button size="sm" onClick={add} variant="outline" type="button"><Plus className="w-3 h-3 mr-1" /> Add</Button>
          </div>
        </div>
        {!insts.length && <div className="text-center text-sm text-slate-400 py-6 border rounded-xl border-dashed">Select a preset above OR click "Add" to build a custom schedule</div>}
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {insts.map((i, idx) => (
            <div key={idx} className={`flex items-center gap-2 p-2 rounded-xl border ${i.paid ? 'bg-emerald-50/60 border-emerald-200' : 'bg-white border-slate-200'}`}>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${i.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'}`}>{i.paid ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}</div>
              <Input value={i.label} onChange={e => update(idx, 'label', e.target.value)} placeholder="Label" className="w-32 h-8 text-xs" disabled={i.paid} />
              <Input type="date" value={i.dueDate} onChange={e => update(idx, 'dueDate', e.target.value)} className="w-36 h-8 text-xs" disabled={i.paid} />
              <div className="relative flex-1">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 text-xs">₹</span>
                <Input type="number" value={i.amount} onChange={e => update(idx, 'amount', Number(e.target.value))} placeholder="Amount" className="pl-6 h-8 font-semibold" disabled={i.paid} />
              </div>
              {i.paid ? (
                <Badge className="bg-emerald-500 text-white border-0 text-[10px] flex-shrink-0">PAID</Badge>
              ) : onCollect ? (
                <Button size="sm" type="button" onClick={() => onCollect(idx)} className="h-8 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white text-xs font-bold shadow shadow-orange-500/30 flex-shrink-0">
                  <Wallet className="w-3 h-3 mr-1" /> Collect
                </Button>
              ) : null}
              {!i.paid && <Button size="icon" variant="ghost" type="button" onClick={() => remove(idx)} className="h-8 w-8 text-red-500 flex-shrink-0"><Trash2 className="w-3.5 h-3.5" /></Button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------- USER MANAGEMENT ----------------
function UserManagement({ currentUser: me }) {
  const [users, setUsers] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'counselor', phone: '', specialization: '', commissionPercent: 0 });
  const [showPwFor, setShowPwFor] = useState(null);
  const [permUser, setPermUser] = useState(null);
  const courses = useCourses();
  const load = () => api('/users').then(r => setUsers(r.users));
  useEffect(() => { load(); }, []);
  const openAdd = () => { setEditUser(null); setForm({ name: '', email: '', password: '', role: 'counselor', phone: '', specialization: courses[0]?.name || '', commissionPercent: 0 }); setAddOpen(true); };
  const openEdit = (u) => { setEditUser(u); setForm({ name: u.name, email: u.email, password: '', role: u.role, phone: u.phone, specialization: u.specialization || '', commissionPercent: u.commissionPercent || 0 }); setAddOpen(true); };
  const submit = async () => {
    if (!form.name || !form.email) return toast.error('Name and email required');
    try {
      if (editUser) { const body = { name: form.name, email: form.email, phone: form.phone, specialization: form.specialization, commissionPercent: form.commissionPercent }; if (form.password) body.password = form.password; await api(`/users/${editUser.id}`, { method: 'PATCH', body: JSON.stringify(body) }); notify('User updated'); }
      else { if (!form.password) return toast.error('Password required'); await api('/users', { method: 'POST', body: JSON.stringify(form) }); notify('User created', form.name); }
      setAddOpen(false); load();
    } catch (e) { toast.error(e.message); }
  };
  const del = async (u) => { if (u.id === me.id) return toast.error("Cannot delete yourself"); if (!confirm(`Delete ${u.name}?`)) return; await api(`/users/${u.id}`, { method: 'DELETE' }); notify('Deleted'); load(); };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3"><div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">User Management</h1><p className="text-slate-500">Create and manage all users</p></div><Button onClick={openAdd} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> Add User</Button></div>
      <Card className="rounded-3xl border-0 shadow-none"><CardContent className="p-0 overflow-x-auto"><Table>
        <TableHeader className="bg-slate-50"><TableRow><TableHead>User</TableHead><TableHead>Role</TableHead><TableHead>Phone</TableHead><TableHead>Password</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>{users.map(u => (<TableRow key={u.id}>
          <TableCell><div className="flex items-center gap-3"><Avatar className="w-9 h-9"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs font-bold">{initials(u.name)}</AvatarFallback></Avatar><div><div className="font-medium">{u.name} {u.id === me.id && <span className="text-xs text-orange-500">(you)</span>}</div><div className="text-xs text-slate-500">{u.email}</div></div></div></TableCell>
          <TableCell><Badge className={`${ROLE_META[u.role]?.chip} border-0 text-[10px]`}>{ROLE_META[u.role]?.label}</Badge></TableCell>
          <TableCell className="text-sm">{u.phone || '—'}</TableCell>
          <TableCell><div className="flex items-center gap-2"><span className="font-mono text-xs">{showPwFor === u.id ? (u.plainPassword || 'N/A') : '••••••••'}</span><button onClick={() => setShowPwFor(showPwFor === u.id ? null : u.id)} className="text-slate-400">{showPwFor === u.id ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button></div></TableCell>
          <TableCell className="text-xs text-slate-500">{(u.createdAt || '').slice(0,10)}</TableCell>
          <TableCell><div className="flex gap-1">{u.role !== 'super_admin' && <Button size="icon" variant="ghost" className="h-8 w-8 text-orange-600" title="Permissions for this user" onClick={() => setPermUser(u)}><ShieldCheck className="w-3.5 h-3.5" /></Button>}<Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(u)}><Edit3 className="w-3.5 h-3.5" /></Button>{u.id !== me.id && <Button size="icon" variant="ghost" className="h-8 w-8 text-red-500" onClick={() => del(u)}><Trash2 className="w-3.5 h-3.5" /></Button>}</div></TableCell>
        </TableRow>))}</TableBody>
      </Table></CardContent></Card>
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent><DialogHeader><DialogTitle>{editUser ? 'Edit User' : 'Add User'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Full Name"><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></Field>
            <Field label="Password"><Input value={form.password} onChange={e => setForm({...form, password: e.target.value})} placeholder={editUser ? 'Leave blank to keep' : 'Set password'} /></Field>
            <Field label="Role"><Select value={form.role} onValueChange={v => setForm({...form, role: v})} disabled={!!editUser}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="super_admin">Super Admin</SelectItem><SelectItem value="academic_manager">Academic Manager</SelectItem><SelectItem value="counselor">Counselor</SelectItem><SelectItem value="sales_manager">Sales Manager</SelectItem><SelectItem value="faculty">Faculty</SelectItem><SelectItem value="student">Student</SelectItem></SelectContent></Select></Field>
            <Field label="Phone"><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></Field>
            {form.role === 'faculty' && <><Field label="Specialization"><Select value={form.specialization} onValueChange={v => setForm({...form, specialization: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{courses.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent></Select></Field>
              <Field label="Commission % (optional)"><Input type="number" value={form.commissionPercent} onChange={e => setForm({...form, commissionPercent: Number(e.target.value)})} placeholder="e.g. 10" /></Field></>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button onClick={submit} className="bg-orange-500 hover:bg-orange-600 text-white">{editUser ? 'Update' : 'Create'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <UserPermissionsDialog user={permUser} onClose={() => setPermUser(null)} onSaved={load} />
    </div>
  );
}

// ---------------- PER-USER PERMISSION OVERRIDES ----------------
function UserPermissionsDialog({ user, onClose, onSaved }) {
  const [roleDefaults, setRoleDefaults] = useState(null);
  const [overrides, setOverrides] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!user) return;
    setOverrides({ ...(user.permOverrides || {}) });
    api('/permissions').then(r => setRoleDefaults(r.roles[user.role] || {})).catch(e => toast.error(e.message));
  }, [user]);
  if (!user) return null;
  const setMode = (k, mode) => setOverrides(o => { const n = { ...o }; if (mode === 'role') delete n[k]; else n[k] = mode === 'allow'; return n; });
  const save = async () => {
    setSaving(true);
    try { await api(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ permOverrides: overrides }) }); notify('Permissions saved', user.name + ' will see the change on next refresh'); onSaved(); onClose(); }
    catch (e) { toast.error(e.message); }
    setSaving(false);
  };
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-orange-500" /> Permissions · {user.name}</DialogTitle>
          <DialogDescription>Role: {ROLE_META[user.role]?.label}. "Role default" follows the settings in Roles & Permissions. Use Allow / Deny to give this one person different access.</DialogDescription>
        </DialogHeader>
        {!roleDefaults ? <div className="py-8 text-center text-slate-500">Loading...</div> : PERMISSION_GROUPS.map(g => (
          <div key={g.key} className="mt-2">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">{g.label}</div>
            <div className="space-y-1.5">{g.items.map(it => {
              const mode = overrides[it.key] === undefined ? 'role' : overrides[it.key] ? 'allow' : 'deny';
              const effective = mode === 'role' ? !!roleDefaults[it.key] : mode === 'allow';
              return (
                <div key={it.key} className="flex items-center justify-between gap-3 p-2.5 rounded-xl border bg-white">
                  <div className="min-w-0"><div className="text-sm font-medium">{it.label}</div><div className={`text-[11px] ${effective ? 'text-emerald-600' : 'text-slate-400'}`}>{effective ? 'Has access' : 'No access'}{mode === 'role' ? ' (role default)' : ' (custom for this user)'}</div></div>
                  <div className="flex bg-slate-100 rounded-full p-0.5 flex-shrink-0">{[['role', 'Role default'], ['allow', 'Allow'], ['deny', 'Deny']].map(([m, l]) => (
                    <button key={m} onClick={() => setMode(it.key, m)} className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${mode === m ? (m === 'allow' ? 'bg-emerald-500 text-white' : m === 'deny' ? 'bg-red-500 text-white' : 'bg-white text-slate-900 shadow') : 'text-slate-500'}`}>{l}</button>
                  ))}</div>
                </div>
              );
            })}</div>
          </div>
        ))}
        <DialogFooter><Button variant="outline" onClick={() => setOverrides({})}><RotateCcw className="w-4 h-4 mr-1" /> Reset all to role default</Button><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={saving} onClick={save} className="bg-orange-500 hover:bg-orange-600 text-white">{saving ? 'Saving...' : 'Save'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- ROLES & PERMISSIONS (Super Admin) ----------------
function RolesPermissions() {
  const [data, setData] = useState(null);
  const [roles, setRoles] = useState({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const load = () => api('/permissions').then(r => { setData(r); setRoles(JSON.parse(JSON.stringify(r.roles))); setDirty(false); }).catch(e => toast.error(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return <div className="text-slate-500 flex items-center justify-center h-64"><div className="animate-pulse">Loading...</div></div>;
  const toggle = (role, key) => { setRoles(r => ({ ...r, [role]: { ...r[role], [key]: !r[role]?.[key] } })); setDirty(true); };
  const resetDefaults = () => { if (!confirm('Reset all roles to the recommended default permissions?')) return; setRoles(JSON.parse(JSON.stringify(data.defaults))); setDirty(true); };
  const save = async () => {
    setSaving(true);
    try { await api('/permissions', { method: 'PATCH', body: JSON.stringify({ roles }) }); notify('Permissions saved', 'Users will see the change on their next refresh / login'); load(); }
    catch (e) { toast.error(e.message); }
    setSaving(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight flex items-center gap-3"><ShieldCheck className="w-7 h-7 text-orange-500" /> Roles & Permissions</h1><p className="text-slate-500">Decide what each role can see and do. Super Admin always has full access. For one specific person, use the shield button in User Management.</p></div>
        <div className="flex gap-2"><Button variant="outline" className="rounded-full" onClick={resetDefaults}><RotateCcw className="w-4 h-4 mr-1" /> Recommended defaults</Button><Button disabled={!dirty || saving} onClick={save} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white">{saving ? 'Saving...' : dirty ? 'Save changes' : 'Saved'}</Button></div>
      </div>
      <Card className="rounded-3xl border-0 shadow-none"><CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader className="bg-slate-50"><TableRow><TableHead className="min-w-[260px]">Permission</TableHead><TableHead className="text-center"><div className="flex items-center justify-center gap-1"><Lock className="w-3 h-3" /> Super Admin</div></TableHead>{CONFIGURABLE_ROLES.map(r => <TableHead key={r} className="text-center whitespace-nowrap">{ROLE_META[r]?.label}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {PERMISSION_GROUPS.map(g => (
              <Fragment key={g.key}>
                <TableRow className="bg-orange-50/60 hover:bg-orange-50/60"><TableCell colSpan={CONFIGURABLE_ROLES.length + 2} className="text-xs font-bold uppercase tracking-widest text-orange-700">{g.label}{g.note && <div className="mt-1 normal-case tracking-normal font-semibold text-[11px] text-[#7A5A00] flex items-center gap-1.5"><Lock className="w-3 h-3" />{g.note}</div>}</TableCell></TableRow>
                {g.items.map(it => (
                  <TableRow key={it.key}>
                    <TableCell className="text-sm font-medium">{it.label}</TableCell>
                    <TableCell className="text-center"><Switch checked disabled /></TableCell>
                    {CONFIGURABLE_ROLES.map(r => <TableCell key={r} className="text-center"><Switch checked={!!roles[r]?.[it.key]} onCheckedChange={() => toggle(r, it.key)} /></TableCell>)}
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>
      <Card className="rounded-3xl border-0 shadow-none bg-slate-50"><CardContent className="p-4 text-sm text-slate-600 space-y-1">
        <div><b>Only own batches</b>: Faculty sees only batches where they are the assigned faculty, and only students, assignments and community posts of those batches. Other faculty are hidden.</div>
        <div><b>Finance totals</b> (revenue, collected / pending, batch-wise finance, course prices, commissions, expenses) are always <b>Super Admin only</b>.</div>
        <div><b>Add & manage student fee plans</b>: counselor / academic manager can create fee plans, collect installments and edit schedules — they see each student's own fee, never the totals.</div>
        <div><b>Community groups</b>: who can create groups. Group creators (and Super Admin) can edit, pin posts and delete their group.</div>
        <div><b>See only OWN fees</b>: for students — they see only their own total, paid and pending amount.</div>
      </CardContent></Card>
    </div>
  );
}

// ---------------- COMMUNITY ----------------
const GROUP_COLORS = {
  orange: { bg: 'bg-[#FFE7DB]', text: 'text-[#B53C14]', solid: 'bg-[#EE5A28]' },
  green: { bg: 'bg-[#E6F4EC]', text: 'text-[#1F7A50]', solid: 'bg-[#1F8A5B]' },
  violet: { bg: 'bg-[#EFE7FF]', text: 'text-[#5B35B5]', solid: 'bg-[#6D4AD6]' },
  blue: { bg: 'bg-[#E3ECFF]', text: 'text-[#2A4BB8]', solid: 'bg-[#3561E0]' },
  yellow: { bg: 'bg-[#FFF3C4]', text: 'text-[#7A5A00]', solid: 'bg-[#E0A100]' },
  dark: { bg: 'bg-[#E9E8E4]', text: 'text-[#17181C]', solid: 'bg-[#17181C]' },
};
const GROUP_EMOJIS = ['💬', '🚀', '🎯', '📢', '🎨', '📈', '💡', '🧠', '🔥', '🏆', '📚', '🤝'];

function GroupDialog({ open, setOpen, existing, batches, onSaved }) {
  const blank = { name: '', description: '', emoji: '💬', color: 'orange', everyone: false, batchIds: [], memberIds: [], onlyAdminsPost: false };
  const [form, setForm] = useState(blank);
  const [members, setMembers] = useState([]);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm(existing ? { name: existing.name, description: existing.description || '', emoji: existing.emoji || '💬', color: existing.color || 'orange', everyone: !!existing.everyone, batchIds: existing.batchIds || [], memberIds: existing.memberIds || [], onlyAdminsPost: !!existing.onlyAdminsPost } : blank);
    setQ('');
    api('/community/members').then(r => setMembers(r.members || [])).catch(() => setMembers([]));
  }, [open, existing?.id]);
  const toggle = (key, id) => setForm(f => ({ ...f, [key]: f[key].includes(id) ? f[key].filter(x => x !== id) : [...f[key], id] }));
  const save = async () => {
    if (!form.name.trim()) return toast.error('Group name required');
    if (!form.everyone && !form.batchIds.length && !form.memberIds.length) return toast.error('Choose who is in the group: everyone, batches or people');
    setSaving(true);
    try {
      if (existing) await api(`/community/groups/${existing.id}`, { method: 'PATCH', body: JSON.stringify(form) });
      else await api('/community/groups', { method: 'POST', body: JSON.stringify(form) });
      notify(existing ? 'Group updated' : 'Group created', form.name); setOpen(false); onSaved && onSaved();
    } catch (e) { toast.error(e.message); }
    setSaving(false);
  };
  const shown = members.filter(m => !q || `${m.name} ${m.batchName || ''} ${ROLE_META[m.role]?.label || ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{existing ? 'Edit group' : 'Create a community group'}</DialogTitle><DialogDescription>Groups have their own feed. Pick whole batches, individual people, or the whole institute.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-3 items-start">
            <div className={`w-16 h-16 rounded-2xl ${GROUP_COLORS[form.color]?.bg} flex items-center justify-center text-3xl flex-shrink-0`}>{form.emoji}</div>
            <div className="flex-1 space-y-2"><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Group name — e.g. Meta Ads Doubts, Batch 7 Projects" /><Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="What is this group for? (optional)" /></div>
          </div>
          <div className="flex flex-wrap gap-1.5">{GROUP_EMOJIS.map(em => <button key={em} type="button" onClick={() => setForm({ ...form, emoji: em })} className={`w-9 h-9 rounded-xl text-lg ${form.emoji === em ? 'bg-[#17181C]' : 'bg-[#F2F1EE] hover:bg-[#E9E8E4]'}`}>{em}</button>)}</div>
          <div className="flex flex-wrap gap-2">{Object.entries(GROUP_COLORS).map(([k, c]) => <button key={k} type="button" onClick={() => setForm({ ...form, color: k })} className={`w-8 h-8 rounded-full ${c.solid} ${form.color === k ? 'ring-4 ring-offset-2 ring-[#17181C]/20' : ''}`} aria-label={k} />)}</div>

          <div className="rounded-2xl bg-[#F7F6F3] p-4 space-y-3">
            <div className="flex items-center justify-between"><div><div className="font-extrabold text-sm">Everyone in the institute</div><div className="text-xs text-[#6E6F76]">All students and staff can see this group</div></div><Switch checked={form.everyone} onCheckedChange={v => setForm({ ...form, everyone: v })} className="data-[state=checked]:bg-[#1F8A5B]" /></div>
            <div className="flex items-center justify-between"><div><div className="font-extrabold text-sm">Only admins can post</div><div className="text-xs text-[#6E6F76]">Announcement-style group; students can still like & comment</div></div><Switch checked={form.onlyAdminsPost} onCheckedChange={v => setForm({ ...form, onlyAdminsPost: v })} className="data-[state=checked]:bg-[#1F8A5B]" /></div>
          </div>

          {!form.everyone && <>
            <div>
              <div className="text-xs font-extrabold tracking-[0.12em] text-[#5C5D64] mb-2">ADD WHOLE BATCHES</div>
              <div className="flex flex-wrap gap-2">{batches.map(b => { const on = form.batchIds.includes(b.id); return <button key={b.id} type="button" onClick={() => toggle('batchIds', b.id)} className={`px-3 py-1.5 rounded-full text-xs font-extrabold border-2 transition ${on ? 'bg-[#17181C] text-white border-[#17181C]' : 'bg-white border-[#ECEBE7] hover:border-[#EE5A28]/50'}`}>{on ? '✓ ' : ''}{b.name}</button>; })}{!batches.length && <span className="text-xs text-[#84858C]">No batches</span>}</div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2"><div className="text-xs font-extrabold tracking-[0.12em] text-[#5C5D64]">ADD PEOPLE ({form.memberIds.length})</div><div className="relative"><Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name / batch" className="h-8 pl-8 w-52 text-xs" /></div></div>
              <div className="max-h-56 overflow-y-auto rounded-2xl border border-[#ECEBE7] divide-y divide-[#F2F1EE]">
                {shown.map(m => { const on = form.memberIds.includes(m.id); return (
                  <label key={m.id} className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${on ? 'bg-[#FFF8F4]' : 'hover:bg-[#F7F6F3]'}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle('memberIds', m.id)} className="w-4 h-4 accent-[#EE5A28]" />
                    <span className="w-8 h-8 rounded-full bg-[#F2F1EE] flex items-center justify-center text-[10px] font-extrabold">{initials(m.name)}</span>
                    <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{m.name}</span><span className="block text-[11px] text-[#6E6F76] truncate">{ROLE_META[m.role]?.label}{m.batchName ? ` · ${m.batchName}` : ''}</span></span>
                  </label>
                ); })}
                {!shown.length && <div className="text-xs text-[#84858C] text-center py-4">No people found</div>}
              </div>
            </div>
          </>}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={saving} onClick={save} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white">{saving ? 'Saving…' : existing ? 'Save group' : 'Create group'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Community({ currentUser }) {
  const [posts, setPosts] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [batches, setBatches] = useState([]);
  const [groups, setGroups] = useState([]);
  const [canCreateGroup, setCanCreateGroup] = useState(false);
  const [activeGroup, setActiveGroup] = useState(null);
  const [groupDlg, setGroupDlg] = useState({ open: false, existing: null });
  const [batchFilter, setBatchFilter] = useState(currentUser?.batchId || 'all');
  const blankPost = () => ({ title: '', body: '', type: 'discussion', tag: 'General', batchId: currentUser?.batchId || null, attachments: [] });
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(blankPost());
  const [tab, setTab] = useState('feed');
  const [openPost, setOpenPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [posting, setPosting] = useState(false);
  const isStaff = currentUser?.role !== 'student';

  const loadGroups = async () => { try { const r = await api('/community/groups'); setGroups(r.groups || []); setCanCreateGroup(!!r.canCreate); return r.groups || []; } catch { return []; } };
  const loadPosts = async () => {
    try {
      const url = activeGroup ? `/community/posts?groupId=${activeGroup.id}` : `/community/posts${batchFilter !== 'all' ? '?batchId=' + batchFilter : ''}`;
      const p = await api(url); setPosts(p.posts || []);
    } catch (e) { toast.error(e.message); }
  };
  const load = async () => {
    loadPosts();
    api('/community/leaderboard').then(l => setLeaderboard(l.leaderboard || [])).catch(() => {});
    api('/batches').then(b => setBatches(b.batches || [])).catch(() => {});
    loadGroups();
  };
  useEffect(() => { load(); }, [batchFilter]);
  useEffect(() => { loadPosts(); }, [activeGroup?.id]);

  const loadComments = async (postId) => { const r = await api(`/community/posts/${postId}/comments`); setComments(r.comments); };
  const submitPost = async () => {
    if (!form.title.trim() && !form.body.trim()) return toast.error('Write something first');
    setPosting(true);
    try {
      const body = activeGroup ? { ...form, groupId: activeGroup.id, batchId: null } : form;
      await api('/community/posts', { method: 'POST', body: JSON.stringify(body) });
      notify('Posted!', 'You earned XP for posting'); setAddOpen(false); setForm(blankPost()); loadPosts(); loadGroups();
    } catch (e) { toast.error(e.message); }
    setPosting(false);
  };
  const like = async (id) => { try { const r = await api(`/community/posts/${id}/like`, { method: 'POST' }); setPosts(ps => ps.map(p => p.id === id ? { ...p, likesCount: r.likesCount, likes: r.liked ? [...(p.likes || []), currentUser.id] : (p.likes || []).filter(x => x !== currentUser.id) } : p)); } catch (e) { toast.error(e.message); } };
  const comment = async () => { if (!newComment.trim()) return; try { await api(`/community/posts/${openPost.id}/comments`, { method: 'POST', body: JSON.stringify({ body: newComment }) }); setNewComment(''); loadComments(openPost.id); loadPosts(); } catch (e) { toast.error(e.message); } };
  const delPost = async (id) => { if (!confirm('Delete post?')) return; try { await api(`/community/posts/${id}`, { method: 'DELETE' }); notify('Deleted'); loadPosts(); } catch (e) { toast.error(e.message); } };
  const pinPost = async (id) => { try { await api(`/community/posts/${id}/pin`, { method: 'PATCH', body: '{}' }); loadPosts(); } catch (e) { toast.error(e.message); } };
  const delGroup = async (g) => { if (!confirm(`Delete the group "${g.name}" and all its posts?`)) return; try { await api(`/community/groups/${g.id}`, { method: 'DELETE' }); notify('Group deleted'); setActiveGroup(null); loadGroups(); } catch (e) { toast.error(e.message); } };
  const openGroup = (g) => { setActiveGroup(g); setTab('feed'); };

  const typeIcon = { question: HelpCircle, discussion: MessageSquare, showcase: Trophy, announcement: Bell };
  const typeColor = { question: 'text-amber-600 bg-amber-50 border-amber-200', discussion: 'text-blue-600 bg-blue-50 border-blue-200', showcase: 'text-emerald-600 bg-emerald-50 border-emerald-200', announcement: 'text-[#B53C14] bg-[#FFF0E9] border-[#FFD9C8]' };
  const rankColors = ['from-yellow-400 to-amber-500', 'from-slate-300 to-slate-500', 'from-orange-400 to-orange-600'];
  const gc = (g) => GROUP_COLORS[g?.color] || GROUP_COLORS.orange;
  const canPostHere = !activeGroup || !activeGroup.onlyAdminsPost || isStaff || activeGroup.canManage;

  const renderPost = (p) => { const Icon = typeIcon[p.type] || MessageSquare; const liked = (p.likes || []).includes(currentUser.id); const batchName = batches.find(b => b.id === p.batchId)?.name; return (
    <Card key={p.id} className={`rounded-3xl border-0 shadow-none hover:shadow-md transition ${p.pinned ? 'ring-2 ring-[#EE5A28]/40' : ''}`}><CardContent className="p-5">
      <div className="flex items-start gap-3">
        <Avatar><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs font-bold">{initials(p.authorName)}</AvatarFallback></Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap"><div className="font-semibold text-sm">{p.authorName}</div><Badge className={`${ROLE_META[p.authorRole]?.chip} border-0 text-[10px]`}>{ROLE_META[p.authorRole]?.label}</Badge>{batchName && <Badge variant="outline" className="text-[10px]">📁 {batchName}</Badge>}{p.pinned && <Badge className="bg-[#EE5A28] text-white border-0 text-[10px]"><Pin className="w-3 h-3 mr-0.5" />Pinned</Badge>}<div className="text-xs text-slate-400 ml-auto">{new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div></div>
          <div className="mt-2">
            <div className="flex items-center gap-2 mb-2"><div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${typeColor[p.type] || typeColor.discussion}`}><Icon className="w-3 h-3" />{p.type}</div>{p.tag && <Badge variant="outline" className="text-[10px]">{p.tag}</Badge>}</div>
            {p.title && <div className="font-bold text-lg">{p.title}</div>}
            {p.body && <div className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{p.body}</div>}
            {p.attachments?.length > 0 && <div className="mt-3"><AttachmentList files={p.attachments} /></div>}
          </div>
          <div className="mt-4 flex items-center gap-3 text-sm">
            <button onClick={() => like(p.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full ${liked ? 'bg-orange-100 text-orange-700' : 'hover:bg-slate-100 text-slate-600'}`}><Heart className={`w-4 h-4 ${liked ? 'fill-orange-500 text-orange-500' : ''}`} />{p.likesCount || 0}</button>
            <button onClick={() => { setOpenPost(p); loadComments(p.id); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-slate-100 text-slate-600"><MessageCircle className="w-4 h-4" />{p.commentsCount || 0}</button>
            <div className="ml-auto flex items-center gap-1">
              {activeGroup?.canManage && <button onClick={() => pinPost(p.id)} title={p.pinned ? 'Unpin' : 'Pin to top'} className="text-slate-500 hover:bg-slate-100 p-1.5 rounded-full"><Pin className="w-4 h-4" /></button>}
              {(p.authorId === currentUser.id || currentUser.role === 'super_admin' || activeGroup?.canManage) && <button onClick={() => delPost(p.id)} className="text-red-500 hover:bg-red-50 p-1.5 rounded-full"><Trash2 className="w-4 h-4" /></button>}
            </div>
          </div>
        </div>
      </div>
    </CardContent></Card>
  ); };

  const renderGroupsRail = () => (
    <Card className="rounded-3xl border-0 shadow-none">
      <CardHeader className="pb-2 flex-row items-center justify-between space-y-0"><CardTitle className="flex items-center gap-2 text-base"><UsersRound className="w-5 h-5 text-[#EE5A28]" /> Groups</CardTitle>{canCreateGroup && <button onClick={() => setGroupDlg({ open: true, existing: null })} className="text-xs font-extrabold text-[#EE5A28] flex items-center gap-1"><Plus className="w-3.5 h-3.5" />New</button>}</CardHeader>
      <CardContent className="space-y-1.5">
        <button onClick={() => setActiveGroup(null)} className={`w-full flex items-center gap-3 p-2 rounded-xl text-left ${!activeGroup ? 'bg-[#17181C] text-white' : 'hover:bg-slate-50'}`}><span className="w-9 h-9 rounded-xl bg-[#F2F1EE] text-[#17181C] flex items-center justify-center"><Globe className="w-4 h-4" /></span><span className="font-bold text-sm">Main feed</span></button>
        {groups.map(g => (
          <button key={g.id} onClick={() => openGroup(g)} className={`w-full flex items-center gap-3 p-2 rounded-xl text-left ${activeGroup?.id === g.id ? 'bg-[#17181C] text-white' : 'hover:bg-slate-50'}`}>
            <span className={`w-9 h-9 rounded-xl ${gc(g).bg} flex items-center justify-center text-lg flex-shrink-0`}>{g.emoji || '💬'}</span>
            <span className="flex-1 min-w-0"><span className="block font-bold text-sm truncate">{g.name}</span><span className={`block text-[11px] truncate ${activeGroup?.id === g.id ? 'text-white/60' : 'text-slate-500'}`}>{g.postsCount || 0} posts{g.everyone ? ' · everyone' : g.membersCount ? ` · ${g.membersCount} members` : ''}</span></span>
          </button>
        ))}
        {!groups.length && <div className="text-xs text-slate-400 text-center py-3">{canCreateGroup ? 'No groups yet — create the first one' : 'You are not in any group yet'}</div>}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Community</h1><p className="text-slate-500">Discuss · Share · Learn · Earn XP</p></div>
        <div className="flex gap-2 items-center flex-wrap">
          {tab === 'feed' && !activeGroup && <Select value={batchFilter} onValueChange={setBatchFilter}><SelectTrigger className="w-48 rounded-full bg-white"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="all">🌐 Global Community</SelectItem>
            <SelectItem value="global">📢 Global Only</SelectItem>
            {batches.map(b => <SelectItem key={b.id} value={b.id}>📁 {b.name}</SelectItem>)}
          </SelectContent></Select>}
          <div className="flex bg-white rounded-full p-1">{[{k:'feed',I:MessageSquare,L:'Feed'},{k:'groups',I:UsersRound,L:'Groups'},{k:'leaderboard',I:Trophy,L:'Leaderboard'}].map(v => (<button key={v.k} onClick={() => setTab(v.k)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold ${tab === v.k ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}><v.I className="w-3.5 h-3.5" /> {v.L}</button>))}</div>
          {tab === 'groups' && canCreateGroup && <Button onClick={() => setGroupDlg({ open: true, existing: null })} variant="outline" className="rounded-full"><UsersRound className="w-4 h-4 mr-1" /> New Group</Button>}
          {tab === 'feed' && canPostHere && <Button onClick={() => { setForm(blankPost()); setAddOpen(true); }} className="rounded-full bg-orange-500 hover:bg-orange-600 text-white"><Plus className="w-4 h-4 mr-1" /> New Post</Button>}
        </div>
      </div>

      {tab === 'feed' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {activeGroup && (
              <div className={`rounded-[28px] ${gc(activeGroup).bg} p-5 md:p-6`}>
                <div className="flex items-start gap-4 flex-wrap">
                  <span className="w-16 h-16 rounded-2xl bg-white flex items-center justify-center text-3xl flex-shrink-0">{activeGroup.emoji || '💬'}</span>
                  <div className="flex-1 min-w-[200px]">
                    <button onClick={() => setActiveGroup(null)} className={`text-xs font-extrabold ${gc(activeGroup).text} flex items-center gap-1 mb-1`}><ArrowLeft className="w-3.5 h-3.5" /> Main feed</button>
                    <div className="text-2xl font-extrabold tracking-tight">{activeGroup.name}</div>
                    {activeGroup.description && <div className="text-sm text-[#3B3D45] mt-1">{activeGroup.description}</div>}
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-extrabold">
                      <span className="rounded-full bg-white px-2.5 py-1">{activeGroup.everyone ? 'Everyone' : `${activeGroup.membersCount || 0} members`}</span>
                      {(activeGroup.batchIds || []).map(id => batches.find(b => b.id === id)?.name).filter(Boolean).map(n => <span key={n} className="rounded-full bg-white px-2.5 py-1">📁 {n}</span>)}
                      {activeGroup.onlyAdminsPost && <span className="rounded-full bg-white px-2.5 py-1">📢 Admins post</span>}
                      <span className="rounded-full bg-white/60 px-2.5 py-1">by {activeGroup.createdByName}</span>
                    </div>
                  </div>
                  {activeGroup.canManage && <div className="flex gap-1.5"><Button size="sm" variant="outline" className="bg-white" onClick={() => setGroupDlg({ open: true, existing: activeGroup })}><Pencil className="w-3.5 h-3.5 mr-1" />Edit</Button><Button size="sm" variant="outline" className="bg-white text-red-600" onClick={() => delGroup(activeGroup)}><Trash2 className="w-3.5 h-3.5" /></Button></div>}
                </div>
              </div>
            )}
            {canPostHere && (
              <button onClick={() => { setForm(blankPost()); setAddOpen(true); }} className="w-full flex items-center gap-3 rounded-3xl bg-white p-4 text-left hover:ring-2 hover:ring-[#EE5A28]/30 transition">
                <Avatar><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs font-bold">{initials(currentUser.name)}</AvatarFallback></Avatar>
                <span className="flex-1 text-sm text-[#84858C] font-semibold">{activeGroup ? `Post in ${activeGroup.name}…` : 'Share a doubt, idea or your work…'}</span>
                <span className="flex items-center gap-1 text-xs font-extrabold text-[#5C5D64]"><ImageIcon className="w-4 h-4" /><Paperclip className="w-4 h-4" /></span>
              </button>
            )}
            {posts.map(p => renderPost(p))}
            {!posts.length && <div className="text-center text-slate-400 py-10">No posts yet. Be the first!</div>}
          </div>
          <div className="space-y-4 h-fit lg:sticky lg:top-4">
            {renderGroupsRail()}
            <Card className="rounded-3xl border-0 shadow-none">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Trophy className="w-5 h-5 text-amber-500" /> Top Learners</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {leaderboard.slice(0, 5).map((u, i) => (<div key={u.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50"><div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs ${i < 3 ? `bg-gradient-to-br ${rankColors[i]}` : 'bg-slate-300'}`}>{i + 1}</div><Avatar className="w-8 h-8"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] text-xs">{initials(u.name)}</AvatarFallback></Avatar><div className="flex-1 min-w-0"><div className="font-medium text-sm truncate">{u.name}</div></div><div className="font-bold text-orange-600 text-sm flex items-center gap-1"><Flame className="w-3 h-3" />{u.xp || 0}</div></div>))}
                {!leaderboard.length && <div className="text-center text-slate-400 py-6 text-sm">No students yet</div>}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === 'groups' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {groups.map(g => (
            <button key={g.id} onClick={() => openGroup(g)} className="text-left rounded-[26px] bg-white p-5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-16px_rgba(23,24,28,0.35)] transition flex flex-col gap-3">
              <div className="flex items-center justify-between"><span className={`w-14 h-14 rounded-2xl ${gc(g).bg} flex items-center justify-center text-2xl`}>{g.emoji || '💬'}</span>{g.onlyAdminsPost && <span className="text-[10px] font-extrabold rounded-full bg-[#FFF0E9] text-[#B53C14] px-2.5 py-1">ANNOUNCEMENTS</span>}</div>
              <div><div className="font-extrabold text-lg tracking-tight">{g.name}</div>{g.description && <div className="text-sm text-[#5C5D64] line-clamp-2 mt-0.5">{g.description}</div>}</div>
              <div className="mt-auto pt-3 border-t border-[#F2F1EE] flex items-center gap-3 text-[11px] font-bold text-[#5C5D64]"><span className="flex items-center gap-1"><UsersRound className="w-3.5 h-3.5" />{g.everyone ? 'Everyone' : `${g.membersCount || 0} members`}</span><span className="flex items-center gap-1"><MessageSquare className="w-3.5 h-3.5" />{g.postsCount || 0} posts</span><span className="ml-auto truncate">by {g.createdByName}</span></div>
            </button>
          ))}
          {canCreateGroup && (
            <button onClick={() => setGroupDlg({ open: true, existing: null })} className="rounded-[26px] border-2 border-dashed border-[#E4E2DC] p-5 flex flex-col items-center justify-center gap-2 text-[#5C5D64] hover:border-[#EE5A28] hover:text-[#EE5A28] transition min-h-[180px]">
              <span className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center"><Plus className="w-6 h-6" /></span><span className="font-extrabold">Create a group</span><span className="text-xs text-center">Batch projects, doubt-solving, announcements…</span>
            </button>
          )}
          {!groups.length && !canCreateGroup && <div className="sm:col-span-2 xl:col-span-3 text-center text-slate-400 py-12 rounded-[26px] bg-white">You are not in any group yet</div>}
        </div>
      )}

      {tab === 'leaderboard' && (
        <Card className="rounded-3xl border-0 shadow-none"><CardHeader><CardTitle className="flex items-center gap-2"><Trophy className="w-6 h-6 text-amber-500" /> XP Leaderboard</CardTitle><CardDescription>Post +10 · Question +15 · Answer +20 · Like +2 · Lesson Complete +10 · Assignment +15</CardDescription></CardHeader><CardContent><div className="grid gap-2">{leaderboard.map((u, i) => (<div key={u.id} className={`flex items-center gap-4 p-4 rounded-2xl border ${i < 3 ? 'bg-gradient-to-r from-orange-50 to-amber-50 border-orange-200' : 'bg-white'}`}><div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white font-black text-lg ${i < 3 ? `bg-gradient-to-br ${rankColors[i]}` : 'bg-slate-300'}`}>{i < 3 ? ['🥇','🥈','🥉'][i] : i + 1}</div><Avatar className="w-11 h-11"><AvatarFallback className="bg-[#FFE7DB] text-[#B53C14] font-bold">{initials(u.name)}</AvatarFallback></Avatar><div className="flex-1 min-w-0"><div className="font-bold">{u.name}</div><div className="text-xs text-slate-500">{u.course} · {u.batchName || 'No batch'}</div></div><div className="text-right"><div className="text-2xl font-black text-orange-600 flex items-center gap-1 justify-end"><Flame className="w-5 h-5" />{u.xp || 0}</div><div className="text-xs text-slate-500">XP</div></div></div>))}</div></CardContent></Card>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>{activeGroup ? `Post in ${activeGroup.emoji || ''} ${activeGroup.name}` : 'New Post'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {!activeGroup && <Field label="Post to" full><Select value={form.batchId || 'global'} onValueChange={v => setForm({...form, batchId: v === 'global' ? null : v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="global">🌐 Global Community</SelectItem>{(isStaff ? batches : batches.filter(b => b.id === currentUser?.batchId)).map(b => <SelectItem key={b.id} value={b.id}>📁 {b.name}</SelectItem>)}{!isStaff && currentUser?.batchId && !batches.length && <SelectItem value={currentUser.batchId}>📁 {currentUser.batchName || 'My batch'}</SelectItem>}</SelectContent></Select></Field>}
            <Field label="Type" full><RadioGroup value={form.type} onValueChange={v => setForm({...form, type: v})} className="flex gap-2 pt-1 flex-wrap">{[['discussion','Discussion'],['question','Question / Doubt'],['showcase','Showcase'], ...(isStaff ? [['announcement','Announcement']] : [])].map(([v,l]) => <label key={v} className={`flex items-center gap-2 cursor-pointer border rounded-full px-3 py-1.5 ${form.type === v ? 'border-orange-500 bg-orange-50' : ''}`}><RadioGroupItem value={v} /><span className="text-sm">{l}</span></label>)}</RadioGroup></Field>
            <Field label="Tag" full><Select value={form.tag} onValueChange={v => setForm({...form, tag: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['General','Digital Marketing','Graphics Design','AI Tools','Freelancing','Career','Portfolio'].map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Title" full><Input value={form.title} onChange={e => setForm({...form, title: e.target.value})} /></Field>
            <Field label="Details" full><Textarea rows={5} value={form.body} onChange={e => setForm({...form, body: e.target.value})} /></Field>
            <Field label="Photos & files" full><FilePicker value={form.attachments} onChange={v => setForm(f => ({ ...f, attachments: v }))} purpose="community" /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button><Button disabled={posting} onClick={submitPost} className="bg-orange-500 hover:bg-orange-600 text-white">{posting ? 'Posting…' : 'Post & Earn XP'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <GroupDialog open={groupDlg.open} setOpen={(o) => setGroupDlg(d => ({ ...d, open: o }))} existing={groupDlg.existing} batches={batches} onSaved={async () => { const gs = await loadGroups(); if (activeGroup) setActiveGroup(gs.find(g => g.id === activeGroup.id) || null); }} />

      <Dialog open={!!openPost} onOpenChange={(o) => !o && setOpenPost(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">{openPost && (<>
          <DialogHeader><DialogTitle>{openPost.title || 'Post'}</DialogTitle><DialogDescription>By {openPost.authorName}</DialogDescription></DialogHeader>
          <div className="whitespace-pre-wrap text-sm">{openPost.body}</div>
          {openPost.attachments?.length > 0 && <AttachmentList files={openPost.attachments} />}
          <div className="border-t pt-4"><div className="text-xs font-bold text-slate-500 uppercase mb-2">Comments ({comments.length})</div>
            <div className="space-y-3 max-h-64 overflow-y-auto">{comments.map(c => (<div key={c.id} className="flex gap-2"><Avatar className="w-8 h-8"><AvatarFallback className="bg-slate-500 text-white text-[10px]">{initials(c.authorName)}</AvatarFallback></Avatar><div className="flex-1 bg-slate-50 rounded-xl p-2.5"><div className="flex items-center gap-2"><div className="font-semibold text-xs">{c.authorName}</div><Badge className={`${ROLE_META[c.authorRole]?.chip} border-0 text-[9px]`}>{ROLE_META[c.authorRole]?.label}</Badge></div><div className="text-sm mt-1">{c.body}</div></div></div>))}{!comments.length && <div className="text-center text-slate-400 py-4 text-sm">No comments yet</div>}</div>
            <div className="flex gap-2 mt-3"><Input placeholder="Add comment..." value={newComment} onChange={e => setNewComment(e.target.value)} onKeyDown={e => e.key === 'Enter' && comment()} /><Button onClick={comment} className="bg-orange-500 hover:bg-orange-600 text-white"><Send className="w-4 h-4" /></Button></div>
          </div>
        </>)}</DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------- SETTINGS ----------------
function SettingsPage({ currentUser, onUserUpdate }) {
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [emailForm, setEmailForm] = useState({ newEmail: currentUser.email, password: '' });
  const [permission, setPermission] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
  const [notifOn, setNotifOn] = useState(() => { if (typeof window === 'undefined') return true; const p = localStorage.getItem('zts_notif_pref'); return p === null ? true : p === 'on'; });

  const changePw = async () => { if (pwForm.newPassword !== pwForm.confirm) return toast.error('Passwords do not match'); if (pwForm.newPassword.length < 6) return toast.error('Min 6 chars'); try { const r = await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword }) }); if (r.token) localStorage.setItem('token', r.token); notify('Password updated', 'You were logged out from all other devices'); setPwForm({ currentPassword: '', newPassword: '', confirm: '' }); } catch (e) { toast.error(e.message); } };
  const logoutAll = async () => { if (!confirm('Log out from ALL devices (including this one)?')) return; try { await api('/auth/logout-all', { method: 'POST', body: '{}' }); localStorage.clear(); window.location.reload(); } catch (e) { toast.error(e.message); } };
  const changeEmail = async () => { try { await api('/auth/change-email', { method: 'POST', body: JSON.stringify({ newEmail: emailForm.newEmail, password: emailForm.password }) }); notify('Email updated'); onUserUpdate({ ...currentUser, email: emailForm.newEmail }); setEmailForm({ ...emailForm, password: '' }); } catch (e) { toast.error(e.message); } };

  const toggleNotifs = async (checked) => {
    if (checked) {
      if (permission === 'default') {
        const res = await Notification.requestPermission();
        setPermission(res);
        if (res !== 'granted') { toast.error('Browser blocked notifications. Enable them in browser settings.'); return; }
      } else if (permission === 'denied') {
        toast.error('Notifications are blocked. Please allow them from your browser site settings (padlock icon in address bar).');
        return;
      }
      setNotifOn(true);
      localStorage.setItem('zts_notif_pref', 'on');
      enablePush().catch(() => {});
      notify('Notifications enabled', 'You\'ll get instant alerts for leads, payments, submissions & more');
    } else {
      if (currentUser.role === 'student') return toast.info('Notifications are required for students and cannot be turned off.');
      setNotifOn(false);
      localStorage.setItem('zts_notif_pref', 'off');
      try { const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager.getSubscription(); if (sub) { await api('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); } } catch {}
      toast.info('Browser notifications turned off');
    }
  };

  const testNotif = () => {
    if (!notifOn) return toast.error('Turn on notifications first');
    if (permission !== 'granted') return toast.error('Browser permission not granted');
    enablePush().then(() => api('/notifications/test', { method: 'POST', body: '{}' })).then(() => toast.success('Test notification sent', { description: 'It arrives on every device where you turned notifications on' })).catch(e => toast.error(e.message));
  };

  const permBadge = permission === 'granted'
    ? { text: 'Browser Permission: Granted', cls: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' }
    : permission === 'denied'
    ? { text: 'Browser Permission: Blocked', cls: 'bg-red-100 text-red-700', dot: 'bg-red-500' }
    : permission === 'default'
    ? { text: 'Browser Permission: Not Asked', cls: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' }
    : { text: 'Browser: Not Supported', cls: 'bg-slate-200 text-slate-600', dot: 'bg-slate-400' };

  return (
    <div className="space-y-5">
      <div><div className="text-sm font-bold text-[#6E6F76]">Account</div><h1 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.035em] leading-tight">Profile &amp; Settings</h1></div>
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5 items-start">
      <div className="xl:col-span-2 rounded-[28px] bg-white overflow-hidden xl:sticky xl:top-6">
        <div className="h-28 bg-[#17181C] relative overflow-hidden"><span className="absolute w-64 h-64 rounded-full bg-[#EE5A28] opacity-40 blur-[40px] -right-16 -top-24" /><span className="absolute w-40 h-40 rounded-full bg-[#FFC93C] opacity-20 blur-[40px] left-6 -bottom-24" /></div>
        <div className="px-6 pb-6 -mt-10 relative">
          <div className="w-20 h-20 rounded-full bg-[#FFE7DB] text-[#B53C14] ring-4 ring-white flex items-center justify-center text-2xl font-extrabold">{initials(currentUser.name)}</div>
          <div className="mt-3 text-2xl font-extrabold tracking-tight">{currentUser.name}</div>
          <div className="text-sm text-[#5C5D64] font-semibold">{ROLE_META[currentUser.role]?.label}{currentUser.role === 'student' && currentUser.xp != null ? ` · ${currentUser.xp} XP` : ''}</div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
            {[['Email', currentUser.email], ['Phone', currentUser.phone], ['Course', currentUser.course], ['Batch', currentUser.batchName], ['Mentor', currentUser.mentorName], ['Role', ROLE_META[currentUser.role]?.label]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-[#F7F6F3] px-4 py-3 min-w-0"><div className="text-[10px] font-extrabold tracking-[0.14em] text-[#6E6F76] uppercase">{k}</div><div className="text-sm font-bold truncate">{v}</div></div>
            ))}
          </div>
          {currentUser.role === 'student' && <div className="mt-4 text-xs text-[#6E6F76]">To change your name, phone or batch, ask your counselor.</div>}
        </div>
      </div>
      <div className="xl:col-span-3 space-y-5">

      <Card className="rounded-3xl border-0 shadow-none overflow-hidden">
                <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bell className={`w-5 h-5 ${notifOn && permission === 'granted' ? 'text-orange-500 animate-pulse' : 'text-slate-400'}`} /> Browser Notifications</CardTitle>
          <CardDescription>Get instant desktop pop-ups for new leads, payments, submissions and CRM activity — even when this tab is in the background</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Toggle Row */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-[#F7F6F3]">
            <div>
              <div className="font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-orange-500" /> Enable CRM Notifications
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Turn on to receive real-time browser alerts</div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs font-bold ${notifOn ? 'text-emerald-600' : 'text-slate-400'}`}>{notifOn ? 'ON' : 'OFF'}</span>
              <Switch checked={notifOn && permission === 'granted'} onCheckedChange={toggleNotifs} className="data-[state=checked]:bg-[#1F8A5B]" />
            </div>
          </div>

          {/* Status pill */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={`${permBadge.cls} border-0 gap-1.5`}><span className={`w-1.5 h-1.5 rounded-full ${permBadge.dot} inline-block`} /> {permBadge.text}</Badge>
            {permission === 'granted' && notifOn && <Badge className="bg-orange-100 text-orange-700 border-0"><Zap className="w-3 h-3 mr-1" /> Live Alerts Active</Badge>}
          </div>

          {/* Help text based on state */}
          {permission === 'denied' && (
            <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
              <b>Browser is blocking notifications.</b> Click the padlock 🔒 in your address bar → Site settings → Notifications → Allow. Then reload this page.
            </div>
          )}
          {permission === 'default' && (
            <div className="text-xs text-slate-600 bg-slate-50 border rounded-lg p-3">Click the switch above to grant browser permission for the first time.</div>
          )}

          {/* Test Button */}
          <div className="flex items-center gap-2 pt-1">
            <Button onClick={testNotif} disabled={!notifOn || permission !== 'granted'} className="bg-[#17181C] hover:bg-[#26272C] text-white disabled:opacity-40">
              <Bell className="w-4 h-4 mr-1" /> Send Test Notification
            </Button>
            <span className="text-xs text-slate-500">Fire a demo pop-up to verify it's working</span>
          </div>

          {/* What triggers alerts */}
          <div className="text-xs text-slate-500 border-t pt-3">
            <div className="font-semibold text-slate-700 mb-2">You'll be notified for:</div>
            <div className="grid grid-cols-2 gap-1.5">
              {['New lead added', 'Lead stage moved', 'Payment received', 'Fee installment paid', 'Student added', 'Assignment submitted', 'Assignment graded', 'Expense recorded', 'New batch created', 'Lesson completed'].map(x => (
                <div key={x} className="flex items-center gap-1.5"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> {x}</div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-0 shadow-none"><CardHeader><CardTitle className="flex items-center gap-2"><Mail className="w-5 h-5 text-orange-500" /> Change Email</CardTitle></CardHeader><CardContent className="space-y-3"><Field label="New Email"><Input type="email" value={emailForm.newEmail} onChange={e => setEmailForm({...emailForm, newEmail: e.target.value})} /></Field><Field label="Current Password"><Input type="password" value={emailForm.password} onChange={e => setEmailForm({...emailForm, password: e.target.value})} /></Field><Button onClick={changeEmail} className="bg-orange-500 hover:bg-orange-600 text-white">Update</Button></CardContent></Card>
      <Card className="rounded-3xl border-0 shadow-none"><CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5 text-orange-500" /> Change Password</CardTitle></CardHeader><CardContent className="space-y-3"><Field label="Current Password"><Input type="password" value={pwForm.currentPassword} onChange={e => setPwForm({...pwForm, currentPassword: e.target.value})} /></Field><Field label="New Password"><Input type="password" value={pwForm.newPassword} onChange={e => setPwForm({...pwForm, newPassword: e.target.value})} /></Field><Field label="Confirm"><Input type="password" value={pwForm.confirm} onChange={e => setPwForm({...pwForm, confirm: e.target.value})} /></Field><Button onClick={changePw} className="bg-orange-500 hover:bg-orange-600 text-white">Update</Button><Button variant="outline" onClick={logoutAll} className="w-full mt-2 text-red-600 border-red-200 hover:bg-red-50"><LogOut className="w-4 h-4 mr-1" /> Log out from all devices</Button></CardContent></Card>
      </div>
      </div>
    </div>
  );
}

// ---------------- CERTIFICATES ----------------
async function savePdf(path, certificateName) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const res = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Download failed'); }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `Zero_To_Skill_Certificate_${String(certificateName || 'Student').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_A4.pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const downloadCertificatePdf = (cert) => savePdf(`/certificates/${cert.id}/pdf`, cert.certificateName);
// Super Admin only: the same A4 PDF for any student, before it is issued too. It does not issue the certificate.
const downloadStudentCertificatePdf = (it) => savePdf(`/certificates/student/${it.studentId}/pdf`, it.certificate?.certificateName || it.certificateName);

function certParagraph(pronoun) {
  const p = pronoun === 'she' ? 'she' : 'he';
  return [`During the course, ${p} received practical training in digital`, 'marketing, social media, seo, performance marketing, content', `strategy, branding, google ads, meta ads, and ai tools. ${p} has`, 'successfully fulfilled the course requirements and is here by', 'awarded this certificate.'];
}

function CertificatePreview({ name, pronoun, dim }) {
  const display = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean).join('  ');
  return (
    <div className={`relative w-full aspect-[841.89/595.28] rounded-2xl overflow-hidden bg-white shadow-[0_12px_40px_-12px_rgba(23,24,28,0.35)] ${dim ? 'opacity-60 grayscale' : ''}`} style={{ containerType: 'inline-size' }}>
      <img src="/certificate-preview.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
      <div className="absolute font-extrabold text-[#231F20] whitespace-nowrap leading-none" style={{ left: '8.76%', top: '43.7%', fontSize: '3.15cqw', transform: 'translateY(-0.76em)', letterSpacing: '0.01em' }}>{display || 'STUDENT NAME'}</div>
      <div className="absolute text-[#231F20] font-medium" style={{ left: '8.86%', top: '69.75%', fontSize: '1.5cqw', lineHeight: '1.96cqw', transform: 'translateY(-1.45cqw)' }}>
        {certParagraph(pronoun).map((l, i) => <div key={i} className="whitespace-nowrap">{l}</div>)}
      </div>
    </div>
  );
}

function CertCheck({ okay, label, sub }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${okay ? 'bg-[#E6F4EC] text-[#1F7A50]' : 'bg-[#FDE8E8] text-[#B42318]'}`}>
      {okay ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}{label}{sub ? <span className="font-semibold opacity-80">· {sub}</span> : null}
    </span>
  );
}

function Certificates({ currentUser }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ready');
  const [q, setQ] = useState('');
  const [batch, setBatch] = useState('all');
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);
  const isSuper = currentUser?.role === 'super_admin';
  const load = useCallback(() => { setLoading(true); api('/certificates').then(r => setItems(r.items || [])).catch(e => toast.error(e.message)).finally(() => setLoading(false)); }, []);
  useEffect(() => { load(); }, [load]);

  const issued = items.filter(i => i.certificate);
  const ready = items.filter(i => !i.certificate && i.eligible);
  const notEligible = items.filter(i => !i.certificate && !i.eligible);
  const list = (tab === 'ready' ? ready : tab === 'issued' ? issued : notEligible)
    .filter(i => batch === 'all' || i.batchName === batch)
    .filter(i => !q || `${i.name} ${i.certificateName} ${i.email || ''} ${i.batchName}`.toLowerCase().includes(q.toLowerCase()));
  const batches = [...new Set(items.map(i => i.batchName).filter(Boolean))];
  const outdated = (it) => it?.certificate && (it.certificate.certificateName !== it.certificateName || it.certificate.pronoun !== it.pronoun);

  const setCompleted = async (it, completed) => {
    setBusy(it.studentId + 'c');
    try { await api('/certificates/complete', { method: 'POST', body: JSON.stringify({ studentId: it.studentId, completed }) }); toast.success(completed ? `${it.name}: course marked completed` : `${it.name}: completion removed`); load(); }
    catch (e) { toast.error(e.message); }
    setBusy(null);
  };
  const issue = async (it, andDownload = true) => {
    setBusy(it.studentId + 'i');
    try {
      const r = await api('/certificates/issue', { method: 'POST', body: JSON.stringify({ studentId: it.studentId }) });
      notify(it.certificate ? 'Certificate re-issued' : 'Certificate issued', `${r.certificate.certificateName} · ${r.certificate.certificateNo}`);
      if (andDownload) await downloadCertificatePdf(r.certificate);
      load();
    } catch (e) { toast.error(e.message); }
    setBusy(null);
  };
  const download = async (it) => {
    setBusy(it.studentId + 'd');
    try { await (it.certificate ? downloadCertificatePdf(it.certificate) : downloadStudentCertificatePdf(it)); } catch (e) { toast.error(e.message); }
    setBusy(null);
  };
  const downloadAll = async () => {
    const targets = list.filter(i => i.certificate);
    if (!targets.length) return;
    setBusy('all');
    for (const it of targets) { try { await downloadCertificatePdf(it.certificate); await new Promise(r => setTimeout(r, 400)); } catch (e) { toast.error(`${it.name}: ${e.message}`); } }
    setBusy(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">Certificates</h1>
          <p className="text-slate-500 mt-1">Issued only when the offline course is completed and all fees are paid · A4 PDF ready for framing</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <div className="relative"><Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search student…" className="pl-10 w-56" /></div>
          <Select value={batch} onValueChange={setBatch}><SelectTrigger className="w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All batches</SelectItem>{batches.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { k: 'ready', label: 'Ready to issue', val: ready.length, tone: 'bg-[#FFE7DB] text-[#B53C14]', icon: Award },
          { k: 'issued', label: 'Issued', val: issued.length, tone: 'bg-[#E6F4EC] text-[#1F7A50]', icon: CheckCircle2 },
          { k: 'pending', label: 'Not eligible yet', val: notEligible.length, tone: 'bg-[#F2F1EE] text-[#55565C]', icon: Lock },
          { k: 'fees', label: 'Completed · fees pending', val: items.filter(i => i.courseCompleted && !i.feesPaid).length, tone: 'bg-[#FDE8E8] text-[#B42318]', icon: IndianRupee },
        ].map(c => (
          <button key={c.k} onClick={() => setTab(c.k === 'fees' ? 'pending' : c.k)} className={`text-left rounded-3xl bg-white p-5 transition border-2 ${tab === c.k ? 'border-[#17181C]' : 'border-transparent hover:-translate-y-0.5'}`}>
            <span className={`w-10 h-10 rounded-2xl flex items-center justify-center ${c.tone}`}><c.icon className="w-5 h-5" /></span>
            <div className="mt-4 text-3xl font-extrabold tracking-tight">{c.val}</div>
            <div className="text-xs font-bold text-slate-500 mt-0.5">{c.label}</div>
          </button>
        ))}
      </div>

      <div className="rounded-[28px] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 md:px-6 border-b border-[#F2F1EE]">
          <div className="inline-flex flex-wrap rounded-full bg-[#F2F1EE] p-1">
            {[['ready', `Ready to issue (${ready.length})`], ['issued', `Issued (${issued.length})`], ['pending', `Not eligible (${notEligible.length})`]].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`px-4 h-9 rounded-full text-sm font-bold transition ${tab === k ? 'bg-[#17181C] text-white' : 'text-slate-500 hover:text-[#17181C]'}`}>{l}</button>
            ))}
          </div>
          {tab === 'issued' && list.length > 0 && <Button variant="outline" disabled={busy === 'all'} onClick={downloadAll}><Download className="w-4 h-4" /> {busy === 'all' ? 'Downloading…' : `Download all (${list.length})`}</Button>}
        </div>

        {loading ? <div className="p-10 text-center text-slate-400 text-sm">Loading certificates…</div> : list.length === 0 ? (
          <div className="p-12 text-center">
            <Award className="w-10 h-10 mx-auto text-slate-300" />
            <div className="mt-3 font-extrabold">{tab === 'ready' ? 'No one is ready yet' : tab === 'issued' ? 'No certificates issued yet' : 'Everyone is eligible'}</div>
            <div className="text-sm text-slate-500 mt-1">{tab === 'ready' ? 'Students appear here once their course is marked completed and all fees are paid.' : tab === 'issued' ? 'Issued certificates appear here with an A4 PDF download.' : 'Nice — no students are blocked.'}</div>
          </div>
        ) : (
          <div className="divide-y divide-[#F2F1EE]">
            {list.map(it => (
              <div key={it.studentId} className="p-4 md:px-6 flex flex-col lg:flex-row lg:items-center gap-4">
                <div className="flex items-center gap-3 min-w-0 lg:w-[26%]">
                  <div className="w-11 h-11 rounded-full bg-[#FFE7DB] text-[#B53C14] flex items-center justify-center text-xs font-extrabold flex-shrink-0">{initials(it.name)}</div>
                  <div className="min-w-0">
                    <div className="font-bold truncate">{it.name}</div>
                    <div className="text-xs text-slate-500 truncate">{it.batchName || 'No batch'} · {it.course}</div>
                  </div>
                </div>
                <div className="lg:w-[20%] min-w-0">
                  <div className="text-[10px] font-extrabold tracking-[0.14em] text-slate-400">ON CERTIFICATE</div>
                  <div className="font-extrabold tracking-wide truncate">{it.certificateName}</div>
                  <div className="text-xs text-slate-500">Pronoun: <span className="font-bold capitalize text-[#17181C]">{it.pronoun}</span></div>
                </div>
                <div className="flex flex-wrap gap-1.5 lg:flex-1">
                  <CertCheck okay={it.courseCompleted} label={it.courseCompleted ? 'Course completed' : 'Course not completed'} />
                  <CertCheck okay={it.feesPaid} label={it.feesPaid ? 'Fees fully paid' : 'Fees pending'} sub={!it.feesPaid ? (it.totalFee > 0 ? formatINR(it.pending) : 'no fee plan') : null} />
                  {it.certificate && <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold bg-[#17181C] text-white"><Award className="w-3.5 h-3.5" />{it.certificate.certificateNo} · {String(it.certificate.issuedAt).slice(0, 10)}</span>}
                  {outdated(it) && <span className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold bg-[#FFF3C4] text-[#7A5A00]">Name changed · re-issue</span>}
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {!it.certificate && (
                    it.courseCompleted
                      ? <Button size="sm" variant="ghost" disabled={busy === it.studentId + 'c'} onClick={() => setCompleted(it, false)} className="text-slate-500"><RotateCcw className="w-3.5 h-3.5" /> Undo</Button>
                      : <Button size="sm" variant="outline" disabled={busy === it.studentId + 'c'} onClick={() => setCompleted(it, true)}><CheckCircle2 className="w-3.5 h-3.5" /> Mark course completed</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setPreview(it)}><Eye className="w-3.5 h-3.5" /> Preview</Button>
                  {!it.certificate && <Button size="sm" disabled={!it.eligible || busy === it.studentId + 'i'} onClick={() => issue(it)} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white" title={it.eligible ? '' : 'Needs course completed + all fees paid'}><Award className="w-3.5 h-3.5" /> {busy === it.studentId + 'i' ? 'Issuing…' : 'Issue & download A4 PDF'}</Button>}
                  {it.certificate && <Button size="sm" disabled={busy === it.studentId + 'd'} onClick={() => download(it)} className="bg-[#17181C] text-white"><Download className="w-3.5 h-3.5" /> {busy === it.studentId + 'd' ? 'Preparing…' : 'Download A4 PDF'}</Button>}
                  {!it.certificate && isSuper && <Button size="sm" variant="outline" disabled={busy === it.studentId + 'd'} onClick={() => download(it)} title="Super Admin download. It does not issue the certificate."><Download className="w-3.5 h-3.5" /> {busy === it.studentId + 'd' ? 'Preparing…' : 'Download A4 PDF'}</Button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader><DialogTitle>{preview?.certificate ? 'Issued certificate' : 'Certificate preview'}</DialogTitle><DialogDescription>{preview?.certificate ? `${preview.certificate.certificateNo} · issued by ${preview.certificate.issuedByName || '—'}` : 'This is how the certificate will look. Name and he/she come from the student profile (edit under Students).'}</DialogDescription></DialogHeader>
          {preview && <CertificatePreview name={preview.certificate?.certificateName || preview.certificateName} pronoun={preview.certificate?.pronoun || preview.pronoun} />}
          {outdated(preview) && <div className="rounded-2xl bg-[#FFF3C4] text-[#7A5A00] text-sm font-semibold p-3">The student profile now says <b>{preview.certificateName}</b> ({preview.pronoun}). Re-issue to update the certificate.</div>}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPreview(null)}>Close</Button>
            {outdated(preview) && <Button variant="outline" onClick={async () => { await issue(preview, false); setPreview(null); }}><RotateCcw className="w-4 h-4" /> Re-issue</Button>}
            {preview?.certificate && <Button onClick={() => download(preview)} className="bg-[#17181C] text-white"><Download className="w-4 h-4" /> Download A4 PDF</Button>}
            {preview && !preview.certificate && isSuper && <Button variant="outline" disabled={busy === preview.studentId + 'd'} onClick={() => download(preview)} title="Super Admin download. It does not issue the certificate."><Download className="w-4 h-4" /> {busy === preview.studentId + 'd' ? 'Preparing…' : 'Download A4 PDF'}</Button>}
            {preview && !preview.certificate && preview.eligible && <Button onClick={async () => { await issue(preview); setPreview(null); }} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white"><Award className="w-4 h-4" /> Issue & download</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MyCertificate() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/certificates/my').then(r => setSt(r.status)).catch(e => toast.error(e.message)); }, []);
  if (!st) return <div className="py-24 text-center text-slate-400 text-sm">Loading your certificate…</div>;
  const cert = st.certificate;
  const steps = [
    { ok: st.courseCompleted, label: 'Complete the offline course', sub: st.courseCompleted ? 'Marked completed by your institute' : 'Your institute marks this when you finish the course' },
    { ok: st.feesPaid, label: 'Pay all fees', sub: st.feesPaid ? 'All installments paid' : (st.totalFee ? `${formatINR(st.pending)} still pending` : 'No fee plan found yet') },
    { ok: !!cert, label: 'Certificate issued', sub: cert ? `Issued on ${String(cert.issuedAt).slice(0, 10)}` : 'Admin or counselor issues it once both steps are done' },
  ];
  const download = async () => { setBusy(true); try { await downloadCertificatePdf(cert); } catch (e) { toast.error(e.message); } setBusy(false); };
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">My Certificate</h1>
        <p className="text-slate-500 mt-1">{st.course || 'Your course'}{st.batchName ? ` · ${st.batchName}` : ''}</p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="xl:col-span-3 rounded-[28px] bg-white p-5 md:p-6">
          <div className="relative">
            <CertificatePreview name={cert?.certificateName || st.certificateName} pronoun={cert?.pronoun || st.pronoun} dim={!cert} />
            {!cert && <div className="absolute inset-0 flex items-center justify-center"><span className="flex items-center gap-2 rounded-full bg-[#17181C] text-white text-sm font-extrabold px-5 py-3 shadow-xl"><Lock className="w-4 h-4" /> Locked until issued</span></div>}
          </div>
          {cert && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div><div className="text-[10px] font-extrabold tracking-[0.14em] text-slate-400">CERTIFICATE NO.</div><div className="font-extrabold">{cert.certificateNo}</div></div>
              <Button onClick={download} disabled={busy} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white h-11 px-6"><Download className="w-4 h-4" /> {busy ? 'Preparing…' : 'Download A4 PDF'}</Button>
            </div>
          )}
        </div>
        <div className="xl:col-span-2 space-y-4">
          <div className={`rounded-[28px] p-6 ${cert ? 'bg-[#17181C] text-white' : 'bg-white'}`}>
            <div className={`text-[11px] font-extrabold tracking-[0.18em] ${cert ? 'text-[#FF9A73]' : 'text-slate-400'}`}>{cert ? 'CONGRATULATIONS' : 'HOW TO UNLOCK'}</div>
            <div className="text-xl font-extrabold tracking-tight mt-1.5">{cert ? `Well done, ${String(st.name || '').split(' ')[0]}! Your certificate is ready.` : 'Two steps to your certificate'}</div>
            <div className={`text-sm mt-1.5 ${cert ? 'text-[#A9AAB1]' : 'text-slate-500'}`}>{cert ? 'Download the high-quality A4 PDF — perfect for printing and framing.' : 'Certificates are issued only after the offline course is completed and every fee is paid.'}</div>
          </div>
          <div className="rounded-[28px] bg-white p-6 space-y-4">
            {steps.map((x, i) => (
              <div key={i} className="flex gap-3">
                <span className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${x.ok ? 'bg-[#1F8A5B] text-white' : 'bg-[#F2F1EE] text-slate-400'}`}>{x.ok ? <CheckCircle2 className="w-4 h-4" /> : <span className="text-sm font-extrabold">{i + 1}</span>}</span>
                <div><div className={`font-bold ${x.ok ? '' : 'text-slate-700'}`}>{x.label}</div><div className="text-xs text-slate-500 mt-0.5">{x.sub}</div></div>
              </div>
            ))}
            <div className="pt-3 border-t border-[#F2F1EE] text-xs text-slate-500">Name on certificate: <b className="text-[#17181C] tracking-wide">{st.certificateName}</b>. Spelling wrong? Ask your counselor to update it.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- NOTIFICATIONS (bell + web push) ----------------
const urlB64ToUint8 = (b64) => { const pad = '='.repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))); };
const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);

// Registers the service worker and saves this device's push subscription on the server
async function enablePush({ ask = false } = {}) {
  if (!pushSupported()) return 'unsupported';
  let perm = Notification.permission;
  if (perm === 'default' && ask) perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm;
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { publicKey } = await api('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (sub && localStorage.getItem('zts_vapid') && localStorage.getItem('zts_vapid') !== publicKey) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(publicKey) });
  localStorage.setItem('zts_vapid', publicKey);
  await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  return 'granted';
}

const NOTIF_META = {
  assignment: { icon: ClipboardList, tone: 'bg-[#FFF3C4] text-[#7A5A00]' },
  submission: { icon: Upload, tone: 'bg-[#E3ECFF] text-[#2A4BB8]' },
  grade: { icon: Trophy, tone: 'bg-[#E6F4EC] text-[#1F7A50]' },
  post: { icon: MessageSquare, tone: 'bg-[#FFE7DB] text-[#B53C14]' },
  comment: { icon: MessageCircle, tone: 'bg-[#EFE7FF] text-[#5B35B5]' },
  lesson: { icon: PlayCircle, tone: 'bg-[#FFE7DB] text-[#B53C14]' },
  fee: { icon: IndianRupee, tone: 'bg-[#FDE8E8] text-[#B42318]' },
  certificate: { icon: Award, tone: 'bg-[#E6F4EC] text-[#1F7A50]' },
  info: { icon: Bell, tone: 'bg-[#F2F1EE] text-[#17181C]' },
};
const timeAgo = (iso) => { const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000)); if (s < 60) return 'just now'; const m = Math.round(s / 60); if (m < 60) return `${m}m ago`; const h = Math.round(m / 60); if (h < 24) return `${h}h ago`; const d = Math.round(h / 24); return d < 7 ? `${d}d ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

function NotificationCenter({ user, goTo }) {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
  const seen = useRef(null);
  const isStudent = user.role === 'student';

  const load = useCallback(async () => {
    try {
      const r = await api('/notifications?limit=40');
      setItems(r.items || []); setUnread(r.unread || 0);
      // Pop a toast for anything new since the last check (the app is open)
      const ids = new Set((r.items || []).map(n => n.id));
      if (seen.current) {
        const fresh = (r.items || []).filter(n => !n.read && !seen.current.has(n.id)).slice(0, 3);
        for (const n of fresh) toast(n.title, { description: n.body, action: { label: 'Open', onClick: () => goTo(n.page) } });
      }
      seen.current = ids;
      if ('setAppBadge' in navigator) { try { r.unread ? navigator.setAppBadge(r.unread) : navigator.clearAppBadge(); } catch {} }
    } catch {}
  }, [goTo]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    const onMsg = (e) => { if (e.data?.type === 'zts-push') load(); if (e.data?.type === 'zts-open' && e.data.page) goTo(e.data.page); };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    // Already allowed → make sure this device is subscribed
    if (pushSupported() && Notification.permission === 'granted') enablePush().catch(() => {});
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); navigator.serviceWorker?.removeEventListener('message', onMsg); };
  }, [user.id]);

  const turnOn = async () => {
    if (isIOS() && !isStandalone()) return toast.info('On iPhone: tap Share → "Add to Home Screen", open Zero to Skill from the home screen, then turn on notifications.', { duration: 9000 });
    try { const p = await enablePush({ ask: true }); setPerm(p); if (p === 'granted') { notifyToast('Notifications are on ✅'); api('/notifications/test', { method: 'POST', body: '{}' }).then(load).catch(() => {}); } else if (p === 'denied') toast.error('Notifications are blocked. Click the 🔒 lock icon next to the website address → Notifications → Allow, then reload.', { duration: 10000 }); }
    catch (e) { toast.error(e.message || 'Could not turn on notifications'); }
  };
  const notifyToast = (t) => toast.success(t);
  const markAll = async () => { try { await api('/notifications/read', { method: 'POST', body: JSON.stringify({ all: true }) }); setItems(xs => xs.map(n => ({ ...n, read: true }))); setUnread(0); } catch {} };
  const openItem = async (n) => {
    setOpen(false); goTo(n.page || 'dashboard');
    if (!n.read) { setItems(xs => xs.map(x => x.id === n.id ? { ...x, read: true } : x)); setUnread(u => Math.max(0, u - 1)); api('/notifications/read', { method: 'POST', body: JSON.stringify({ ids: [n.id] }) }).catch(() => {}); }
  };
  const needsPermission = pushSupported() ? perm !== 'granted' : (isIOS() && !isStandalone());

  return (
    <>
      {/* Students must keep notifications on — this banner stays until they allow them */}
      {isStudent && needsPermission && (
        <div className="mb-4 rounded-[22px] bg-[#17181C] text-white px-4 py-3.5 flex items-center gap-3 flex-wrap">
          <span className="w-10 h-10 rounded-2xl bg-[#EE5A28] flex items-center justify-center flex-shrink-0 animate-pulse"><Bell className="w-5 h-5" /></span>
          <span className="flex-1 min-w-[200px]"><span className="block font-extrabold">Turn on notifications (required)</span><span className="block text-xs text-[#A9AAB1]">{perm === 'denied' ? 'Notifications are blocked — click the 🔒 icon next to the website address → Notifications → Allow, then reload.' : isIOS() && !isStandalone() ? 'iPhone: tap Share → "Add to Home Screen", open the app from your home screen, then tap Turn on.' : 'Get alerts for new assignments, grades, community posts, lessons and fee reminders.'}</span></span>
          <Button onClick={turnOn} className="bg-[#EE5A28] hover:bg-[#D94A1A] text-white h-10 px-5">Turn on</Button>
        </div>
      )}
      {!isStudent && needsPermission && perm !== 'denied' && (
        <button onClick={turnOn} className="mb-4 w-full text-left rounded-[22px] bg-white px-4 py-3 flex items-center gap-3 text-sm"><Bell className="w-4 h-4 text-[#EE5A28]" /><span className="flex-1 font-bold">Turn on notifications on this device to get submissions, comments & updates instantly</span><span className="text-xs font-extrabold text-[#EE5A28]">Turn on →</span></button>
      )}

      <div className="fixed z-40 top-3 right-3 lg:top-5 lg:right-6">
        <button onClick={() => setOpen(o => !o)} aria-label="Notifications" className="relative w-11 h-11 rounded-2xl bg-white shadow-[0_8px_24px_-10px_rgba(23,24,28,0.35)] flex items-center justify-center hover:bg-[#FFF0E9] transition">
          <Bell className="w-5 h-5" />
          {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#EE5A28] text-white text-[11px] font-extrabold flex items-center justify-center ring-2 ring-[#F2F1EE]">{unread > 99 ? '99+' : unread}</span>}
        </button>
        {open && <>
          <div className="fixed inset-0 z-[-1]" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-[min(92vw,400px)] max-h-[75vh] rounded-[24px] bg-white shadow-[0_24px_60px_-20px_rgba(23,24,28,0.45)] border border-black/[0.04] flex flex-col overflow-hidden">
            <div className="px-4 pt-4 pb-3 flex items-center justify-between border-b border-[#F2F1EE]">
              <div><div className="font-extrabold text-[17px] tracking-tight">Notifications</div><div className="text-xs text-[#6E6F76] font-semibold">{unread ? `${unread} unread` : 'All caught up'}</div></div>
              {unread > 0 && <button onClick={markAll} className="text-xs font-extrabold text-[#EE5A28]">Mark all read</button>}
            </div>
            <div className="overflow-y-auto zts-scroll flex-1">
              {items.map(n => { const m = NOTIF_META[n.type] || NOTIF_META.info; return (
                <button key={n.id} onClick={() => openItem(n)} className={`w-full text-left flex gap-3 px-4 py-3 border-b border-[#F7F6F3] hover:bg-[#FFF8F4] ${n.read ? '' : 'bg-[#FFFBF8]'}`}>
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${m.tone}`}><m.icon className="w-4 h-4" /></span>
                  <span className="flex-1 min-w-0"><span className={`block text-sm leading-snug ${n.read ? 'font-semibold text-[#3B3D45]' : 'font-extrabold'}`}>{n.title}</span>{n.body && <span className="block text-xs text-[#6E6F76] mt-0.5 line-clamp-2">{n.body}</span>}<span className="block text-[11px] text-[#84858C] mt-1 font-bold">{timeAgo(n.createdAt)}</span></span>
                  {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-[#EE5A28] mt-1.5 flex-shrink-0" />}
                </button>
              ); })}
              {!items.length && <div className="py-12 text-center text-sm text-[#84858C]"><Bell className="w-8 h-8 mx-auto mb-2 opacity-40" />No notifications yet</div>}
            </div>
            {needsPermission && <button onClick={turnOn} className="px-4 py-3 text-xs font-extrabold text-white bg-[#17181C] text-center">🔔 Turn on phone / desktop notifications</button>}
          </div>
        </>}
      </div>
    </>
  );
}

// ---------------- APP ----------------
// Every section has its own address (lms.zerotoskill.in/certificates …), so refresh, Back and shared links open the same section.
const PAGE_TITLES = { dashboard: 'Dashboard', admissions: 'Admission CRM', students: 'Students', fees: 'Fees & Finance', payments: 'Payment History', faculty: 'Faculty', batches: 'Batches', courses: 'Courses', lms: 'LMS', assignments: 'Assignments', users: 'User Management', roles: 'Roles & Permissions', community: 'Community', certificates: 'Certificates', settings: 'Settings' };
const pagePath = (k) => (k === 'dashboard' ? '/' : `/${k}`);
const pageFromPath = () => {
  if (typeof window === 'undefined') return 'dashboard';
  const s = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  return PAGE_TITLES[s] ? s : 'dashboard';
};

function App() {
  const [user, setUser] = useState(null);
  const [active, setActiveState] = useState('dashboard');
  const setActive = useCallback((k, replace = false) => {
    setActiveState(k);
    if (typeof window === 'undefined') return;
    const url = pagePath(k);
    if (window.location.pathname !== url || window.location.search) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
  }, []);
  useEffect(() => {
    setActiveState(pageFromPath());
    const onPop = () => setActiveState(pageFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { document.title = `${PAGE_TITLES[active] || 'Dashboard'} · Zero to Skill CRM`; }, [active, user?.id]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const t = localStorage.getItem('token');
    if (t) api('/auth/me').then(r => { setUser(r.user); requestNotifPermission(); }).catch(() => localStorage.clear()).finally(() => setBooting(false));
    else setBooting(false);
    const c = typeof window !== 'undefined' ? localStorage.getItem('sidebar-collapsed') : null;
    if (c === '1') setCollapsed(true);
  }, []);
  useEffect(() => { if (typeof window !== 'undefined') localStorage.setItem('sidebar-collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  // Opened from a notification: /?page=assignments
  useEffect(() => { if (!user) return; const pg = new URLSearchParams(window.location.search).get('page'); if (pg) { if (PAGE_TITLES[pg] && canOpen(user, pg)) setActive(pg, true); else window.history.replaceState(null, '', pagePath(pageFromPath())); } }, [user?.id]);

  useEffect(() => {
    if (user && !canOpen(user, active)) {
      const first = ['dashboard', 'admissions', 'students', 'fees', 'batches', 'lms', 'assignments', 'certificates', 'community', 'settings'].find(k => canOpen(user, k));
      if (first) setActive(first, true);
    }
  }, [user]);
  const logout = () => { localStorage.clear(); setUser(null); setActive('dashboard', true); };
  if (booting) return <div className="min-h-screen flex items-center justify-center bg-[#F2F1EE]"><div className="flex items-center gap-3 text-sm font-bold text-[#5C5D64]"><span className="w-2.5 h-2.5 rounded-full bg-[#EE5A28] animate-pulse" />Loading Zero to Skill…</div></div>;
  if (!user) return <LoginScreen onLogin={setUser} />;

  return (
    <div className="min-h-screen bg-[#F2F1EE] text-[#17181C]">
      <div className="flex">
        <Sidebar user={user} active={active} setActive={setActive} onLogout={logout} open={sidebarOpen} setOpen={setSidebarOpen} collapsed={collapsed} setCollapsed={setCollapsed} />
        <main className="flex-1 min-w-0">
          <header className="lg:hidden sticky top-0 z-20 bg-[#F2F1EE]/90 backdrop-blur px-4 py-3 flex items-center justify-between">
            <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="w-10 h-10 rounded-xl bg-white flex items-center justify-center"><Menu className="w-5 h-5" /></button>
            <div className="flex items-center gap-2 font-extrabold tracking-tight"><Image src="/logo.png" alt="" width={28} height={28} className="rounded-lg" />Zero to Skill</div>
            <div className="w-10" />
          </header>
          <div className="p-4 md:p-6 lg:p-8 lg:pl-6 lg:pr-20 max-w-[1500px]">
            <NotificationCenter user={user} goTo={setActive} />
            {!canOpen(user, active) && <div className="text-center py-24 text-slate-500"><Lock className="w-10 h-10 mx-auto mb-3 text-slate-300" />You do not have access to this section.</div>}
            {canOpen(user, active) && <>
            {active === 'dashboard' && <Dashboard user={user} goTo={setActive} />}
            {active === 'admissions' && <Admissions currentUser={user} />}
            {active === 'students' && <Students currentUser={user} />}
            {active === 'fees' && (can(user, 'finance.view') || can(user, 'finance.collect') ? <Fees currentUser={user} /> : <MyFees />)}
            {active === 'payments' && <PaymentHistory currentUser={user} />}
            {active === 'faculty' && <Faculty currentUser={user} />}
            {active === 'batches' && <Batches currentUser={user} />}
            {active === 'courses' && <Courses currentUser={user} />}
            {active === 'lms' && <LMS currentUser={user} />}
            {active === 'assignments' && <Assignments currentUser={user} />}
            {active === 'users' && <UserManagement currentUser={user} />}
            {active === 'roles' && <RolesPermissions />}
            {active === 'community' && <Community currentUser={user} />}
            {active === 'certificates' && (can(user, 'certificates.issue') ? <Certificates currentUser={user} /> : <MyCertificate />)}
            {active === 'settings' && <SettingsPage currentUser={user} onUserUpdate={setUser} />}
            </>}
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
