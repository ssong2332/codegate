// 문 회전 — 첫 화면 · 훈련 종료 · 다시 답하기가 함께 쓰는 21장과 장마다의 각도(UX D-178). 두께가 있는 문짝을 실제로 돌려 뽑은 그림이다.
// 장 사이 간격은 고르고 각도가 무게를 탄다. 간격은 장면마다 다르다: 종료 · 다시 답하기 36ms, 첫 화면 직접 끊으면 34 · 저절로 38ms.
import t0 from "@/assets/drill/turn0.webp";
import t1 from "@/assets/drill/turn1.webp";
import t2 from "@/assets/drill/turn2.webp";
import t3 from "@/assets/drill/turn3.webp";
import t4 from "@/assets/drill/turn4.webp";
import t5 from "@/assets/drill/turn5.webp";
import t6 from "@/assets/drill/turn6.webp";
import t7 from "@/assets/drill/turn7.webp";
import t8 from "@/assets/drill/turn8.webp";
import t9 from "@/assets/drill/turn9.webp";
import t10 from "@/assets/drill/turn10.webp";
import t11 from "@/assets/drill/turn11.webp";
import t12 from "@/assets/drill/turn12.webp";
import t13 from "@/assets/drill/turn13.webp";
import t14 from "@/assets/drill/turn14.webp";
import t15 from "@/assets/drill/turn15.webp";
import t16 from "@/assets/drill/turn16.webp";
import t17 from "@/assets/drill/turn17.webp";
import t18 from "@/assets/drill/turn18.webp";
import t19 from "@/assets/drill/turn19.webp";
import t20 from "@/assets/drill/turn20.webp";

export const TURN_SRC: readonly string[] = [
  t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12, t13, t14, t15, t16, t17, t18, t19, t20,
].map((image) => image.src);
export const TURN_DEG = [
  0, 0.5, 1.5, 3.7, 7.4, 12.8, 21.2, 31.4, 42.2, 54.2, 67.7, 80.5, 90.5, 99.2, 106.8, 112.6, 116.7, 120, 122.1, 123.4, 124,
] as const;
export const TURN_STEP_MS = 36;
