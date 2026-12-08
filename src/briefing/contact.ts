// Shared by the office email (worker) and the admin area

/** wa.me link for a Brazilian phone typed in any format, or null when it doesn't look like one */
export function whatsappLink(phone: string): string | null {
  let digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 && digits.length <= 13 ? `https://wa.me/${digits}` : null;
}

/** How the form and the invite call the client: what the office typed for it, or the first name */
export const callName = (nome: string, saudacao = '') => saudacao.trim() || (nome.trim().split(/\s+/)[0] ?? '');
