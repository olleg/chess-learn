// Russian text helpers shared by the pages.

/** Pick the noun form for n: plural(5, 'позиция', 'позиции', 'позиций'). */
export function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** "сегодня" / "вчера" / "3 дня назад" for a whole number of days ago. */
export function daysAgo(n) {
  if (n <= 0) return 'сегодня';
  if (n === 1) return 'вчера';
  return `${n} ${plural(n, 'день', 'дня', 'дней')} назад`;
}
