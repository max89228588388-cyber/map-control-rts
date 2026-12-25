using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Security.Cryptography;

// Validate the shipped Windows executable on either platform without loading code.
class InspectBuild {
  static void Check(bool ok,string message) { if (!ok) throw new InvalidDataException(message); }
  static void Main(string[] args) {
    using var input=File.OpenRead(args[0]);
    using var pe=new PEReader(input);
    var headers=pe.PEHeaders;
    Check(headers.CoffHeader.Machine==Machine.Amd64 && headers.PEHeader.Subsystem==Subsystem.WindowsGui,"x64 GUI");
    Check(headers.CorHeader.EntryPointTokenOrRelativeVirtualAddress!=0,"No entry point");
    var md=pe.GetMetadataReader();
    var refs=md.AssemblyReferences.Select(h=>md.GetString(md.GetAssemblyReference(h).Name)).ToArray();
    Check(refs.Contains("Microsoft.Web.WebView2.WinForms") && refs.Contains("Microsoft.Web.WebView2.Core"),"WebView2 bindings");
    var dir=headers.CorHeader.ResourcesDirectory;
    var block=pe.GetSectionData(dir.RelativeVirtualAddress);
    var wanted=new[]{"Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","WebView2Loader.dll","game.gz","NOTICE.txt","LICENSE.txt"};
    Check(md.ManifestResources.Count==wanted.Length,"Unexpected resource count");
    foreach(var handle in md.ManifestResources) {
      var res=md.GetManifestResource(handle);
      var name=md.GetString(res.Name);
      Check(wanted.Contains(name),"Unexpected resource: "+name);
      var r=block.GetReader((int)res.Offset,dir.Size-(int)res.Offset);
      var data=r.ReadBytes(r.ReadInt32());
      Check(data.SequenceEqual(File.ReadAllBytes(Path.Combine(args[1],name))),name);
      if(name=="game.gz") {
        using var doc=new GZipStream(new MemoryStream(data),CompressionMode.Decompress);
        var actual=SHA256.HashData(doc);
        var expected=SHA256.HashData(File.ReadAllBytes(Path.Combine(args[1],"index.html")));
        Check(actual.SequenceEqual(expected),"Embedded HTML hash");
        Console.WriteLine("Offline SHA-256 "+Convert.ToHexString(actual));
      }
      Console.WriteLine("Verified "+name);
    }
    Console.WriteLine("PASS x64 GUI");
  }
}
