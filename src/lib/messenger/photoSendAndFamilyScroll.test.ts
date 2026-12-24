// §113(실기 신고 7 · 9 — 2026-10-23) — 호칭 선택 뒤 자동 스크롤 · 대화방 사진 보내기(기기 사진 · 화면 메모리만) 배선 고정.
//
// ⚠️ CRLF 체크아웃에서도 맞도록 소스는 `\r\n`→`\n`으로 정규화해 읽는다(callAudio.test.ts 관례).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

test("[§113.1] 난이도 화면 — 호칭 칸은 시트 안 · 스크롤되는 설명 밖 · 시작 버튼 바로 위라 어디로 올려도 가려지지 않는다", () => {
  const src = read("src/app/scenarios/difficulty/page.tsx");
  const sheet = src.slice(src.indexOf("<BottomSheet open="), src.indexOf("</BottomSheet>"));
  const scrollArea = sheet.indexOf("overflow-y-auto");
  const field = sheet.indexOf("data-family-address");
  assert.ok(scrollArea >= 0 && scrollArea < field && field < sheet.indexOf("<CtaPanel"), "호칭 칸이 시트의 설명과 시작 버튼 사이에 없다");
  // 이름 줄이 닫힌 뒤에 온다(스크롤되는 영역 안이면 시트 안에서 다시 가려진다) · 줄어들지 않는다.
  assert.ok(sheet.indexOf("{DIFFICULTY_LABEL[selected]}") < sheet.lastIndexOf("</div>", field), "호칭 칸이 스크롤되는 이름 줄 안에 있다");
  assert.match(sheet.slice(field), /role="radiogroup"[\s\S]*?className="flex shrink-0 /);
  // 페이지 스크롤은 판 아래 설명까지 보이는 만큼 · 방금 고른 판이 위로 밀려나지 않는 만큼만(시트 안 칸은 기준이 아니다).
  assert.match(src, /const panel = document\.querySelector<HTMLElement>\(`\[data-panel-key="\$\{selected\}"\]`\);/);
  assert.match(src, /const detail = document\.querySelector<HTMLElement>\("\[data-difficulty-detail\]"\);/);
  assert.match(src, /top: Math\.min\(overlap \+ 12, panel\.getBoundingClientRect\(\)\.top\)/);
  assert.match(src, /\}, \[selected, startError\]\);/);
});

test("[§113.2] 대화방 사진 — 기기 사진(accept image/*) · objectURL만 · 서버엔 photo 사실만 · 화면을 떠나면 revoke · 안내 문구 0", () => {
  const src = read("src/components/MessengerChatRoom.tsx");
  assert.match(src, /type="file"\s*accept="image\/\*"/);
  assert.match(src, /const url = URL\.createObjectURL\(file\);/);
  // §128(6) — URL은 세션 보관소(`sessionPhotos.ts`)에 두고 다른 세션 · 훈련 종료에서 정리한다(대화방 언마운트 때 revoke하지 않는다).
  assert.match(src, /sessionPhotoStore\(sessionId\)\.all\.push\(url\);/);
  assert.match(read("src/lib/messenger/sessionPhotos.ts"), /for \(const url of store\.all\) revoke\(url\);/);
  // §121.7 — 통화 중 대화방이면 `duringCall`이 더 붙는다(사진은 여전히 사실만 · 글자 0).
  assert.match(src, /userText: photoUrl \? "" : text,\n\s*\.\.\.\(photoUrl \? \{ photo: true \} : \{\}\),/);
  // ⛔ 업로드 경로 0 — Storage · FormData · 파일 내용 읽기가 이 화면에 없다.
  assert.equal(/firebase\/storage|uploadBytes|FormData|FileReader|readAsDataURL|arrayBuffer\(\)/.test(src), false);
  assert.match(src, /aria-label="사진 보내기"/);
  // 사진 말풍선(카톡형 · 문자형 둘 다).
  assert.equal((src.match(/<PhotoBubble url=\{message\.photoUrl \?\? photoUrls\[message\.turnIndex\]\} \/>/g) ?? []).length, 2);
  // 안내 문구(저장하지 않습니다 · 모의 등) 0.
  assert.equal(/저장하지 않|업로드하지 않|실제 사진은/.test(src), false);
});
