# Heami TTS worker (ASCII only: Windows PowerShell 5.1). stdin: base64(UTF-8 text) per line. stdout: base64(PCM16 16kHz mono) per line.
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Heami Desktop')
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
[Console]::Out.WriteLine('READY')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))
    $mem = New-Object System.IO.MemoryStream
    $synth.SetOutputToAudioStream($mem, $fmt)
    $synth.Speak($text)
    $synth.SetOutputToNull()
    [Console]::Out.WriteLine([Convert]::ToBase64String($mem.ToArray()))
  } catch {
    [Console]::Out.WriteLine('ERR')
  }
}
