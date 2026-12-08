import { chapters, type Answers, type Question } from '../../src/briefing/questions';
import { formatAnswer } from '../../src/briefing/answers';
import { whatsappLink } from '../../src/briefing/contact';

// Served by the site (public/email/logo.png): email clients only show images from a URL
const LOGO_URL = 'https://www.9arquitetura.com.br/email/logo.png';

const BLUE = '#2c3696';
const ORANGE = '#c2410c';
const CREAM = '#efe8e5';
const INK = '#393536';
const MUTED = '#77706f';
const RULE = '#ece6e3';
const SOFT = '#f7f3f1';
const FONT = 'Helvetica, Arial, sans-serif';

const QUESTIONS = new Map<string, Question>(
  chapters.flatMap((chapter) => chapter.questions).map((q) => [q.id, q]),
);

/** Formatted answer of a question by id, '' when unanswered or unknown */
const answer = (answers: Answers, id: string): string => {
  const q = QUESTIONS.get(id);
  return q ? formatAnswer(q, answers) : '';
};

const startLabel = (answers: Answers): string => {
  const v = answers.inicio;
  if (typeof v !== 'number') return '';
  return v === 0 ? 'Imediato' : `Daqui a ${answer(answers, 'inicio')}`;
};

/** Name of the briefing PDF, e.g. briefing-maria-silva-2026-12-06.pdf (date in Brasília) */
export function briefingFilename(nome: string, submittedAt: Date): string {
  const day = submittedAt.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  return `briefing-${slug(nome)}-${day}.pdf`;
}

export interface EmailParts {
  subject: string;
  text: string;
  html: string;
}

