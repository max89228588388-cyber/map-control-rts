"""Package the full game for macOS and Windows on a Mac after npm run duel:build."""
import gzip, hashlib, mmap, plistlib, shutil, struct, subprocess, sys, tempfile, zipfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

root=Path(__file__).resolve().parents[2]
base=root/'output/desktop-release'
stage=base/'stage'
checks=base/'checks'
release=base/'release'
game=root/'output/Контроль карты'
html=game/'Контроль карты.html'
chain=base/'toolchain'
for p in (stage,checks,release):p.mkdir(parents=True,exist_ok=True)
icns=root/'tools/bot-desktop/MapControl.icns'
def run(*args,work=stage):
    subprocess.run(args,cwd=work,check=True)
def runtime():
    return [chain/'dotnet/dotnet', chain/'roslyn/tasks/netcore/bincore/csc.dll','-nologo','-noconfig','-nostdlib+','-optimize+','-deterministic+']
def windows():
    with (stage/'game.gz').open('wb') as out, gzip.GzipFile(fileobj=out,mode='wb',compresslevel=5,mtime=0) as dest, html.open('rb') as src:
        shutil.copyfileobj(src,dest)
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
    manifest=(desktop/'app.manifest').read_text(encoding='utf-8-sig')
    (stage/'map.manifest').write_text(manifest,encoding='utf-8')
    asm=['mscorlib','System','System.Core','System.Drawing','System.Windows.Forms']
    arguments=['-target:winexe','-platform:x64','-win32icon:MapControl.ico','-win32manifest:map.manifest',
               *['-r:'+str(refs/(lib+'.dll')) for lib in asm],*['-r:'+Path(n).name for n in packages[:2]],
               *['-resource:'+Path(n).name+','+Path(n).name for n in packages],
               '-resource:game.gz,game.gz','-out:MapControl.exe',desktop/'GameWindow.cs']
    run(*runtime(),*arguments)
    exe=stage/'MapControl.exe'
    run('file',exe)
    shutil.copyfile(exe,release/'MapControl-Windows-x64.exe')

    with exe.open('rb') as f,mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as image,(stage/'game.gz').open('rb') as packed:
        assert image[:2]==b'MZ' and image.find('Пики и порох'.encode('utf-16le'))>0
        start=image.find(packed.read(32768))
        assert start>0
        image.seek(start)
        packed.seek(0)
        while True:
            chunk=packed.read(1024*1024)
            if not chunk: break
            assert image.read(len(chunk))==chunk
        with gzip.open(stage/'game.gz','rb') as payload,html.open('rb') as source:
            while True:
                block=source.read(1024*1024)
                assert payload.read(1024*1024)==block
                if not block: break
    print('Windows x64 embedded game verified',flush=True)

def node_runtime(work,arch):
    # Pin the two official Node.js distributions for the local multiplayer server.
    version='v22.20.0'
    name=f'node-{version}-darwin-{arch}'
    digests={'arm64':'cc04a76a09f79290194c0646f48fec40354d88969bec467789a5d55dd097f949',
             'x64':'00df9c5df3e4ec6848c26b70fb47bf96492f342f4bed6b17f12d99b3a45eeecc'}
    chain.mkdir(exist_ok=True)
    archive=chain/(name+'.tar.gz')
    if not archive.exists():
        run('curl','--proto','=https','-fLsS','--retry','2','--max-time','200',
            f'https://nodejs.org/dist/{version}/{archive.name}','-o',archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=digests[arch]:
        raise RuntimeError('Checksum mismatch for '+archive.name)
    run('tar','-xzf',archive,name+'/bin/node',name+'/LICENSE',work=work)
    return work/name

def mac():
    app=stage/'Пики и порох.app'
    with tempfile.TemporaryDirectory(dir=stage) as tmp:
        work=Path(tmp)
        folder=work/app.name
        content=folder/'Contents'
        tools=root/'tools/macos'
        res=content/'Resources'
        bin_dir=content/'MacOS'
        bin_dir.mkdir(parents=True)
        res.mkdir()
        shutil.copyfile(tools/'Info.plist',content/'Info.plist')
        run('plutil','-lint',content/'Info.plist')
        shutil.copyfile(icns,res/'Venets.icns')
        for name in ['Контроль карты.html','server.mjs','Как играть.txt']:
            shutil.copyfile(game/name,res/name)
        def build(arch):
            output=work/arch
            run('swiftc','-target',arch+'-apple-macosx14.0','-parse-as-library','-swift-version','5',
                '-O',tools/'Game.swift',tools/'Duel.swift','-o',output)
            return output
        with ThreadPoolExecutor(max_workers=2) as pool:
            parts=list(pool.map(build,['arm64','x86_64']))
            runtimes=list(pool.map(lambda arch:node_runtime(work,arch),['arm64','x64']))
        shutil.copyfile(runtimes[0]/'LICENSE',res/'Node-LICENSE.txt')
        run('lipo','-create',*parts,'-output',bin_dir/'VenetsSevera')
        run('lipo','-create',*[n/'bin/node' for n in runtimes],'-output',bin_dir/'node')
        run('codesign','--force','--sign','-',bin_dir/'node')
        run('codesign','--force','--sign','-',folder)
        run('codesign','--verify','--deep','--strict','--all-architectures',folder)
        if app.exists():
            info=plistlib.loads((content/'Info.plist').read_bytes())
            assert not app.is_symlink() and plistlib.loads((app/'Contents/Info.plist').read_bytes())['CFBundleIdentifier']==info['CFBundleIdentifier']
            app.rename(work/'old.app')
        folder.rename(app)
    zip_path=release/'MapControl-macOS-universal.zip'
    run('ditto','-c','-k','--keepParent','--norsrc',app,zip_path)
    with tempfile.TemporaryDirectory(dir=checks) as dst:
        run('ditto','-x','-k',zip_path,dst)
        extracted=Path(dst)/app.name
        run('codesign','--verify','--deep','--strict','--all-architectures',extracted)
        for name in ['VenetsSevera','node']:
            run('lipo',extracted/'Contents/MacOS'/name,'-verify_arch','arm64','x86_64')
        run(extracted/'Contents/MacOS/node','--version')
        for name in ['Контроль карты.html','server.mjs','Как играть.txt']:
            run('cmp',extracted/'Contents/Resources'/name,game/name)
        print('Unzipped macOS client verified',flush=True)

if __name__=='__main__':
    for op in sys.argv[1:] or ['windows','mac']:
        {'mac':mac,'windows':windows}[op]()
