# 실행: python -m unittest discover -s services/voxcpm   (GPU · 모델 · 네트워크 0)
import unittest

import numpy as np

from logic import BLOCKS, Trim, cut_bounds, cut_point, pick_ref, spoken


def words(lines, per=0.5, gap=1.0):
    out, t = [], 1.0
    for line in lines:
        for w in line.split():
            out.append((t, t + per - .05, w))
            t += per
        t += gap
    return out


class PickTest(unittest.TestCase):
    def test_every_block_is_recognised(self):
        # 앞 · 가운데 · 끝 어느 조합을 읽어도 앞 묶음의 원문이 그대로 나온다
        for k in range(4):
            for m in range(4):
                read = BLOCKS[k] + BLOCKS[4 + m] + BLOCKS[8 + (k + m) % 4]
                r = pick_ref(words(read))
                self.assertEqual((r["line"], r["start"], r["text"]), (k * 3, 1.0, " ".join(BLOCKS[k])))
                self.assertGreater(r["next"], r["end"])
        for n, block in enumerate(BLOCKS):
            self.assertEqual(pick_ref(words(block))["text"], " ".join(block), n)

    def test_misread_opening_moves_on(self):
        r = pick_ref(words(["전혀 다른 이야기를 하고 있습니다 지금은 말이죠"] * 3 + BLOCKS[5]))
        self.assertEqual((r["line"], r["text"]), (15, " ".join(BLOCKS[5])))

    def test_nothing_read(self):
        self.assertIsNone(pick_ref(words(["하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열 " * 3])))
        self.assertIsNone(pick_ref(words(BLOCKS[0][:1])))

    def test_cut_ends_in_quiet(self):
        sr = 16000
        x = np.full(sr * 3, 3000, np.int16)
        x[int(2.1 * sr):int(2.2 * sr)] = 0
        start, end = cut_bounds(x, sr, 0.5, 2.0, 2.3)
        self.assertAlmostEqual(start, 0.4)
        self.assertTrue(2.1 <= end <= 2.2, end)


class SpokenTest(unittest.TestCase):
    def test_table(self):
        for raw, want in [
            ("보험료 324,000원이 연체", "보험료 삼십이만사천원이 연체"),
            ("150만 원", "백오십만 원"),
            ("1억 2천만 원", "일억 이천만 원"),
            ("12,500,000원", "천이백오십만원"),
            ("번호는 010-3456-7890이에요", "번호는 공일공, 삼사오육, 칠팔구공이에요"),
            ("계좌 123456789012 로", "계좌 일이삼사오육칠팔구공일이 로"),
            ("오후 3시 45분까지", "오후 세시 사십오분까지"),
            ("14시 30분", "십사시 삼십분"),
            ("6월 3일, 10월", "유월 삼일, 시월"),
            ("2개 · 20명 · 3시간 · 6개월", "두개 · 스무명 · 세시간 · 육개월"),
            ("3번만 더, 1번 창구", "세번만 더, 일번 창구"),
            ("금리 3.5%", "금리 삼 점 오퍼센트"),
            ("숫자 없는 말", "숫자 없는 말"),
            ("112에 신고, 1332로", "일일이에 신고, 일삼삼이로"),
            ("119만 원", "백십구만 원"),
        ]:
            self.assertEqual(spoken(raw), want, raw)


class TrimTest(unittest.TestCase):
    def test_stream_equals_offline(self):
        sr = 48000
        tone = lambda s: (np.sin(np.arange(int(sr * s)) * .1) * 5000).astype(np.int16)
        hush = lambda s: np.zeros(int(sr * s), np.int16)
        cases = [[tone(.14), hush(.6), tone(1)], [tone(1), hush(.5), tone(1)], [tone(.14), hush(.1), tone(1)],
                 [hush(.5), tone(1)], [tone(.14), hush(2)], [hush(2)]]
        rng = np.random.default_rng(0)
        for parts in cases:
            a = np.concatenate(parts)
            t, out, i = Trim(sr), [], 0
            while i < len(a):
                n = int(rng.integers(1, 6000))
                out.append(t.feed(a[i:i + n]))
                i += n
            out.append(t.finish())
            np.testing.assert_array_equal(np.concatenate(out), a[cut_point(a, sr):])


if __name__ == "__main__":
    unittest.main()
