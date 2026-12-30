/** First sentence or clause, cut between words. */
export function prTitle(summary: string): string {
  const one = summary.replace(/[\r\n@`]/g, ' ').replace(/\s+/g, ' ').trim().split(/(?<=\.)\s|, (?:so|which|because|causing)\b/)[0]!.replace(/\.$/, '');
  return `fix: ${one.length <= 80 ? one : one.slice(0, 80).replace(/\s+\S*$/, '') + '…'}`;
}
