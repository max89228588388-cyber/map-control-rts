"""Fetch verified tools for the Windows x64 build on a Mac with Apple Silicon."""
from pathlib import Path
import hashlib, subprocess, zipfile

parent=Path(__file__).resolve().parents[2]/'output/desktop-release/toolchain'
parent.mkdir(parents=True,exist_ok=True)
def fetch(name,url,digest):
    target=parent/name
    check=hashlib.sha512 if len(digest)==128 else hashlib.sha256
    if not target.exists() or check(target.read_bytes()).hexdigest()!=digest:
        temp=target.with_suffix('.part')
        subprocess.run(['curl','-fsSL','--retry','2','--max-time','200','--proto','=https',url,'-o',temp],check=True)
        if check(temp.read_bytes()).hexdigest()!=digest:
            raise RuntimeError('Checksum mismatch in '+name)
        temp.replace(target)
    print('Verified',name)
    return target

base='https://api.nuget.org/v3-flatcontainer/'
def nuget(name,package,version,digest,prefix=''):
    path=fetch(name+'.nupkg',base+package+'/'+version+'/'+package+'.'+version+'.nupkg',digest)
    if prefix:
        with zipfile.ZipFile(path) as z:
            for member in z.namelist():
                if member.startswith(prefix) and not member.endswith('/'):
                    z.extract(member,parent/name)

runtime=fetch('runtime.tar.gz','https://dotnetcli.blob.core.windows.net/dotnet/Runtime/8.0.34/dotnet-runtime-8.0.34-osx-arm64.tar.gz',
    '7f0eef5544daafc6e7674f86b2ac5291f59f1a060e5540c74be5f7fe8e76654297e8164e6cdc98e0c7a6bb76d9577578ec5452667077515380e5d45d9214d9d1')
(parent/'dotnet').mkdir(exist_ok=True)
subprocess.run(['tar','xzf',runtime,'-C',parent/'dotnet'],check=True)
nuget('webview2','microsoft.web.webview2','1.0.2903.40',
    'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74')
nuget('refs','microsoft.netframework.referenceassemblies.net48','1.0.3',
    '8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2','build/.NETFramework/v4.8/')
nuget('roslyn','microsoft.net.compilers.toolset','4.12.0',
    'fe24ef31a6ffcb7c49383d2fd362763dee291ad9b9d98cc0c19ef80203b99ebc','tasks/netcore/bincore/')
