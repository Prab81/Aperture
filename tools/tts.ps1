# Synthesises one line of the demo script to a WAV using the Windows OneCore
# voices (WinRT), which are noticeably better than the legacy SAPI desktop set
# and — usefully for a two-host format — include a male en-GB voice.
#
#   powershell -File tools/tts.ps1 -Text "..." -Voice "Microsoft George" -Out out.wav -Rate 0
param(
  [Parameter(Mandatory=$true)][string]$Text,
  [Parameter(Mandatory=$true)][string]$Voice,
  [Parameter(Mandatory=$true)][string]$Out,
  [int]$Rate = 0
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null

# WinRT async needs a bridge into .NET tasks before PowerShell can wait on it.
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

function Await($op, $type) {
  $m = $asTaskGeneric.MakeGenericMethod($type)
  $t = $m.Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$v = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices |
     Where-Object { $_.DisplayName -eq $Voice } | Select-Object -First 1
if ($null -eq $v) { throw "Voice not found: $Voice" }
$synth.Voice = $v

# SSML gives control over rate; the raw voices run a shade fast for a pitch.
$esc = [System.Security.SecurityElement]::Escape($Text)
$pct = if ($Rate -ge 0) { "+$Rate%" } else { "$Rate%" }
$ssml = @"
<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-GB'>
<prosody rate='$pct'>$esc</prosody>
</speak>
"@

$stream = Await ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
$size = [uint32]$stream.Size
$input = $stream.GetInputStreamAt(0)
$reader = New-Object Windows.Storage.Streams.DataReader($input)
Await ($reader.LoadAsync($size)) ([uint32]) | Out-Null
$bytes = New-Object byte[] $size
$reader.ReadBytes($bytes)
[System.IO.File]::WriteAllBytes((Resolve-Path -LiteralPath (Split-Path -Parent $Out)).Path + '\' + (Split-Path -Leaf $Out), $bytes)
$synth.Dispose()
