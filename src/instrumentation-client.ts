// Next가 앱보다 먼저 돌리는 파일. 뒤로 가기를 적는 귀(popstate)를 라우터보다 **먼저** 달아야 한다 — 배포용 빌드의 라우터는
// popstate를 받은 그 자리에서 화면까지 바꾸고, window에 단 귀는 capture여도 단 순서대로 불린다. 늦게 달면 "밀어서 뒤로"를 모른 채 문 장면을 튼다.
import "@/lib/drill/passage";
