"""Package the same offline bot match for macOS and Windows from a Mac."""
import hashlib, plistlib, shutil, struct, subprocess, sys, tempfile, zipfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

root=Path(__file__).resolve().parents[2]
base=root/'output/desktop-release'
stage=base/'stage'
checks=base/'checks'
release=base/'release'
chain=base/'toolchain'
for p in (stage,checks,release):p.mkdir(parents=True,exist_ok=True)
icns=root/'tools/bot-desktop/MapControl.icns'
def run(*args,work=stage):
    subprocess.run(args,cwd=work,check=True)
def runtime():
    return [chain/'dotnet/dotnet', chain/'roslyn/tasks/netcore/bincore/csc.dll','-nologo','-noconfig','-nostdlib+','-optimize+','-deterministic+']
def windows():
    # WebView2 is pinned to the same SDK as tools/desktop/build.ps1.
    sdk=chain/'webview2.nupkg'
    assert hashlib.sha256(sdk.read_bytes()).hexdigest()=='ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74'
    refs=chain/'refs/build/.NETFramework/v4.8'
    packages=['lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll',
              'runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt']
    with zipfile.ZipFile(sdk) as z:
        for name in packages:(stage/Path(name).name).write_bytes(z.read(name))
    # Reuse the game's compass. Windows accepts PNG images inside an ICO.
    with tempfile.TemporaryDirectory(dir=stage) as tmp:
        imgs=Path(tmp)/'MapControl.iconset'
        run('iconutil','-c','iconset',icns,'-o',imgs)
        sizes=[16,32,64,128,256]
        directory=struct.pack('<HHH',0,1,len(sizes))
        body=b''
        for size in sizes:
            icon=imgs/('icon_32x32@2x.png' if size==64 else f'icon_{size}x{size}.png')
            raw=icon.read_bytes()
            assert raw[:4]==b'\x89PNG' and struct.unpack('>II',raw[16:24])==(size,size)
            directory+=struct.pack('<BBBBHHII',size%256,size%256,0,0,1,32,len(raw),6+16*len(sizes)+len(body))
            body+=raw
        (stage/'MapControl.ico').write_bytes(directory+body)
    desktop=root/'tools/desktop'
    manifest=(desktop/'app.manifest').read_text(encoding='utf-8-sig').replace('name="VenetsSevera"','name="MapControl"')
    (stage/'map.manifest').write_text(manifest,encoding='utf-8')
    asm=['mscorlib','System','System.Core','System.Drawing','System.Windows.Forms']
    arguments=['-target:winexe','-platform:x64','-define:BOT_ONLY','-win32icon:MapControl.ico','-win32manifest:map.manifest',
               *['-r:'+str(refs/(lib+'.dll')) for lib in asm],*['-r:'+Path(n).name for n in packages[:2]],
               *['-resource:'+Path(n).name+','+Path(n).name for n in packages],
               '-resource:game.gz,game.gz','-out:MapControl.exe',desktop/'GameWindow.cs']
    run(*runtime(),*arguments)
    exe=stage/'MapControl.exe'
    run('file',exe)
    shutil.copyfile(exe,release/'MapControl-Windows-x64.exe')

def mac(smoke=False):
    dest=checks if smoke else stage
    app=dest/('MapControl Test.app' if smoke else 'Контроль карты.app')
    with tempfile.TemporaryDirectory(dir=dest) as work:
        folder=Path(work)/app.name
        content=folder/'Contents'
        binary=content/'MacOS/MapControl'
        res=content/'Resources'
        binary.parent.mkdir(parents=True)
        res.mkdir()
        info=plistlib.loads((root/'tools/macos/Info.plist').read_bytes())
        info.update(CFBundleExecutable='MapControl',CFBundleName='Контроль карты',CFBundleDisplayName='Контроль карты',
                    CFBundleIdentifier='ru.venetssevera.mapcontrol'+('.smoke' if smoke else ''),
                    CFBundleShortVersionString='1.0.0',CFBundleVersion='1',CFBundleIconFile='MapControl.icns')
        del info['NSLocalNetworkUsageDescription'],info['NSAppTransportSecurity']
        (content/'Info.plist').write_bytes(plistlib.dumps(info))
        run('plutil','-lint',content/'Info.plist')
        shutil.copyfile(icns,res/'MapControl.icns')
        shutil.copyfile(stage/'index.html',res/'Контроль карты.html')
        def build(arch):
            output=Path(work)/arch
            flags=['-D','SMOKE',root/'tools/bot-desktop/Smoke.swift'] if smoke else []
            run('swiftc','-target',arch+'-apple-macosx14.0','-parse-as-library','-swift-version','5',
                '-O','-D','BOT_ONLY',root/'tools/macos/Game.swift',*flags,'-o',output)
            return output
        with ThreadPoolExecutor(max_workers=2) as pool:
            parts=list(pool.map(build,['arm64','x86_64'] if not smoke else ['arm64']))
        if smoke: shutil.copy2(parts[0],binary)
        else:
            run('lipo','-create',*parts,'-output',binary)
            run('lipo',binary,'-verify_arch','x86_64','arm64')
        run('codesign','--force','--sign','-',folder)
        run('codesign','--verify','--deep','--strict','--all-architectures',folder)
        if app.exists():
            assert not app.is_symlink() and plistlib.loads((app/'Contents/Info.plist').read_bytes())['CFBundleIdentifier']==info['CFBundleIdentifier']
            app.rename(Path(work)/'old.app')
        folder.rename(app)
    if smoke:return
    zip_path=release/'MapControl-macOS-universal.zip'
    run('ditto','-c','-k','--keepParent','--norsrc',app,zip_path)
    with tempfile.TemporaryDirectory(dir=checks) as dst:
        run('ditto','-x','-k',zip_path,dst)
        extracted=Path(dst)/app.name
        run('codesign','--verify','--deep','--strict','--all-architectures',extracted)
        run('lipo','-archs',extracted/'Contents/MacOS/MapControl')
        assert (extracted/'Contents/Resources/Контроль карты.html').read_bytes()==(stage/'index.html').read_bytes()
        print('Unzipped macOS client verified',flush=True)

if __name__=='__main__':
    for op in sys.argv[1:] or ['windows','mac']:
        {'mac':mac,'windows':windows,'smoke':lambda:mac(True)}[op]()
