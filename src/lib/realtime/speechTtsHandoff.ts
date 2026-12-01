// 벨이 울리는 동안 Chirp 채널 데우기(T-TTS2 Q8) — 복제 통화와 같은 넘겨받기 판정표 HO(`cloneTts.ts`)를 그대로 쓴다.
import { createCloneTtsHandoff } from "./cloneTts";
import { SpeechTtsStream, takeSentenceChunk } from "./speechTts";

export const speechTtsHandoff = createCloneTtsHandoff((url, token, h) => new SpeechTtsStream(url, token, h, takeSentenceChunk));
