using System;
using System.IO;
using System.Drawing;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Text;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

#if BOT_ONLY
[assembly: AssemblyTitle("Контроль карты")]
[assembly: AssemblyProduct("Контроль карты")]
[assembly: AssemblyDescription("Бой с ботом")]
#else
[assembly: AssemblyTitle("Венец Севера")]
[assembly: AssemblyProduct("Венец Севера")]
[assembly: AssemblyDescription("Летопись трёх городов")]
#endif
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Launcher {
#if BOT_ONLY
    internal const string Title="Контроль карты", Folder="MapControlRTS";
#else
    internal const string Title="Венец Севера", Folder="VenetsSevera";
#endif
    internal static string Root, Sdk, Site, Stamp;
    internal static bool Smoke;
    internal static string Report { get {return Path.Combine(Root,"smoke.txt");} }

    [STAThread]
    static void Main(string[] args) {
        Smoke=Array.IndexOf(args,"--smoke")>=0;
        Root=Smoke ? Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Smoke")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),Folder);
        try {
            Directory.CreateDirectory(Root);
            if(Smoke)File.WriteAllText(Report,"START\r\n");
            AppDomain.CurrentDomain.AssemblyResolve+=Resolve;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Sdk=Path.Combine(Root,"WebView2-1.0.2903.40-x64");
            Site=Path.Combine(Root,"Game");
            Install(Sdk,"WebView2Loader.dll",Resource("WebView2Loader.dll"));
            Install(Sdk,"LICENSE.txt",Resource("LICENSE.txt"));
            Install(Sdk,"NOTICE.txt",Resource("NOTICE.txt"));
            using(var zip=new GZipStream(new MemoryStream(Resource("game.gz")),CompressionMode.Decompress))
            using(var html=new MemoryStream()) {
                zip.CopyTo(html);
                Stamp=Install(Site,"index.html",html.ToArray());
            }
            Run();
        } catch(Exception error){Failure(error);}
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run() {
        CoreWebView2Environment.SetLoaderDllFolderPath(Sdk);
        using(var form=new GameWindow())Application.Run(form);
    }

    static Assembly Resolve(object sender,ResolveEventArgs args){
        var name=new AssemblyName(args.Name).Name;
        if(name!="Microsoft.Web.WebView2.Core"&&name!="Microsoft.Web.WebView2.WinForms")return null;
        return Assembly.Load(Resource(name+".dll"));
    }
    static byte[] Resource(string name){
        using(var s=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using(var output=new MemoryStream()){
            if(s==null)throw new FileNotFoundException(name);
            s.CopyTo(output);
            return output.ToArray();
        }
    }

    // Only the native loader, its notices and the self-contained document need
    // real files. The browser profile is kept in a separate, stable directory.
    static string Install(string folder,string name,byte[] data){
        Directory.CreateDirectory(folder);
        string dest=Path.Combine(folder,name), hash;
        using(var sha=SHA256.Create()){
            hash=BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
            if(File.Exists(dest))
                using(var existing=File.OpenRead(dest))
                    if(BitConverter.ToString(sha.ComputeHash(existing)).Replace("-","")==hash)return hash;
        }
        var tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllBytes(tmp,data);
        try {
            if(File.Exists(dest))File.Replace(tmp,dest,null);
            else File.Move(tmp,dest);
        } finally { if(File.Exists(tmp))File.Delete(tmp); }
        return hash;
    }
    internal static void Log(string text){
        if(Smoke)File.AppendAllText(Report,text+"\r\n",Encoding.UTF8);
    }
    internal static void Failure(Exception error){
        Environment.ExitCode=1;
        if(Smoke){try{Log("ERROR "+error);}catch{}return;}
        string message="Не удалось открыть игру. Проверьте, установлен ли Microsoft Edge WebView2 Runtime для Windows x64, и повторите запуск.\r\n\r\n"+error.GetBaseException().Message;
        MessageBox.Show(message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
    }
}

sealed class GameWindow:Form {
#if BOT_ONLY
    const string Host="game.mapcontrol.test";
#else
    const string Host="game.venets-severa.test";
#endif
    readonly WebView2 view;
    CoreWebView2 core;
    bool fullscreen, saving, mayClose;
    FormWindowState previousState;
    Rectangle previousBounds;
    readonly TaskCompletionSource<bool> loaded=new TaskCompletionSource<bool>();
    public GameWindow(){
        Text=Launcher.Title;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(8,19,24);
        AutoScaleMode=AutoScaleMode.None;
        MinimumSize=new Size(880,560);
        ClientSize=new Size(1366,768);
        StartPosition=FormStartPosition.CenterScreen;
        if(Launcher.Smoke){
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            Location=new Point(-23000,-23000);
            Opacity=0;
        }else WindowState=FormWindowState.Maximized;
        view=new WebView2 {Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor};
        Controls.Add(view);
    }
    protected override bool ShowWithoutActivation { get {return Launcher.Smoke;} }
    protected override async void OnShown(EventArgs args){
        base.OnShown(args);
        try {
            var profile=Path.Combine(Launcher.Root,"Profile");
            var opts=new CoreWebView2EnvironmentOptions();
            if(Launcher.Smoke)opts.AdditionalBrowserArguments="--disable-backgrounding-occluded-windows --disable-renderer-backgrounding";
            var env=await CoreWebView2Environment.CreateAsync(null,profile,opts);
            await view.EnsureCoreWebView2Async(env);
            if(IsDisposed)return;
            core=view.CoreWebView2;
            Launcher.Log("ENGINE "+env.BrowserVersionString);
            view.AllowExternalDrop=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsPinchZoomEnabled=false;
            core.Settings.IsSwipeNavigationEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            core.SetVirtualHostNameToFolderMapping(Host,Launcher.Site,CoreWebView2HostResourceAccessKind.Deny);
            core.NewWindowRequested+=delegate(object sender,CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
            core.NavigationStarting+=delegate(object sender,CoreWebView2NavigationStartingEventArgs e){
                Uri u;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out u)||u.Scheme!="https"||u.Host!=Host)e.Cancel=true;
            };
            core.NavigationCompleted+=delegate(object sender,CoreWebView2NavigationCompletedEventArgs e){
                if(!e.IsSuccess)Launcher.Log("NAV "+e.WebErrorStatus);
                loaded.TrySetResult(e.IsSuccess);
            };
            core.DownloadStarting+=SaveFile;
            core.ContainsFullScreenElementChanged+=delegate{SetFullscreen(core.ContainsFullScreenElement);};
            core.WindowCloseRequested+=delegate{BeginInvoke((Action)Close);};
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "addEventListener('keydown',e=>{if(e.code==='F11'&&!e.repeat){e.preventDefault();"+
                "(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}},true);");
            if(Launcher.Smoke){
                core.IsMuted=true;
                await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    "window.__probe=[];window.__painted=false;requestAnimationFrame(()=>window.__painted=true);"+
                    "addEventListener('error',e=>__probe.push(String(e.message)));"+
                    "addEventListener('unhandledrejection',e=>__probe.push(String(e.reason)));"+
                    "const reportError=console.error.bind(console);console.error=(...args)=>{__probe.push(args.map(String).join(' '));reportError(...args)}");
            }
            core.Navigate("https://"+Host+"/index.html?v="+Launcher.Stamp.Substring(0,16));
            if(!Launcher.Smoke)view.Focus();
            if(!await loaded.Task)throw new InvalidOperationException("Не удалось загрузить локальную страницу игры.");
            if(Launcher.Smoke)await Probe();
        } catch(Exception error) {
            if(IsDisposed)return;
            Launcher.Failure(error);
            mayClose=true;
            BeginInvoke((Action)Close);
        }
    }

    void SetFullscreen(bool enable){
        if(fullscreen==enable||Launcher.Smoke)return;
        fullscreen=enable;
        SuspendLayout();
        if(enable) {
            previousState=WindowState;
            previousBounds=previousState==FormWindowState.Normal?Bounds:RestoreBounds;
            Rectangle monitor=Screen.FromControl(this).Bounds;
            WindowState=FormWindowState.Normal;
            FormBorderStyle=FormBorderStyle.None;
            Bounds=monitor;
        } else {
            FormBorderStyle=FormBorderStyle.Sizable;
            Bounds=previousBounds;
            WindowState=previousState;
        }
        ResumeLayout(true);
        view.Focus();
    }

    // WebView2 already owns the native file chooser for <input type=file>.
    // Downloads get an explicit destination picker, including blob URLs.
    void SaveFile(object sender,CoreWebView2DownloadStartingEventArgs e){
        e.Handled=true;
        if(Launcher.Smoke){e.Cancel=true;return;}
        var deferral=e.GetDeferral();
        BeginInvoke((Action)delegate {
            try {
                using(var dialog=new SaveFileDialog()){
                    dialog.Title="Сохранить партию";
                    dialog.Filter="Сохранения игры (*.json)|*.json|Все файлы (*.*)|*.*";
                    dialog.DefaultExt="json";
                    dialog.RestoreDirectory=true;
                    dialog.FileName=Path.GetFileName(e.ResultFilePath);
                    if(dialog.ShowDialog(this)==DialogResult.OK)e.ResultFilePath=dialog.FileName;
                    else e.Cancel=true;
                }
            }catch{e.Cancel=true;}
            finally {deferral.Complete();}
        });
    }

    protected override async void OnFormClosing(FormClosingEventArgs e) {
        if(!mayClose&&core!=null&&e.CloseReason==CloseReason.UserClosing){
            e.Cancel=true;
            if(saving)return;
            saving=true;
            try {
                var save=core.ExecuteScriptAsync("window.dispatchEvent(new Event('pagehide'));true;");
                await Task.WhenAny(save,Task.Delay(1600));
            }catch{}
            mayClose=true;
            if(!IsDisposed)BeginInvoke((Action)Close);
            return;
        }
        base.OnFormClosing(e);
    }

    async Task Probe(){
        await Task.Delay(350);
        Launcher.Log("PROFILE "+await core.ExecuteScriptAsync(
            "({persisted:localStorage.getItem('test-host')==='ok',painted:window.__painted,visible:document.visibilityState})"));
        string check=await core.ExecuteScriptAsync(
            "(()=>{localStorage.setItem('test-host','ok');return isSecureContext&&localStorage.getItem('test-host')==='ok'})()");
        if(check!="true")throw new Exception("Secure local storage unavailable");
        Launcher.Log("PAGE "+await core.ExecuteScriptAsync("({title:document.title,origin:location.origin,gpu:!!navigator.gpu,errors:__probe})"));
        if(await core.ExecuteScriptAsync("document.body.hasAttribute('data-host-probe')")!="true"){
#if BOT_ONLY
            await core.ExecuteScriptAsync("document.querySelector('[data-do=\"rangeStart:control\"]').click()");
            bool ready=false;
            for(int i=0;i<240;i++){
                await Task.Delay(250);
                if(await core.ExecuteScriptAsync("!!document.querySelector('#game.controlMode:not([hidden]) [data-do=\"muster:musketeer\"]')")== "true"){
                    ready=true;
                    break;
                }
                if(await core.ExecuteScriptAsync("!!document.querySelector('#modal.error')")=="true")break;
            }
            if(!ready)throw new Exception("Battle screen did not load: "+await core.ExecuteScriptAsync("__probe"));
            await core.ExecuteScriptAsync("document.querySelector('[data-do=\"muster:musketeer\"]').click();document.querySelector('[data-do=pause]').click()");
            bool spawned=false;
            for(int i=0;i<200;i++){
                await Task.Delay(250);
                if(await core.ExecuteScriptAsync("!!document.querySelector('#shortcuts [data-do^=\"company:\"]')")=="true"){
                    spawned=true;
                    break;
                }
            }
            using(var stream=File.Create(Path.Combine(Launcher.Root,"game.png")))
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            if(!spawned || await core.ExecuteScriptAsync("__probe.length")!="0")
                throw new Exception("Battle check failed: "+await core.ExecuteScriptAsync("__probe"));
            Launcher.Log("BOT BATTLE: recruited musketeers");
#else
            await core.ExecuteScriptAsync("document.querySelector('[data-do=prologue]').click()");
            string movie="false";
            for(int j=0;j<40 && movie!="true";j++){
                await Task.Delay(150);
                movie=await core.ExecuteScriptAsync("document.querySelector('.cinema video')?.videoWidth===1280");
            }
            Launcher.Log("PROLOGUE "+movie);
            if(movie!="true")throw new Exception("Prologue metadata unavailable");
            await core.ExecuteScriptAsync("document.querySelector('.cinema .skip').click()");
            var fromBrowser = Path.Combine(Launcher.Root,"transfer.json");
            var importing = File.Exists(fromBrowser);
            if(importing){
                var data = Convert.ToBase64String(File.ReadAllBytes(fromBrowser));
                await core.ExecuteScriptAsync(
                    "(()=>{document.querySelector('[data-do=archive]').click();const field=document.getElementById('importer');"+
                    "const data=Uint8Array.from(atob('"+data+"'),c=>c.charCodeAt(0)),dt=new DataTransfer();"+
                    "dt.items.add(new File([data],'campaign.json',{type:'application/json'}));"+
                    "field.files=dt.files;field.dispatchEvent(new Event('change'));})()");
            } else {
                await core.ExecuteScriptAsync(
                    "document.querySelector('[data-do=chapters]').click();document.querySelector('[data-do=begin]').click();document.querySelector('.cinema .skip')?.click();");
            }
            string ready="false";
            for(int i=0;i<140 && ready!="true";i++){
                await Task.Delay(250);
                ready=await core.ExecuteScriptAsync("!document.getElementById('game').hidden&&document.getElementById('stats').textContent.length>0");
                if(await core.ExecuteScriptAsync("!!document.querySelector('#modal.error')")=="true")break;
            }
            // Sample after shader compilation and the first complete frame interval.
            if(ready=="true")await Task.Delay(2350);
            Launcher.Log("GAME "+await core.ExecuteScriptAsync("({stats:document.getElementById('stats')?.textContent,errors:__probe})"));
            using(var stream=File.Create(Path.Combine(Launcher.Root,"game.png")))
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            var saved=await core.ExecuteScriptAsync(
                "window.dispatchEvent(new Event('pagehide'));(JSON.parse(localStorage.getItem('crown-1-save'))?.time||0)>0");
            Launcher.Log("SAVE "+saved);
            if(importing){
                var transferred=await core.ExecuteScriptAsync(
                    "(()=>{const g=JSON.parse(localStorage.getItem('crown-1-save'));return g.time>35 && g.roads.length===1 && g.units.some(u=>u.task==='road')})()");
                Launcher.Log("BROWSER ROAD IMPORT "+transferred);
                if(transferred!="true")throw new Exception("Transfer failed");
            }
            if(await core.ExecuteScriptAsync("__probe.length")!="0")throw new Exception("Script error in game");
            if(ready!="true"||saved!="true")throw new Exception("Campaign smoke test failed");
#endif
        }
        Launcher.Log("PASS");
        BeginInvoke((Action)Close);
    }
}
