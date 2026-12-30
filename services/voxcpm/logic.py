# GPU · 모델 없이 시험하는 순수 로직: 녹음에서 참조 고르기 · 숫자를 한글로 · 합성 앞머리 자르기.
import re
from difflib import SequenceMatcher

import numpy as np

# src/app/onboarding/record/tone.ts BLOCKS와 같은 순서 · 같은 글(cloneTts.test.ts가 대조). 녹음마다 앞 · 가운데 · 끝 4개씩 중 하나를 읽는다.
BLOCKS = [
    [
        "오늘은 생각보다 하루가 금방 지나간 것 같아.",
        "아침에 조금 늦게 일어나서 정신없이 나왔거든.",
        "그래도 점심은 맛있게 먹었어. 너는 뭐 먹었어?",
    ],
    [
        "어제는 집에 가자마자 그대로 잠들었어.",
        "요새 일이 좀 많아서 그런지 피곤하더라고.",
        "너는 요즘 어때? 잠은 잘 자고 있어?",
    ],
    [
        "방금 산책하고 들어왔는데 바람이 시원하더라.",
        "오랜만에 좀 걸었더니 기분이 한결 나아졌어.",
        "너도 같이 걸었으면 좋았을 텐데, 아쉽다.",
    ],
    [
        "오늘 아침에는 알람 소리를 못 들을 뻔했어.",
        "겨우 일어나서 머리도 제대로 못 말리고 나갔지.",
        "그런데 다행히 버스가 바로 와서 살았어.",
    ],
    [
        "요즘 날씨가 꽤 쌀쌀해졌더라. 옷 따뜻하게 입고 다녀.",
        "이번 주말에 시간 되면 같이 밥이나 먹을까?",
        "아, 그리고 지난번에 말한 거 있잖아. 그거 생각해 봤어?",
    ],
    [
        "아까 하늘 보니까 비가 올 것 같더라.",
        "나갈 때 우산 하나 챙겨서 가는 게 좋겠어.",
        "그리고 저번에 빌려 간 책은 다 읽었어?",
    ],
    [
        "요즘 새로 생긴 가게가 괜찮다고 하던데.",
        "주말에 사람 없을 때 같이 가 볼까?",
        "너 단 거 좋아하니까 마음에 들 거야.",
    ],
    [
        "감기 걸렸다더니 목소리는 좀 괜찮아졌어?",
        "따뜻한 물 자주 마시고 일찍 자야 해.",
        "괜히 무리하다가 더 오래 고생한다.",
    ],
    [
        "나는 천천히 정해도 괜찮아. 편할 때 알려 줘.",
        "세 시쯤 끝날 것 같으니까, 끝나면 바로 연락할게.",
        "응, 알겠어. 그럼 이따 보자.",
    ],
    [
        "이번에는 네가 먹고 싶은 걸로 정해.",
        "나는 뭐든 잘 먹으니까 신경 쓰지 말고.",
        "그래, 그럼 도착하면 문자 하나 남겨.",
    ],
    [
        "오늘은 내가 좀 늦게 들어갈 것 같아.",
        "저녁은 기다리지 말고 먼저 챙겨 먹어.",
        "알았지? 집에 가서 다시 얘기하자.",
    ],
    [
        "사진 찍은 거 있으면 나중에 보여 줘.",
        "어떤 곳인지 궁금해서 계속 생각나더라.",
        "좋아, 그럼 다음에 만나서 천천히 듣자.",
    ],
]
REF_MIN_SEC, REF_MAX_SEC, REF_MATCH = 6.0, 18.0, 0.87  # 0.87 = 3줄 중 1줄을 다르게 읽으면 떨어진다(약 0.8)


def _norm(text):
    return re.sub(r"[^0-9A-Za-z가-힣]", "", text)


def pick_ref(words, blocks=BLOCKS):
    """words = [(시작초, 끝초, 낱말)]. 묶음 하나의 3줄(안 되면 이어진 2줄)을 읽은 구간을 고른다 — 앞 묶음부터. 없으면 None.
    반환 {line, start, end, next(다음 낱말 시작 | None), text(대본 원문)}."""
    for count in (3, 2):
        for n, first in ((n, first) for n, block in enumerate(blocks) for first in range(len(block) - count + 1)):
            lines = blocks[n][first:first + count]
            target = _norm("".join(lines))
            match = SequenceMatcher(autojunk=False)
            match.set_seq2(target)
            best = None
            for i in range(len(words)):
                said = ""
                for j in range(i, len(words)):
                    said += _norm(words[j][2])
                    dur = words[j][1] - words[i][0]
                    if dur > REF_MAX_SEC:
                        break
                    if dur < REF_MIN_SEC:
                        continue
                    match.set_seq1(said)
                    r = match.ratio()
                    if best is None or r > best[0]:
                        best = (r, i, j)
            if best and best[0] >= REF_MATCH:
                _r, i, j = best
                return {"line": n * 3 + first, "start": words[i][0], "end": words[j][1],
                        "next": words[j + 1][0] if j + 1 < len(words) else None, "text": " ".join(lines)}
    return None


