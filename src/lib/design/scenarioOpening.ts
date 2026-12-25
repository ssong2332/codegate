import { firstMessageExample } from "@/lib/design/e2Layout";
import { familyAddressOptionsFor } from "@/lib/familyAddress";
import { showsCallOpening } from "@/lib/pagetoc/pageToc";

/**
 * 목록 · 유형 · 난이도 화면에 보이는 첫마디 — 카탈로그 첫 줄 그대로에서 호칭을 고르기 전 부름말만 뺀다.
 * 협박 · 부담 고지 전화는 보이지 않는다(undefined). "○○은행"은 통화 때 서버가 은행 이름으로 바꾸는 자리라 "은행"으로만 읽힌다.
 */
export function scenarioOpening(
  scenarioId: string,
  scenario: { channel?: string; preSessionBurdenNotice?: boolean; deepvoiceLines: readonly { text: string }[] },
): string | undefined {
  if (scenario.channel !== "messenger" && !showsCallOpening(scenarioId, scenario)) return undefined;
  return firstMessageExample(scenario.deepvoiceLines[0].text.replace("○○은행", "은행"), familyAddressOptionsFor(scenarioId));
}
