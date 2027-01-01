/** For comparing what people type: no capitals, accents, curly apostrophes or spaces around. */
export const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").trim().toLowerCase();
