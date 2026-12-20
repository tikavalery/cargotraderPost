/** First two letters of the first name, then asterisks. "Valentine" becomes "Va***". */
export function anonymizeReviewerName(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  const letters = [...first].filter((char) => /\p{L}|\p{N}/u.test(char));
  const head = (letters.length >= 2 ? letters.slice(0, 2) : letters.slice(0, 1)).join('');
  return `${head || 'U'}***`;
}
