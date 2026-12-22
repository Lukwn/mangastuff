import { describe, expect, it } from 'vitest';
import { chapterNumber, chapterReference, chapterTitle } from './chapter-label';

const chapter = (name: string, number: number) => ({ name, chapterNumber: number });

describe('chapterNumber', () => {
  it('drops the noise of the decimals', () => {
    expect(chapterNumber(chapter('', 59))).toBe('59');
    expect(chapterNumber(chapter('', 12.300000190734863))).toBe('12.3');
    expect(chapterNumber(chapter('', -1))).toBeNull();
  });
});

describe('chapterTitle', () => {
  it.each([
    ['Chapter 59', 59, ''],
    ['Capítulo 59', 59, ''],
    ['Vol.7 Ch.59: The duel', 59, 'The duel'],
    ['Ch.012.5 - Extra', 12.5, 'Extra'],
    ['59. El duelo', 59, 'El duelo'],
    ['Episode 3', 3, ''],
  ])('%s', (name, number, expected) => {
    expect(chapterTitle(chapter(name, number))).toBe(expected);
  });

  it('keeps names whose number is another one, or part of a word', () => {
    expect(chapterTitle(chapter('100 days before', 3))).toBe('100 days before');
    expect(chapterTitle(chapter('3rd anniversary', 3))).toBe('3rd anniversary');
    expect(chapterTitle(chapter('Prólogo', -1))).toBe('Prólogo');
  });
});

describe('chapterReference', () => {
  it('uses the number when there is one', () => {
    expect(chapterReference(chapter('Chapter 8', 8))).toBe('el 8');
    expect(chapterReference(chapter('Epílogo', -1))).toBe('Epílogo');
  });
});