def cut_bounds(x, sr, start, end, nxt):
    """참조를 자를 초. 끝은 다음 소리가 섞이지 않게 뒤 0.35초(다음 낱말 전) 안의 가장 조용한 20ms."""
    n = int(sr * .02)
    lo = max(0, int((end - .05) * sr))
    hi = int(min(end + .35, nxt if nxt is not None else end + .35) * sr)
    spots = range(lo, max(lo + 1, min(hi, len(x) - n)), n)
    quiet = min(spots, key=lambda k: float((x[k:k + n].astype(float) ** 2).mean()) if k < len(x) else 0.0)
    return max(0.0, start - .1), min(len(x) / sr, quiet / sr + .02)


# ── 숫자 → 한글 ── VoxCPM2는 아라비아 숫자를 틀리게 읽는다(2026-12-29 시험: 금액 · 전화번호)
_D = "영일이삼사오육칠팔구"
_HOURS = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "열한", "열두"]
_NATIVE = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"]
_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"]


def _digits(s):
    return "".join("공" if c == "0" else _D[int(c)] for c in s)


def _sino(n):
    if n == 0:
        return "영"
    groups, out = ["", "만", "억", "조"], ""
    for g in range(3, -1, -1):
        part = n // 10000 ** g % 10000
        if not part:
            continue
        s = "".join(("" if d == 1 and u else _D[d]) + u
                    for d, u in ((part // 1000, "천"), (part // 100 % 10, "백"), (part // 10 % 10, "십"), (part % 10, "")) if d)
        out += ("" if g == 1 and part == 1 else s) + groups[g]
    return out


def _native(n):
    if not 0 < n < 100:
        return _sino(n)
    if n == 20:
        return "스무"
    return _TENS[n // 10] + _NATIVE[n % 10]


def _number(m):
    raw, rest = m.group(0), m.string[m.end():]
    if "." in raw:
        whole, frac = raw.replace(",", "").split(".", 1)
        return _sino(int(whole)) + " 점 " + "".join(_D[int(c)] for c in frac)
    s = raw.replace(",", "")
    if len(s) > 16 or (len(s) > 1 and s[0] == "0") or (len(s) >= 7 and "," not in raw and not re.match(r"\s*(원|명|건)", rest)):
        return _digits(s)
    n = int(s)
    after = rest.lstrip()
    if after.startswith("월") and n in (6, 10):
        return {6: "유", 10: "시"}[n]
    if re.match(r"시(?!간)", after) and n <= 12:
        return _HOURS[n] or "영"
    if re.match(r"(시간|개(?!월)|명|살|장|군데|마디|번(만|이나|째| 더))", after):
        return _native(n)
    return _sino(n)


def spoken(text):
    text = re.sub(r"\d+(?:-\d+)+", lambda m: ", ".join(_digits(p) for p in m.group(0).split("-")), text)
    # 신고 · 상담 번호는 수량이 아니라 한 자리씩 읽는다
    text = re.sub(r"(?<![\d,.])(?:112|118|119|182|1301|1332)(?![\d,.]|\s*(?:원|만|억|명|개|호))", lambda m: _digits(m.group(0)), text)
    text = text.replace("%", "퍼센트")
    return re.sub(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?", _number, text)


# ── 앞머리 자르기 ── 맨 앞의 짧은 잡음(≤0.22초, 뒤에 0.3초 이상 조용)과 무음을 버린다.
def _runs(a, sr):
    n = int(sr * .02)
    runs = []
    for k in range(len(a) // n):
        if np.sqrt((a[k * n:(k + 1) * n].astype(float) ** 2).mean()) > 250:
            if runs and k - runs[-1][1] < 9:
                runs[-1][1] = k + 1
            else:
                runs.append([k, k + 1])
    return runs, n


def cut_point(a, sr):
    runs, n = _runs(a, sr)
    if not runs:
        return 0
    s, e = runs[0]
    if len(runs) > 1 and s < 5 and e - s <= 11 and runs[1][0] - e >= 15 and runs[1][0] * .02 <= 1.5:
        s = runs[1][0]
    return max(0, s - 2) * n


class Trim:
    """스트리밍 자르기 — 자를 곳이 정해질 때까지만 모았다가 그 뒤는 그대로 흘린다. 결과는 cut_point(전체)와 같다."""

    def __init__(self, sr):
        self.sr, self.buf, self.open = sr, np.zeros(0, np.int16), False

    def feed(self, a):
        if self.open:
            return a
        self.buf = np.concatenate([self.buf, a])
        runs, _ = _runs(self.buf, self.sr)
        decided = bool(runs) and (runs[0][0] >= 5 or runs[0][1] - runs[0][0] > 11 or len(runs) > 1)
        # 1.6초 = 건너뛸 수 있는 가장 늦은 말 시작(1.5초) + 여유
        return self.finish() if decided or len(self.buf) >= int(1.6 * self.sr) and runs else a[:0]

    def finish(self):
        if self.open:
            return self.buf[:0]
        self.open = True
        out, self.buf = self.buf[cut_point(self.buf, self.sr):], self.buf[:0]
        return out
