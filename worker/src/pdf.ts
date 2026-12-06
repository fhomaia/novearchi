import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { type Answers } from '../../src/briefing/questions';
import { formatAnswer, labelFor } from '../../src/briefing/answers';
import { visibleChapters } from '../../src/briefing/visibility';
import logoPng from '../../src/assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';

// A4 in points
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 56;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;

const BLUE = rgb(0x2c / 255, 0x36 / 255, 0x96 / 255);
const ORANGE = rgb(0xc2 / 255, 0x41 / 255, 0x0c / 255);
const INK = rgb(0x39 / 255, 0x35 / 255, 0x36 / 255);
const MUTED = rgb(0.55, 0.53, 0.53);
const RULE = rgb(0.85, 0.84, 0.84);

/** Briefing answers laid out as a printable A4 PDF, chapter by chapter (only what was asked) */
export async function briefingPdf(
  answers: Answers,
  submittedAt: Date,
  hidden: readonly string[] = [],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const nome = String(answers.nome ?? '').trim();
  pdf.setTitle(`Briefing ${nome}`);
  pdf.setAuthor('Nove Arquitetura');

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(logoPng);

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;

  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  };
  const ensure = (height: number) => {
    if (y - height < MARGIN) newPage();
  };
  const write = (text: string, font: PDFFont, size: number, color = INK, lineGap = 4) => {
    for (const line of wrap(winAnsi(text, font), font, size, CONTENT_WIDTH)) {
      ensure(size + lineGap);
      y -= size;
      page.drawText(line, { x: MARGIN, y, size, font, color });
      y -= lineGap;
    }
  };

  // Header: logo, client name, date and contact
  const logoHeight = 64;
  const logoWidth = (logo.width / logo.height) * logoHeight;
  page.drawImage(logo, { x: MARGIN, y: y - logoHeight, width: logoWidth, height: logoHeight });
  y -= logoHeight + 28;

  write('BRIEFING DE PROJETO', bold, 10, ORANGE);
  y -= 4;
  write(nome || 'Cliente', bold, 24, BLUE, 6);
  write(
    `Enviado em ${submittedAt.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'long',
      timeStyle: 'short',
    })}`,
    regular,
    10,
    MUTED,
  );
  // Contact is not among the questions (the office registers it with the link)
  const contact = [answers.telefone, answers.email].map((v) => String(v ?? '').trim()).filter(Boolean);
  if (contact.length) write(contact.join('  ·  '), regular, 10, INK);
  y -= 18;

  const firstName = nome.split(/\s+/)[0] ?? '';
  visibleChapters(hidden).forEach((chapter, ci) => {
    ensure(60);
    y -= 10;
    write(`${ci + 1}. ${chapter.title.toUpperCase()}`, bold, 12, BLUE);
    page.drawLine({
      start: { x: MARGIN, y: y - 2 },
      end: { x: PAGE.width - MARGIN, y: y - 2 },
      thickness: 1,
      color: RULE,
    });
    y -= 14;

    for (const q of chapter.questions) {
      const answer = formatAnswer(q, answers);
      // Keep the question with at least the first line of its answer
      ensure(40);
      write(labelFor(q, firstName), bold, 10, INK, 3);
      // Line breaks typed in long answers are kept
      for (const paragraph of (answer || '—').split(/\r?\n/)) {
        write(paragraph, regular, 11, answer ? INK : MUTED, 4);
      }
      y -= 10;
    }
  });

  // Page numbers
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = `${i + 1} / ${pages.length}`;
    p.drawText(label, {
      x: PAGE.width - MARGIN - regular.widthOfTextAtSize(label, 8),
      y: MARGIN / 2,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });

  return pdf.save();
}

/**
 * The standard PDF fonts only cover Latin-1 (WinAnsi): Portuguese accents are fine, but emoji
 * or other scripts a client might type would make pdf-lib throw. Emoji are dropped; any other
 * unsupported character becomes "?".
 */
function winAnsi(text: string, font: PDFFont): string {
  const supported = new Set(font.getCharacterSet());
  const cleaned = text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\t/g, ' ')
    .replace(/\p{Extended_Pictographic}[️‍\p{Emoji_Modifier}]*/gu, '')
    .replace(/ +([.,!?;:])/g, '$1');
  return [...cleaned].map((ch) => (supported.has(ch.codePointAt(0)!) ? ch : '?')).join('');
}

/** Splits text into lines that fit the width, breaking words that are longer than a line */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/ +/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    // A single word wider than the page (a long URL, say) is cut where it overflows
    while (!fits(line)) {
      let cut = line.length - 1;
      while (cut > 1 && !fits(line.slice(0, cut))) cut--;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  lines.push(line);
  return lines;
}
