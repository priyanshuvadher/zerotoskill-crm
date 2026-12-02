// Server-only: renders the Zero to Skill course certificate (A4 landscape PDF)
// by writing the student's name and pronoun onto the official template.
import fs from 'fs';
import path from 'path';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const DIR = path.join(process.cwd(), 'lib', 'certificate');
let cache = null;
function assets() {
  if (!cache) {
    cache = {
      template: fs.readFileSync(path.join(DIR, 'template.pdf')),
      nameFont: fs.readFileSync(path.join(DIR, 'Archivo-Bold.ttf')),
      bodyFont: fs.readFileSync(path.join(DIR, 'Poppins-Regular.ttf')),
    };
  }
  return cache;
}

const INK = rgb(0x23 / 255, 0x1f / 255, 0x20 / 255);

export function certificateLines(pronoun) {
  const p = (pronoun || 'he').toLowerCase() === 'she' ? 'she' : 'he';
  return [
    `During the course, ${p} received practical training in digital`,
    'marketing, social media, seo, performance marketing, content',
    `strategy, branding, google ads, meta ads, and ai tools. ${p} has`,
    'successfully fulfilled the course requirements and is here by',
    'awarded this certificate.',
  ];
}

export async function renderCertificate({ name, pronoun, title }) {
  const a = assets();
  const pdf = await PDFDocument.load(a.template);
  pdf.registerFontkit(fontkit);
  const nameFont = await pdf.embedFont(a.nameFont, { subset: true });
  const bodyFont = await pdf.embedFont(a.bodyFont, { subset: true });
  const page = pdf.getPages()[0];
  const H = page.getHeight();

  const display = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean).join('  ');
  let size = 27;
  while (size > 12 && nameFont.widthOfTextAtSize(display, size) > 430) size -= 0.5;
  page.drawText(display, { x: 73.76, y: H - 260.18, size, font: nameFont, color: INK });

  certificateLines(pronoun).forEach((line, i) => {
    page.drawText(line, { x: 74.59, y: H - (415.22 + i * 16.497), size: 13, font: bodyFont, color: INK });
  });

  pdf.setTitle(title || `Zero to Skill Certificate - ${name}`);
  pdf.setAuthor('Zero to Skill');
  pdf.setCreator('Zero to Skill LMS');
  return Buffer.from(await pdf.save());
}
