#Requires -Version 5.1
param(
    [switch]$Smoke,
    [switch]$ProbeHost
)
$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath $PSScriptRoot).Parent.Parent.FullName
$stage = Join-Path $PSScriptRoot 'build'
$portable = Join-Path $stage 'portable'
New-Item -ItemType Directory -Force -Path $stage,$portable | Out-Null
$version = '1.0.2903.40'
$digest = 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
$package = Join-Path $stage 'webview2.nupkg'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$document = Join-Path $root 'dist\index.html'
if($ProbeHost) {
    $Smoke=$true
    $document=Join-Path $stage 'probe.html'
    '<!doctype html><meta charset="utf-8"><title>Pikes and Powder host test</title><body data-host-probe></body>' | Set-Content -LiteralPath $document -Encoding UTF8
}
if(-not (Test-Path -LiteralPath $document)) { throw "Missing $document" }
if(-not (Test-Path -LiteralPath $package)) {
    & curl.exe -fsSL --retry 2 --max-time 90 "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -o $package
    if($LASTEXITCODE -ne 0) { throw 'Unable to retrieve the Microsoft WebView2 SDK' }
}
if((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $digest) { throw 'WebView2 package digest mismatch' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[System.IO.Compression.ZipFile]::OpenRead($package)
try {
    foreach ($entryName in @('lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt')) {
        $entry=$archive.GetEntry($entryName)
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $stage $entry.Name),$true)
    }
} finally { $archive.Dispose() }

Push-Location -LiteralPath $stage
try {
    $source=[System.IO.File]::OpenRead($document)
    $packed=[System.IO.File]::Create((Join-Path $stage 'game.gz'))
    $zip=[System.IO.Compression.GZipStream]::new($packed,[System.IO.Compression.CompressionLevel]::Optimal)
    try { $source.CopyTo($zip) } finally { $zip.Dispose(); $source.Dispose() }

    & $compiler /nologo /target:exe /r:System.Drawing.dll /out:IconMaker.exe '..\IconMaker.cs'
    if($LASTEXITCODE -ne 0) { throw 'Icon compilation failed' }
    & '.\IconMaker.exe' (Join-Path $stage 'Compass.ico')
    if($LASTEXITCODE -ne 0) { throw 'Icon generation failed' }
    $arguments=@('/nologo','/target:winexe','/platform:x64','/optimize+','/win32icon:Compass.ico','/win32manifest:..\app.manifest',
        '/r:System.dll','/r:System.Core.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll',
        '/r:Microsoft.Web.WebView2.Core.dll','/r:Microsoft.Web.WebView2.WinForms.dll',
        '/resource:Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll',
        '/resource:Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll',
        '/resource:WebView2Loader.dll,WebView2Loader.dll','/resource:LICENSE.txt,LICENSE.txt','/resource:NOTICE.txt,NOTICE.txt',
        '/resource:game.gz,game.gz','/out:portable\VenetsSevera.exe','..\GameWindow.cs')
    & $compiler @arguments
    if($LASTEXITCODE -ne 0) { throw 'Host compilation failed' }
} finally { Pop-Location }

$exe=Join-Path $portable 'VenetsSevera.exe'
if($Smoke) {
    $test=Start-Process -FilePath $exe -ArgumentList '--smoke' -WindowStyle Hidden -WorkingDirectory $portable -PassThru
    if(-not $test.WaitForExit(70000)) { throw 'Desktop smoke test timed out' }
    $log=Join-Path $portable 'Smoke\smoke.txt'
    $status=Get-Content -LiteralPath $log -Raw -Encoding UTF8
    Write-Output $status
    if($test.ExitCode -ne 0 -or $status -notmatch 'PASS') { throw 'Desktop smoke test failed' }
}
if(-not $ProbeHost) {
    $release=Join-Path $root 'Пики и порох.exe'
    Copy-Item -LiteralPath $exe -Destination $release -Force
    Get-Item -LiteralPath $release | Select-Object FullName,Length
}
