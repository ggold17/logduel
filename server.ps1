# LogDuel launcher. Serves index.html on this PC only and relays two addresses to Warcraft Logs.
$port = 8787
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$site = 'https://forever.warcraftlogs.com'
if ($env:LOGDUEL_TEST_SITE) { $site = $env:LOGDUEL_TEST_SITE }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
try { [Net.ServicePointManager]::Expect100Continue = $false } catch {}
if (-not (Test-Path -LiteralPath (Join-Path $here 'index.html'))) {
  Write-Host 'index.html is missing. Right-click LogDuel.zip, choose Extract All, then start LogDuel from the extracted folder.' -ForegroundColor Yellow
  return
}
$url = "http://localhost:$port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() } catch {
  Write-Host "Port $port is already in use. If LogDuel is already open in another window, just go to $url" -ForegroundColor Yellow
  if (-not $env:LOGDUEL_NO_BROWSER) { Start-Process $url }
  return
}
Write-Host "LogDuel is running at $url"
Write-Host 'Leave this window open while you use it. Close it to stop.'
if (-not $env:LOGDUEL_NO_BROWSER) { Start-Process $url }

function Send($res, $code, $type, [byte[]]$bytes) {
  $res.StatusCode = $code
  $res.ContentType = $type
  $res.Headers.Add('Cache-Control', 'no-store')
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function ReadAll($stream) {
  $m = New-Object IO.MemoryStream
  $stream.CopyTo($m)
  return ,$m.ToArray()
}
$allowed = @('/oauth/token', '/api/v2/user')

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    $path = $req.Url.AbsolutePath
    if ($path -eq '/wcl/ping') {
      Send $res 200 'text/plain' ([Text.Encoding]::UTF8.GetBytes('LogDuel launcher 2, PowerShell ' + $PSVersionTable.PSVersion))
    } elseif ($path.StartsWith('/wcl/')) {
      $target = $path.Substring(4)
      $origin = $req.Headers['Origin']
      if ($req.HttpMethod -ne 'POST' -or $allowed -notcontains $target -or ($origin -and $origin -ne $url.TrimEnd('/'))) {
        Send $res 403 'text/plain' ([Text.Encoding]::UTF8.GetBytes('Not allowed'))
      } else {
        $body = ReadAll $req.InputStream
        $out = [Net.HttpWebRequest]::Create($site + $target)
        $out.Method = 'POST'
        $out.ContentType = $req.ContentType
        $out.Accept = 'application/json'
        $out.UserAgent = 'LogDuel/1.0'
        $out.Timeout = 60000
        $out.AutomaticDecompression = [Net.DecompressionMethods]::GZip -bor [Net.DecompressionMethods]::Deflate
        if ($req.Headers['Authorization']) { $out.Headers['Authorization'] = $req.Headers['Authorization'] }
        $out.ContentLength = $body.Length
        $s = $out.GetRequestStream(); $s.Write($body, 0, $body.Length); $s.Close()
        $answer = $null
        try { $answer = $out.GetResponse() } catch {
          $e = $_.Exception
          while ($e -and -not ($e -is [Net.WebException])) { $e = $e.InnerException }
          if ($e -and $e.Response) { $answer = $e.Response } else { throw }
        }
        $data = ReadAll $answer.GetResponseStream()
        Send $res ([int]$answer.StatusCode) $answer.ContentType $data
        $answer.Close()
      }
    } elseif ($path -eq '/' -or $path -eq '/index.html') {
      Send $res 200 'text/html; charset=utf-8' ([IO.File]::ReadAllBytes((Join-Path $here 'index.html')))
    } else {
      Send $res 404 'text/plain' ([Text.Encoding]::UTF8.GetBytes('Not found'))
    }
  } catch {
    Write-Host ('Problem: ' + $_.Exception.Message) -ForegroundColor Yellow
    try { Send $res 502 'text/plain' ([Text.Encoding]::UTF8.GetBytes('Could not reach Warcraft Logs')) } catch {}
  } finally {
    try { $res.Close() } catch {}
  }
}
