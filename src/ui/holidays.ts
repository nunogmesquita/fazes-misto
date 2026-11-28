/** Easter Sunday (Gregorian, anonymous algorithm). Month is 1-based. */
function easter(y: number): { m: number; d: number } {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return { m: month, d: ((h + l - 7 * m + 114) % 31) + 1 };
}

const FIXED: Record<string, string> = {
  '1-1': 'Ano Novo',
  '4-25': 'Dia da Liberdade',
  '5-1': 'Dia do Trabalhador',
  '6-10': 'Dia de Portugal',
  '8-15': 'Assunção de Nossa Senhora',
  '10-5': 'Implantação da República',
  '11-1': 'Dia de Todos os Santos',
  '12-1': 'Restauração da Independência',
  '12-8': 'Imaculada Conceição',
  '12-25': 'Natal',
};

/** Name of a Portuguese national holiday on that date, or null. */
export function holidayName(year: number, month: number, day: number): string | null {
  const fixed = FIXED[`${month}-${day}`];
  if (fixed) return fixed;
  const e = easter(year);
  const date = (offset: number) => {
    const t = new Date(Date.UTC(year, e.m - 1, e.d + offset));
    return `${t.getUTCMonth() + 1}-${t.getUTCDate()}`;
  };
  const key = `${month}-${day}`;
  if (key === date(-2)) return 'Sexta-feira Santa';
  if (key === date(0)) return 'Páscoa';
  if (key === date(60)) return 'Corpo de Deus';
  return null;
}
