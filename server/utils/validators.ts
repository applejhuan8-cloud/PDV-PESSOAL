export function normalizeDocumentDigits(value?: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, '');
  return digits.length > 0 ? digits : null;
}

export function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(cpf[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  return remainder === Number(cpf[10]);
}

export function isValidCnpj(raw: string): boolean {
  const cnpj = raw.replace(/\D/g, '');
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(cnpj[i]) * weights1[i];
  }
  let mod = sum % 11;
  const digit1 = mod < 2 ? 0 : 11 - mod;
  if (digit1 !== Number(cnpj[12])) return false;

  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  sum = 0;
  for (let i = 0; i < 13; i += 1) {
    sum += Number(cnpj[i]) * weights2[i];
  }
  mod = sum % 11;
  const digit2 = mod < 2 ? 0 : 11 - mod;
  return digit2 === Number(cnpj[13]);
}

export function formatCpfCnpj(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 11) {
    return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9, 11)}`;
  }
  if (clean.length === 14) {
    return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5, 8)}/${clean.slice(8, 12)}-${clean.slice(12, 14)}`;
  }
  return digits.trim();
}

export function validateCustomerDocument(
  rawDoc?: string | null,
  personType?: 'pf' | 'pj'
): { valid: boolean; normalized: string | null; formatted: string | null; error?: string } {
  const digits = normalizeDocumentDigits(rawDoc);
  if (!digits) {
    return { valid: true, normalized: null, formatted: null };
  }

  if (personType === 'pf') {
    if (!isValidCpf(digits)) {
      return {
        valid: false,
        normalized: digits,
        formatted: null,
        error: 'CPF inválido. Verifique os 11 dígitos informados.',
      };
    }
    return { valid: true, normalized: digits, formatted: formatCpfCnpj(digits) };
  }

  if (personType === 'pj') {
    if (!isValidCnpj(digits)) {
      return {
        valid: false,
        normalized: digits,
        formatted: null,
        error: 'CNPJ inválido. Verifique os 14 dígitos informados.',
      };
    }
    return { valid: true, normalized: digits, formatted: formatCpfCnpj(digits) };
  }

  if (digits.length === 11) {
    if (!isValidCpf(digits)) {
      return {
        valid: false,
        normalized: digits,
        formatted: null,
        error: 'CPF inválido. Verifique os dígitos informados.',
      };
    }
    return { valid: true, normalized: digits, formatted: formatCpfCnpj(digits) };
  }

  if (digits.length === 14) {
    if (!isValidCnpj(digits)) {
      return {
        valid: false,
        normalized: digits,
        formatted: null,
        error: 'CNPJ inválido. Verifique os dígitos informados.',
      };
    }
    return { valid: true, normalized: digits, formatted: formatCpfCnpj(digits) };
  }

  return {
    valid: false,
    normalized: digits,
    formatted: null,
    error: 'Documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
  };
}

export function buildFormattedAddress(parts: {
  address?: string | null;
  addressStreet?: string | null;
  addressNumber?: string | null;
  addressComplement?: string | null;
  addressNeighborhood?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressZip?: string | null;
}): string | null {
  const streetPart = [parts.addressStreet, parts.addressNumber].filter(Boolean).join(', ');
  const lineParts = [
    streetPart || null,
    parts.addressComplement || null,
    parts.addressNeighborhood || null,
    [parts.addressCity, parts.addressState].filter(Boolean).join(' - ') || null,
    parts.addressZip ? `CEP ${parts.addressZip}` : null,
  ].filter(Boolean);

  if (lineParts.length > 0) {
    return lineParts.join(' · ');
  }
  return parts.address?.trim() || null;
}
