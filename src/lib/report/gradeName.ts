/** 등급 이름 끝의 "(v1)"은 화면에서만 뗀다 — 임시 값이라는 안내는 방어 등급 화면에 남는다. */
export const gradeName = (label: string) => label.replace(/ \(v\d+\)$/, "");