/** The office notification: contact, a summary of the project and a note about the PDF */
export function briefingEmail(answers: Answers, submittedAt: Date, filename: string): EmailParts {
  const nome = String(answers.nome ?? '').trim();
  const email = String(answers.email ?? '').trim();
  const telefone = String(answers.telefone ?? '').trim();
  const sentAt = submittedAt.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const answered = [...QUESTIONS.values()].filter((q) => formatAnswer(q, answers)).length;
  const whatsapp = whatsappLink(telefone);
  const desejos = answer(answers, 'desejos');

  const contact: [string, string][] = [
    ['Telefone', telefone],
    ['E-mail', email],
    ['Prefere contato por', answer(answers, 'contato')],
    ['Melhor horário', answer(answers, 'horario')],
  ];
  const summary: [string, string][] = [
    ['Endereço', answer(answers, 'endereco')],
    ['Moradores', answer(answers, 'moradores')],
    ['Investimento', answer(answers, 'orcamento')],
    ['Início da obra', startLabel(answers)],
    ['Obra pronta em', answer(answers, 'pronta')],
    ['Estilos', answer(answers, 'estilo')],
    ['Materiais', answer(answers, 'materiais')],
  ].filter((row): row is [string, string] => !!row[1]);

  const esc = escapeHtml;
  const sectionTitle = (text: string) =>
    `<p style="margin:0 0 10px;font-size:12px;letter-spacing:2px;font-weight:bold;color:${MUTED}">${text}</p>`;

  const button = (href: string, label: string, filled: boolean) =>
    `<a href="${esc(href)}" style="display:block;padding:14px 16px;border-radius:4px;text-align:center;`
    + `font-size:15px;font-weight:bold;text-decoration:none;`
    + (filled
      ? `background:${BLUE};color:#ffffff;border:2px solid ${BLUE}`
      : `background:#ffffff;color:${BLUE};border:2px solid ${BLUE}`)
    + `">${label}</a>`;
  const buttons = [
    whatsapp && button(whatsapp, 'Chamar no WhatsApp', true),
    email && button(`mailto:${email}`, 'Responder por e-mail', !whatsapp),
  ].filter(Boolean) as string[];

  const contactCell = ([label, value]: [string, string]) =>
    `<td width="50%" valign="top" style="padding:8px 10px">`
    + `<div style="font-size:12px;color:${MUTED};margin-bottom:3px">${label}</div>`
    + `<div style="font-size:14px;font-weight:bold;color:${INK};word-break:break-word">${esc(value || '—')}</div></td>`;

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Novo briefing</title></head>
<body style="margin:0;padding:0;background:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:6px;font-family:${FONT};color:${INK}">
  <tr><td align="center" style="padding:28px 32px 20px;border-bottom:1px solid ${RULE}">
    <img src="${LOGO_URL}" alt="Nove Arquitetura" height="72" style="display:block;height:72px;width:auto;border:0">
  </td></tr>
  <tr><td style="padding:28px 32px 4px">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;font-weight:bold;color:${ORANGE}">NOVO BRIEFING</p>
    <h1 style="margin:0 0 8px;font-size:28px;line-height:1.15;color:${BLUE}">${esc(nome)}</h1>
    <p style="margin:0;font-size:14px;color:${MUTED}">Enviado em ${esc(sentAt)}</p>
  </td></tr>
  <tr><td style="padding:20px 26px 4px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      ${buttons.map((b) => `<td valign="top" style="padding:6px">${b}</td>`).join('')}
    </tr></table>
  </td></tr>
  <tr><td style="padding:20px 32px 0">
    ${sectionTitle('CONTATO')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT};border-radius:4px">
      <tr>${contactCell(contact[0])}${contactCell(contact[1])}</tr>
      <tr>${contactCell(contact[2])}${contactCell(contact[3])}</tr>
    </table>
  </td></tr>
  ${summary.length ? `<tr><td style="padding:26px 32px 0">
    ${sectionTitle('O PROJETO EM RESUMO')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
      ${summary.map(([label, value], i) => {
        const border = i < summary.length - 1 ? `border-bottom:1px solid ${RULE};` : '';
        return `<tr><td width="140" valign="top" style="padding:11px 12px 11px 0;${border}color:${MUTED}">${label}</td>`
          + `<td valign="top" style="padding:11px 0;${border}color:${INK}">${esc(value)}</td></tr>`;
      }).join('\n      ')}
    </table>
  </td></tr>` : ''}
  ${desejos ? `<tr><td style="padding:26px 32px 0">
    ${sectionTitle('O QUE MAIS DESEJA')}
    <p style="margin:0;padding-left:16px;border-left:3px solid ${ORANGE};font-size:15px;line-height:1.55;font-style:italic;white-space:pre-line">“${esc(desejos)}”</p>
  </td></tr>` : ''}
  <tr><td style="padding:26px 32px 30px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${RULE};border-radius:4px"><tr>
      <td width="40" valign="middle" style="padding:14px 0 14px 16px">
        <div style="width:40px;height:48px;line-height:48px;border-radius:3px;background:${ORANGE};color:#ffffff;font-size:11px;font-weight:bold;text-align:center">PDF</div>
      </td>
      <td valign="middle" style="padding:14px 16px">
        <div style="font-size:14px;font-weight:bold;color:${INK};word-break:break-all">${esc(filename)}</div>
        <div style="font-size:13px;color:${MUTED};margin-top:2px">Todas as ${answered} respostas, capítulo por capítulo, em anexo.</div>
      </td>
    </tr></table>
  </td></tr>
</table>
<p style="margin:20px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED};text-align:center">
  Enviado automaticamente pelo formulário de briefing em 9arquitetura.com.br${email ? '<br>Responder este e-mail escreve direto para o cliente.' : ''}
</p>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `Novo briefing: ${nome}`,
    `Enviado em ${sentAt}`,
    '',
    ...contact.map(([label, value]) => `${label}: ${value || '—'}`),
    ...(whatsapp ? [`WhatsApp: ${whatsapp}`] : []),
    '',
    ...summary.map(([label, value]) => `${label}: ${value}`),
    ...(desejos ? ['', 'O que mais deseja:', desejos] : []),
    '',
    `Todas as ${answered} respostas estão no PDF em anexo (${filename}).`,
    ...(email ? ['Responder este e-mail escreve direto para o cliente.'] : []),
  ].join('\n');

  return { subject: `Novo briefing: ${nome}`, text, html };
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function slug(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'cliente'
  );
}

