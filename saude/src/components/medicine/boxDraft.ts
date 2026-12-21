export interface BoxDraft {
  month: string; // '01'..'12'
  year: string; // '2027'
  location: string;
  quantity: string;
  openedAt: string;
}

export function emptyBox(): BoxDraft {
  return { month: '', year: '', location: '', quantity: '', openedAt: '' };
}

export function boxToPayload(b: BoxDraft) {
  return {
    expiresOn: `${b.year}-${b.month}`,
    ...(b.location.trim() ? { location: b.location.trim() } : {}),
    ...(b.quantity !== '' ? { quantity: Number(b.quantity) } : {}),
    ...(b.openedAt ? { openedAt: b.openedAt } : {}),
  };
}

export const boxValid = (b: BoxDraft) => /^(0[1-9]|1[0-2])$/.test(b.month) && /^\d{4}$/.test(b.year);