/** The personal link as the client receives it by email, from the office's address; `name` as the greeting calls them */
export function inviteEmail(name: string, link: string, minutes: number): EmailParts {
  const hello = name ? `Olá, ${name}!` : 'Olá!';
  const subject = 'Briefing do seu projeto · Nove Arquitetura';
  const intro =
    'Para começarmos o seu projeto, preparamos um briefing rapidinho sobre como você vive e o que sonha para o ' +
    `espaço. Leva uns ${minutes} minutos, e as respostas ficam salvas se precisar parar no meio.`;
  const text = `${hello}\n\n${intro}\n\n${link}\n\nQualquer dúvida, é só responder este e-mail.\n\nNove Arquitetura`;
  const esc = escapeHtml;

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:6px;font-family:${FONT};color:${INK}">
  <tr><td align="center" style="padding:28px 32px 20px;border-bottom:1px solid ${RULE}">
    <img src="${LOGO_URL}" alt="Nove Arquitetura" height="72" style="display:block;height:72px;width:auto;border:0">
  </td></tr>
  <tr><td style="padding:32px 32px 8px">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;font-weight:bold;color:${ORANGE}">BRIEFING DE PROJETO</p>
    <h1 style="margin:0 0 16px;font-size:28px;line-height:1.15;color:${BLUE}">${esc(hello)}</h1>
    <p style="margin:0;font-size:16px;line-height:1.6">${esc(intro)}</p>
  </td></tr>
  <tr><td style="padding:24px 32px 8px">
    <a href="${esc(link)}" style="display:inline-block;padding:15px 28px;border-radius:4px;background:${ORANGE};color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Responder o briefing</a>
  </td></tr>
  <tr><td style="padding:16px 32px 32px">
    <p style="margin:0 0 6px;font-size:13px;color:${MUTED}">Se o botão não abrir, copie este endereço no navegador:</p>
    <p style="margin:0;font-size:13px;word-break:break-all"><a href="${esc(link)}" style="color:${BLUE}">${esc(link)}</a></p>
  </td></tr>
</table>
<p style="margin:20px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED};text-align:center">
  Qualquer dúvida, é só responder este e-mail.<br>Nove Arquitetura
</p>
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}

/**
 * A file sent to the client (the proposal), attached, from the office's address. `what` says what
 * it is ("a proposta"), `title` heads the email; the secret link opens the same file.
 */
/** The parts of the file email the office can rewrite before sending */
export interface FileEmailText {
  subject: string;
  hello: string;
  message: string;
}

/** The standard wording, offered in the admin's editor */
export function fileEmailDefaults(name: string, send: { what: string; title: string }, project: string): FileEmailText {
  return {
    subject: `${send.title} · ${project} · Nove Arquitetura`,
    hello: name ? `Olá, ${name}!` : 'Olá!',
    message:
      `Segue ${send.what} do projeto ${project}, em anexo. ` +
      'Leia com calma e conte com a gente para qualquer ajuste ou dúvida.',
  };
}

export function fileEmail(
  name: string,
  send: { what: string; title: string },
  project: string,
  link: string,
  custom?: Partial<FileEmailText>,
): EmailParts {
  const standard = fileEmailDefaults(name, send, project);
  const subject = custom?.subject?.trim() || standard.subject;
  const hello = custom?.hello?.trim() || standard.hello;
  const intro = custom?.message?.trim() || standard.message;
  const text =
    `${hello}\n\n${intro}\n\nSe preferir, abra pelo link:\n${link}\n\n` +
    'Qualquer dúvida, é só responder este e-mail.\n\nNove Arquitetura';
  const esc = escapeHtml;
  // Paragraphs at blank lines, line breaks kept inside them
  const paragraphs = intro
    .split(/\n\s*\n/)
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6">${esc(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${CREAM}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:6px;font-family:${FONT};color:${INK}">
  <tr><td align="center" style="padding:28px 32px 20px;border-bottom:1px solid ${RULE}">
    <img src="${LOGO_URL}" alt="Nove Arquitetura" height="72" style="display:block;height:72px;width:auto;border:0">
  </td></tr>
  <tr><td style="padding:32px 32px 8px">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;font-weight:bold;color:${ORANGE}">${esc(send.title.toUpperCase())}</p>
    <h1 style="margin:0 0 16px;font-size:28px;line-height:1.15;color:${BLUE}">${esc(hello)}</h1>
    ${paragraphs}
  </td></tr>
  <tr><td style="padding:10px 32px 32px">
    <a href="${esc(link)}" style="display:inline-block;padding:15px 28px;border-radius:4px;background:${ORANGE};color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Abrir ${esc(send.what.replace(/^(a|o|as|os) /, ''))}</a>
  </td></tr>
</table>
<p style="margin:20px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED};text-align:center">
  Qualquer dúvida, é só responder este e-mail.<br>Nove Arquitetura
</p>
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}
